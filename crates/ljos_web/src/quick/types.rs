//! What a type name is in a file, and what an object of that type has.
//!
//! A name is looked up the way QML does: the file's inline components, then
//! its imports from the last to the first, then the files next to it. That
//! reading is the front end's ([`ljos_front::types`]). What Qt's own types
//! have comes from Qt's description of them ([`qt_types`]) through an
//! oracle that differs from Ljós's in one thing: no module stands in as an
//! empty `Item` here, because the web runtime has the modules Ljós does
//! not build (QtQuick3D, Graphs, …) and a name it lacks is an error.

use ljos_front::{QtType, QtTypeOracle, TypeOracle, oracle::Special};

use crate::project::Project;

pub(crate) use ljos_front::project::relative;
pub(crate) use ljos_front::scope::handled;

/// One type of Qt's table, as this compiler holds it.
pub(crate) type Qt = QtType;

pub(crate) type Kind = ljos_front::types::Kind<Qt>;
pub(crate) type Origin = ljos_front::types::Origin;
pub(crate) type Found = ljos_front::types::Found<Qt>;
pub(crate) type Member = ljos_front::types::Member<Qt>;
pub(crate) type Property = ljos_front::Property<Qt>;

/// The types of one file.
#[derive(Clone, Copy)]
pub(crate) struct Types<'p> {
    pub project: &'p Project,
    /// The file's key in the project.
    pub file: &'p str,
}

static ORACLE: WebOracle = WebOracle;

impl<'p> Types<'p> {
    pub(crate) fn front(&self) -> ljos_front::types::Types<'p, WebOracle> {
        ljos_front::types::Types::new(self.project.front(), &ORACLE, self.file)
    }

    /// What the dotted name `parts` is as a type: `Item`, `C.Button`.
    pub(crate) fn find(&self, parts: &[&str]) -> Option<Found> {
        self.front().find(parts)
    }

    /// `pragma Singleton`: the type is one object, there before it is named,
    /// and reached by calling the function its file compiles to. A singleton
    /// of Qt's own is not: the runtime module exports the object itself.
    pub(crate) fn is_singleton(&self, kind: &Kind) -> bool {
        match kind {
            Kind::Component(ljos_front::project::Key { file, inline: None }) => self
                .project
                .summary(file)
                .is_some_and(|summary| summary.is_singleton),
            _ => false,
        }
    }

    pub(crate) fn declared_enum(&self, kind: &Kind, member: &str) -> Option<bool> {
        self.front().declared_enum(kind, member)
    }

    /// Whether `Type.key`, or `Type.scope.key`, is a key of an enum of the
    /// type: one a component in its chain declares, or one of the Qt type
    /// the chain ends in.
    pub(crate) fn is_key(&self, kind: &Kind, scope: Option<&str>, key: &str) -> bool {
        self.front().is_key(kind, scope, key)
    }

    /// What a `.ljos` file imports from a script as `name`: `import { a }`,
    /// `import { a as b }` or `import type { T }`, with the import it is of.
    pub(crate) fn script_import(
        &self,
        name: &str,
    ) -> Option<(
        &'p ljos_front::project::ModuleImport,
        &'p ljos_front::project::ImportedName,
    )> {
        let (import, imported) = self.project.summary(self.file)?.named(name)?;
        ljos_front::project::is_script(&import.specifier).then_some((import, imported))
    }

    /// Where among the file's imports it first imports `specifier`, which
    /// is where the module is run: an import whose names go unread too.
    pub(crate) fn first_import_of(&self, specifier: &str) -> usize {
        self.project
            .summary(self.file)
            .and_then(|summary| {
                summary
                    .module_imports
                    .iter()
                    .position(|import| import.specifier == specifier)
            })
            .unwrap_or(usize::MAX)
    }

    /// Whether `name` is what the file imports something `as`.
    pub(crate) fn namespace(&self, name: &str) -> Option<&'p ljos_front::project::Source> {
        self.front().namespace(name)
    }

    /// Everything the file imports `as` `name`, in the order it imports
    /// them: two directories may share a name, as two modules may.
    pub(crate) fn namespaces(&self, name: &str) -> Vec<&'p ljos_front::project::Source> {
        self.project
            .summary(self.file)
            .map_or_else(Vec::new, |summary| {
                summary
                    .imports
                    .iter()
                    .filter(|import| import.alias.as_deref() == Some(name))
                    .map(|import| &import.source)
                    .collect()
            })
    }

    pub(crate) fn base(&self, kind: &Kind) -> Option<Qt> {
        self.front().base(kind)
    }

    /// Whether an object of the type is a block's: the type is a block, or a
    /// component built on one, however many files down.
    pub(crate) fn is_of_block(&self, kind: &Kind) -> bool {
        let mut kind = kind.clone();
        // A component whose root is itself, by whatever detour, has no root.
        for _ in 0..64 {
            let Kind::Component(key) = kind else {
                return false;
            };
            if key.inline.is_none() && self.project.is_block(&key.file) {
                return true;
            }
            let Some(shape) = self.project.front().shape(&key) else {
                return false;
            };
            let root: Vec<&str> = shape.root.iter().map(String::as_str).collect();
            let written_in = Types {
                project: self.project,
                file: &key.file,
            };
            match written_in.find(&root) {
                Some(found) => kind = found.kind,
                None => return false,
            }
        }
        false
    }

    /// The file a path given to the property `name` of an object of the type
    /// is taken from, where that is not the file the object is written in.
    pub(crate) fn home(&self, kind: &Kind, name: &str) -> Option<String> {
        self.front().home(kind, name)
    }

    /// The property whose value the signal `name` carries to its handlers,
    /// when it is one of a Qt type's.
    pub(crate) fn carried<'n>(&self, kind: &Kind, name: &'n str) -> Option<&'n str> {
        self.front().carried(kind, name)
    }

    /// The properties whoever makes an object of the type has to set.
    pub(crate) fn required(&self, kind: &Kind) -> Vec<String> {
        self.front().required(kind)
    }

    /// The property objects written inside one of the type go to, when it is
    /// a template: a Repeater's `delegate`.
    pub(crate) fn default_component(&self, kind: &Kind) -> Option<String> {
        self.front().default_component(kind)
    }
}

pub(crate) fn qt_property(property: &'static qt_types::Property) -> Property {
    // Qt's table and Ljós's own each name the classes their way.
    use qt_types::class;
    Property {
        is_component: property.is_component,
        is_url: class::URL.contains(&property.type_name) && !property.is_list,
        is_text: class::STRING.contains(&property.type_name) && !property.is_list,
        is_script: property.is_script,
        takes_key: !property.is_list
            && (property.type_name == "int"
                || qt_types::is_enum_name(
                    property
                        .type_name
                        .rsplit("::")
                        .next()
                        .unwrap_or(property.type_name),
                )),
        is_list: property.is_list,
        is_readonly: property.is_readonly,
        is_final: property.is_final,
        has_reset: property.has_reset,
        value: property.value_type().map(QtType),
    }
}

/// Whether `Name.member` is of what the type attaches: a member Qt's table
/// gives that object, or one the web runtime adds to it as Ljós's table
/// does (a split view handle's `value`).
pub(crate) fn attaches(ty: Qt, member: &str) -> bool {
    ty.0.attaches(member)
        || ORACLE
            .attached(ty)
            .is_some_and(|attached| ORACLE.adds_member(attached, member))
}

/// A property that is none of the things a binding is read by: what a name
/// nothing has is compiled as, the error having been said where it is.
pub(crate) fn no_property() -> Property {
    Property {
        is_component: false,
        is_url: false,
        is_text: false,
        is_script: false,
        takes_key: false,
        is_list: false,
        is_readonly: false,
        is_final: false,
        has_reset: false,
        value: None,
    }
}

/// A declared property, by the type it was declared with.
pub(crate) fn declared_property(type_name: &str, is_list: bool) -> Property {
    Property::declared(type_name, is_list, false)
}

/// The property whose new value Qt's signal `name` carries: `text`, of the
/// `textChanged(text)` of a Text. Qt says it signal by signal, and most carry
/// nothing: `widthChanged()`, and the change of any property QML declares.
pub(crate) fn carried(ty: Qt, name: &str) -> Option<&str> {
    let property = name.strip_suffix("Changed")?;
    let [parameter] = ty.0.signal(name)?.parameters.as_slice() else {
        return None;
    };
    // Not the value, by the name Qt gives it: by how much a handler moved
    // (`scaleChanged(delta)`), the event (`mouseXChanged(mouse)`).
    if matches!(*parameter, "delta" | "mouse") {
        return None;
    }
    ty.0.property(property).map(|_| property)
}

/// Qt's types as the front end asks of them, held as entries of the table.
/// Every answer is [`QtTypeOracle`]'s but the stand-ins: the web runtime
/// implements the modules Ljós does not build, so a type of one of them is
/// the type, and a name none of them has is unknown.
#[derive(Debug, Clone, Copy)]
pub(crate) struct WebOracle;

fn qt(ty: Qt) -> QtType {
    ty
}

impl TypeOracle for WebOracle {
    type Type = Qt;

    fn has_module(&self, uri: &str) -> bool {
        QtTypeOracle.has_module(uri)
    }

    fn module_type(&self, uri: &str, name: &str) -> Option<Qt> {
        QtTypeOracle.module_type(uri, name)
    }

    fn name(&self, ty: Qt) -> &str {
        QtTypeOracle.name(qt(ty))
    }

    fn special(&self, ty: Qt) -> Option<Special> {
        QtTypeOracle.special(qt(ty))
    }

    fn is_singleton(&self, ty: Qt) -> bool {
        QtTypeOracle.is_singleton(qt(ty))
    }

    fn property(&self, ty: Qt, name: &str) -> Option<Property> {
        QtTypeOracle.property(qt(ty), name)
    }

    fn signal(&self, ty: Qt, name: &str) -> Option<Vec<String>> {
        QtTypeOracle.signal(qt(ty), name)
    }

    fn has_method(&self, ty: Qt, name: &str) -> bool {
        QtTypeOracle.has_method(qt(ty), name)
    }

    fn default_property(&self, ty: Qt) -> Option<&str> {
        QtTypeOracle.default_property(qt(ty))
    }

    fn attached(&self, ty: Qt) -> Option<Qt> {
        QtTypeOracle.attached(qt(ty))
    }

    fn has_enum_key(&self, ty: Qt, scope: Option<&str>, key: &str) -> bool {
        QtTypeOracle.has_enum_key(qt(ty), scope, key)
    }

    fn has_enum(&self, ty: Qt, name: &str) -> bool {
        QtTypeOracle.has_enum(qt(ty), name)
    }

    fn enum_is_flags(&self, ty: Qt, name: &str) -> bool {
        QtTypeOracle.enum_is_flags(qt(ty), name)
    }

    fn required(&self, ty: Qt) -> Vec<String> {
        QtTypeOracle.required(qt(ty))
    }

    fn is_member_name(&self, name: &str) -> bool {
        QtTypeOracle.is_member_name(name)
    }

    fn prototype(&self, ty: Qt) -> Option<Qt> {
        QtTypeOracle.prototype(qt(ty))
    }

    fn is_value(&self, ty: Qt) -> bool {
        QtTypeOracle.is_value(qt(ty))
    }

    fn property_type(&self, ty: Qt, name: &str) -> Option<String> {
        QtTypeOracle.property_type(qt(ty), name)
    }

    fn enum_value(&self, ty: Qt, scope: Option<&str>, key: &str) -> Option<i64> {
        QtTypeOracle.enum_value(qt(ty), scope, key)
    }

    fn module(&self, ty: Qt) -> Option<String> {
        QtTypeOracle.module(qt(ty))
    }

    fn members_known(&self, ty: Qt) -> bool {
        QtTypeOracle.members_known(qt(ty))
    }

    fn members_checked(&self, ty: Qt) -> bool {
        QtTypeOracle.members_checked(qt(ty))
    }

    fn reads_checked(&self, ty: Qt) -> bool {
        QtTypeOracle.reads_checked(qt(ty))
    }

    fn members_warned(&self, ty: Qt) -> bool {
        QtTypeOracle.members_warned(qt(ty))
    }

    fn is_unlisted(&self, ty: Qt) -> bool {
        QtTypeOracle.is_unlisted(qt(ty))
    }

    fn adds_member(&self, ty: Qt, name: &str) -> bool {
        // Ljós's own table names members its runtime adds to Qt's types;
        // the web runtime has no such member by that fact alone. Those it
        // has are a font's `size`, its pixel size by Ljós's name
        // (`QtQuick/font.js`), which a file of either API may say — on
        // the font value type the dialect defines it for, in either
        // table's name for it, and on no other type a `pixelSize` alone
        // would let in (a `FontInfo` has one and no `size`) — and the
        // `Accessible` object's `expandable`, `expanded` and `modal`
        // (`QtQuick/Accessible.ts`, as `aria-expanded` and `aria-modal`),
        // and the switches Ljos.Controls' own style sets on the templates
        // (`QtQuick/Templates/`): a button's `pressesOnEnter`, a slider's
        // `fullKeyboard`, a menu bar's `menubarKeys` and a split view's
        // `windowSplitter` and `collapseDuration`. Ljós's table adds each
        // to its template alone, so it is let in on that and what inherits
        // it. What a split view's handle is told of where it is, which a
        // style's handle reads as `T.SplitHandle.value`, is on the object
        // the type attaches (`QtQuick/Templates/SplitView.js`). And a
        // Rectangle's `border.dash` and `border.dashOffset`
        // (`QtQuick/Rectangle.js`, `QtQuick/dashes.ts`), on the border in
        // any of its tables' names.
        let runtime = match name {
            "size" => matches!(ty.0.class, "QtQuick.font" | "QFont"),
            "dash" | "dashOffset" => matches!(
                ty.0.class,
                "QQuickPen" | "QtQuick.RectangleBorder" | "Ljos.Ui.RectangleBorder"
            ),
            "pressesOnEnter" | "fullKeyboard" | "menubarKeys" | "windowSplitter"
            | "collapseDuration" => true,
            "value" | "minimumValue" | "maximumValue" | "stepSize" | "collapsed" => matches!(
                ty.0.class,
                "QtQuick.Templates.SplitHandleAttached" | "QQuickSplitHandleAttached"
            ),
            "expandable" | "expanded" | "modal" => {
                matches!(
                    ty.0.class,
                    "QtQuick.AccessibleAttached" | "QQuickAccessibleAttached"
                )
            }
            _ => false,
        };
        runtime && QtTypeOracle.adds_member(qt(ty), name)
    }

    fn unknown_type_note(&self, name: &str) -> Option<&'static str> {
        QtTypeOracle.unknown_type_note(name)
    }

    fn holds_object(&self, ty: Qt, name: &str) -> bool {
        QtTypeOracle.holds_object(qt(ty), name)
    }

    fn class_name(&self, ty: Qt) -> Option<&str> {
        QtTypeOracle.class_name(qt(ty))
    }
}
