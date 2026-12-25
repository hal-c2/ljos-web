//! What a file may not give a value: a property that is read-only, by its
//! type's own word or a component's, wherever the file would give it one (a
//! binding, an animation written `on` it, a `PropertyChanges` or a `Binding`
//! that names its object by id). Refused where it is written, as Qt fails to
//! make such an object, in native Ljós's words.
//!
//! What names its object only as the program runs (a `target`) is the
//! runtime's to refuse (`isReadOnly` in `packages/runtime/object.ts`).

use ljos_front::{
    TypeOracle,
    scope::Declared,
    types::{Kind, Lookup},
};
use ljos_syntax::ast::LjosBindingValue;
use oxc_span::{GetSpan, Span};

use super::Lower;
use crate::{
    Error,
    quick::types::{Member, Property, Types},
};

/// How many aliases are followed to what they stand for: one written wrong
/// may be of itself.
const ALIASES: usize = 16;

/// How many files a type is followed through: two may be made of each other.
const DEPTH: usize = 64;

impl<'a> Lower<'a, '_> {
    /// Whether `path`, given `value` in the object `owner`, is a read-only
    /// property, which is then told of.
    pub(super) fn assigns_read_only(
        &mut self,
        owner: usize,
        path: &[&str],
        value: &LjosBindingValue<'a>,
        name_span: Span,
    ) -> bool {
        let (owner, name, own) = match path {
            // Of the target, which only the running program knows.
            [_] if self.is_class(owner, "QQuickPropertyChanges") => return false,
            [name] => (owner, *name, false),
            // `label.text: "on"`, of the object the id names.
            [id, name] if self.gives_through_ids(owner) => {
                let front = self.types.front();
                if matches!(self.tree.front.lookup(front, owner, id), Lookup::Found(_)) {
                    return false;
                }
                match self.object_in_sight(owner, id) {
                    Some(target) => (target, *name, true),
                    None => return false,
                }
            }
            _ => return false,
        };
        let at = match value {
            LjosBindingValue::Expression(expression) => expression.span(),
            LjosBindingValue::Statement(statement) => statement.span(),
            LjosBindingValue::Object(object) => object.span,
            LjosBindingValue::Objects(_) => name_span,
        };
        self.refuses_read_only(owner, name, at, own)
    }

    /// Whether `name` is a read-only property of the object `owner`, which
    /// is then told of at `at`. `own`: whether one the object declares
    /// itself counts, which its own declaration gives its value.
    pub(super) fn refuses_read_only(
        &mut self,
        owner: usize,
        name: &str,
        at: Span,
        own: bool,
    ) -> bool {
        let Some(declarer) = self.read_only(owner, name, own, 0) else {
            return false;
        };
        let of = declarer.map_or_else(String::new, |declarer| format!(" of `{declarer}`"));
        self.errors.push(Error::new(
            format!("Invalid property assignment: \"{name}\" is a read-only property{of}"),
            at,
        ));
        true
    }

    /// Whether `name` is a read-only property of the object `owner`, and of
    /// which component, where one declares it. A list is not: what is
    /// written there is added to it.
    fn read_only(
        &self,
        owner: usize,
        name: &str,
        own: bool,
        aliases: usize,
    ) -> Option<Option<String>> {
        let front = self.types.front();
        let tree = &self.tree.front;
        let object = &tree.objects[owner];
        if let Some(declared) = object.declared.get(name) {
            let Declared::Property { property, .. } = declared else {
                return None;
            };
            if property.is_list {
                return None;
            }
            if property.is_readonly {
                return own.then_some(None);
            }
            let (target, path) = tree.alias(owner, name)?;
            let is_read_only = match path.as_slice() {
                // Of an object, which stays the one it names.
                [] => true,
                [name] => {
                    aliases < ALIASES && self.read_only(target, name, true, aliases + 1).is_some()
                }
                path => tree.property(front, target, path).is_some_and(|property| {
                    property.is_readonly && !property.is_list && !self.is_whole(&property)
                }),
            };
            return is_read_only.then_some(None);
        }
        let kind = object.kind.as_ref()?;
        let Lookup::Found(Member::Property(property)) = front.lookup(kind, name) else {
            return None;
        };
        if !property.is_readonly || property.is_list {
            return None;
        }
        match self.types.declarer(kind, name) {
            // An object the type itself makes (`anchors`), whose members are
            // set through it.
            None if self.is_whole(&property) => None,
            declarer => Some(declarer),
        }
    }

    /// Whether the type of the object `index` has a read-only property of
    /// this name, which one the object declares takes the place of.
    pub(super) fn hides_read_only(&self, index: usize, name: &str) -> bool {
        self.tree.objects[index].kind.as_ref().is_some_and(|kind| {
            matches!(
                self.types.front().lookup(kind, name),
                Lookup::Found(Member::Property(property)) if property.is_readonly
            )
        })
    }

    /// Whether the property holds an object, not a value that is copied.
    fn is_whole(&self, property: &Property) -> bool {
        let oracle = self.types.front().oracle;
        property.value.is_some_and(|ty| !oracle.is_value(ty))
    }

    /// Whether what the object gives through a dotted name may be an id's
    /// (`label.text: "on"`): a `PropertyChanges` or a `Binding`.
    fn gives_through_ids(&self, index: usize) -> bool {
        let base = self.tree.objects[index]
            .kind
            .as_ref()
            .and_then(|kind| self.types.base(kind));
        let oracle = self.types.front().oracle;
        std::iter::successors(base, |ty| oracle.prototype(*ty))
            .any(|ty| matches!(ty.0.class, "QQuickPropertyChanges" | "QQmlBind"))
    }

    /// The object `id` names where the object `owner` is written: one of its
    /// component's, or of a component that one is written in.
    fn object_in_sight(&self, owner: usize, id: &str) -> Option<usize> {
        let tree = &self.tree.front;
        let mut context = Some(tree.objects[owner].context);
        while let Some(at) = context {
            if let Some(found) = tree.id_in(at, id) {
                return Some(found);
            }
            context = tree.contexts[at].outer;
        }
        None
    }
}

impl Types<'_> {
    /// The component in the chain of `kind` that declares the property
    /// `name`, by its name, for a message to say. None for a builtin type's,
    /// and for that of a type the program has in Rust, whose stand-in is no
    /// file of the program's.
    fn declarer(&self, kind: &crate::quick::types::Kind, name: &str) -> Option<String> {
        let mut kind = kind.clone();
        for _ in 0..DEPTH {
            let Kind::Component(key) = &kind else {
                return None;
            };
            let shape = self.project.front().shape(key)?;
            if shape.properties.contains_key(name) {
                let front = self.project.front();
                return (!front.stands_in(&key.file)).then(|| match &key.inline {
                    Some(inline) => inline.clone(),
                    None => component_name(&key.file).to_string(),
                });
            }
            let of = Types {
                project: self.project,
                file: &key.file,
            };
            let root: Vec<&str> = shape.root.iter().map(String::as_str).collect();
            kind = of.find(&root)?.kind;
        }
        None
    }
}

/// `Badge` of `ui/Badge.qml`, and `Meter` of `Meter.ui.qml`: the name a
/// file's component is used by.
fn component_name(file: &str) -> &str {
    let name = file.rsplit(['/', '\\']).next().unwrap_or(file);
    let stem = name
        .strip_suffix(".qml")
        .or_else(|| name.strip_suffix(".ljos"))
        .unwrap_or(name);
    stem.strip_suffix(".ui").unwrap_or(stem)
}
