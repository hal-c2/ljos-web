//! Name resolution: QML's context chain, walked when the file is compiled.
//!
//! The lowering leaves authored expressions as they were written. Here every
//! identifier JavaScript scoping leaves free is given the object QML would
//! find it on at run time, in QML's order:
//!
//! 1. the object the expression is written in (`width` → `$3.width`),
//! 2. the root of its component (`hours` → `clock.hours`),
//! 3. what a delegate is given (`index` → `$data.index`),
//! 4. the roots of the components around it, and what those are given,
//! 5. a type the file imports (`ListView.Horizontal`, `ListView.view`),
//! 6. what QML and JavaScript put in every scope.
//!
//! An `id` needs none of this: it is a JavaScript binding of the component
//! function, and JavaScript finds it. Anything else is a compile error
//! rather than an `undefined` at run time.

use std::collections::{BTreeMap, HashSet};

use oxc_allocator::{ArenaVec, CloneIn, TakeIn};
use oxc_ast::ast::*;
use oxc_ast_visit::{Visit, VisitMut, walk, walk_mut};
use oxc_semantic::SemanticBuilder;
use oxc_span::{GetSpan, Span};
use oxc_syntax::{operator::BinaryOperator, scope::ScopeFlags};

use super::{
    lower::Uses,
    messages, paths,
    scope::Tree,
    texts::{self, Text},
    types::{self, Kind, Origin, Types},
};
use crate::{
    Error,
    build::B,
    message::{self, MacroKind},
    project::Source,
};

/// Which of Ljós's API the file is written in (docs/DIALECT.md): what
/// `ljos check` reads it by.
#[derive(Clone, Copy, Default)]
pub(crate) struct Dialect {
    /// It imports `Ljos.Ui`: it has no `Qt`.
    pub(crate) ljos_ui: bool,
    /// And its scripts are typed, not `pragma Scripts: JavaScript`: a name
    /// that is nothing has no type.
    pub(crate) typed: bool,
}

impl Dialect {
    pub(crate) fn of(document: &ljos_syntax::ast::LjosDocument<'_>) -> Self {
        let ljos_ui = document.imports.iter().any(|import| {
            matches!(&import.source, ljos_syntax::ast::LjosImportSource::Module(name) if name.to_string() == UI)
        });
        let javascript = document
            .pragmas
            .iter()
            .any(|pragma| pragma.name == "Scripts" && pragma.value == Some("JavaScript"));
        Self {
            ljos_ui,
            typed: ljos_ui && !javascript,
        }
    }
}

/// The module that makes a file one of Ljós's API.
const UI: &str = "Ljos.Ui";

#[allow(clippy::too_many_arguments)]
pub(crate) fn resolve<'a>(
    b: B<'a>,
    program: &mut Program<'a>,
    tree: &Tree<'a>,
    types: Types<'_>,
    own: &str,
    dynamic: &HashSet<String>,
    dialect: Dialect,
    files: &dyn Fn(&str, &str) -> bool,
    uses: &mut Uses,
    errors: &mut Vec<Error>,
) {
    let (mut free, sugar) = free_references(program, own);
    uses.sugar.extend(sugar);
    uses.matcher |=
        reads_custom_matcher(program, |span| free.contains(&(span, "Symbol".to_string())));
    if dialect.ljos_ui {
        // Before anything reads `Qt.member` as Qt's: in a file of Ljós's
        // API it is nothing, and what it is to Qt would only add errors.
        let mut qt = QtGlobal {
            free: &free,
            found: Vec::new(),
        };
        qt.visit_program(program);
        for (member, start) in qt.found {
            free.remove(&(start, "Qt".to_string()));
            errors.push(qt_global(member.as_deref(), start));
        }
    }
    let mut resolver = Resolver {
        b,
        tree,
        types,
        own,
        dynamic,
        free,
        typed: dialect.typed,
        files,
        functions: 0,
        uses,
        errors,
    };
    resolver.visit_program(program);
    Pruner {
        used: &resolver.uses.handles,
        tree,
    }
    .visit_program(program);
}

/// `Qt.member` and `Qt` in a file of Ljós's API: an error that says where
/// the member is now, in `ljos check`'s words (docs/DIALECT.md §4.3.1, §5.1).
fn qt_global(member: Option<&str>, start: u32) -> Error {
    let message = match member {
        None => {
            "`Qt` is not in a Ljós file: each of its members has a home in Ljos.Core or Ljos.Ui"
                .to_owned()
        }
        Some(member) => match qml_compat::where_is(member) {
            qml_compat::Where::Home { text, module } => {
                format!("`Qt.{member}` is not in a Ljós file: use `{text}` ({module})")
            }
            qml_compat::Where::Colour { text } => format!(
                "`Qt.{member}` is not in a Ljós file: use `{text}` where it goes to a `color`"
            ),
            qml_compat::Where::Nowhere => format!(
                "`Qt.{member}` is not in a Ljós file, and Ljós's API has no home for it yet: write the file in Qt's QML"
            ),
        },
    };
    Error::coded(message, Span::new(start, start + 2), "qt-global")
}

/// Each free `Qt` of the file, with the member it is read for.
struct QtGlobal<'s> {
    free: &'s Free,
    found: Vec<(Option<String>, u32)>,
}

impl QtGlobal<'_> {
    fn is_qt(&self, identifier: &IdentifierReference<'_>) -> bool {
        identifier.name == "Qt"
            && identifier.span.end > identifier.span.start
            && self
                .free
                .contains(&(identifier.span.start, "Qt".to_string()))
    }
}

impl<'a> Visit<'a> for QtGlobal<'_> {
    fn visit_static_member_expression(&mut self, member: &StaticMemberExpression<'a>) {
        if let Expression::Identifier(object) = &member.object
            && self.is_qt(object)
        {
            self.found
                .push((Some(member.property.name.to_string()), object.span.start));
            return;
        }
        walk::walk_static_member_expression(self, member);
    }

    fn visit_identifier_reference(&mut self, identifier: &IdentifierReference<'a>) {
        if self.is_qt(identifier) {
            self.found.push((None, identifier.span.start));
        }
    }
}

/// Whether `program` reads `Symbol.customMatcher` of the page's `Symbol`,
/// `is_free` saying, by span start, which `Symbol` is the page's. The sugar
/// module defines it where the browser does not yet, so a file that declares
/// a matcher and lowers no `match` or `is` still imports it for that: its
/// key would be `"undefined"` otherwise, and a later match would not see it.
/// `(Symbol)`, or `Symbol` under a TypeScript cast, is the same `Symbol`.
pub(crate) fn reads_custom_matcher(program: &Program<'_>, is_free: impl Fn(u32) -> bool) -> bool {
    struct Reads<F> {
        is_free: F,
        found: bool,
    }
    impl<'a, F: Fn(u32) -> bool> Visit<'a> for Reads<F> {
        fn visit_static_member_expression(&mut self, member: &StaticMemberExpression<'a>) {
            if let Expression::Identifier(object) = member.object.get_inner_expression()
                && object.name == "Symbol"
                && member.property.name == "customMatcher"
                && (self.is_free)(object.span.start)
            {
                self.found = true;
                return;
            }
            walk::walk_static_member_expression(self, member);
        }

        // `Symbol["customMatcher"]` is the same read.
        fn visit_computed_member_expression(&mut self, member: &ComputedMemberExpression<'a>) {
            if let Expression::Identifier(object) = member.object.get_inner_expression()
                && object.name == "Symbol"
                && member
                    .static_property_name()
                    .is_some_and(|name| name == "customMatcher")
                && (self.is_free)(object.span.start)
            {
                self.found = true;
                return;
            }
            walk::walk_computed_member_expression(self, member);
        }
    }
    let mut reads = Reads {
        is_free,
        found: false,
    };
    reads.visit_program(program);
    reads.found
}

/// The authored identifiers no JavaScript binding resolves, by span start
/// and name. What the lowering built has no span, and its names all have a
/// `$`, which a QML id or property cannot: whatever JavaScript does resolve
/// is an id or a local of the script. The desugar's own names are mapped
/// back to the pattern they were written for, so several start where it
/// does, a free `$extract` and the temporary `$x0` its arrow declares among
/// them: the start alone does not say which is free.
type Free = HashSet<(u32, String)>;

/// [`Free`], and the helpers of the runtime's that what `match` and `is`
/// are lowered to call, which nothing declares.
fn free_references(program: &Program<'_>, own: &str) -> (Free, Vec<&'static str>) {
    let semantic = SemanticBuilder::new()
        .with_build_nodes(true)
        .build(program)
        .semantic;
    let scoping = semantic.scoping();
    let mut free = HashSet::new();
    let mut add = |reference, name: &str| {
        let node = semantic
            .nodes()
            .get_node(scoping.get_reference(reference).node_id());
        let span = node.kind().span();
        if span.end > span.start {
            free.insert((span.start, name.to_string()));
        }
    };
    let mut sugar = Vec::new();
    for (name, references) in scoping.root_unresolved_references() {
        if let Some(helper) = SUGAR_GLOBALS
            .iter()
            .find(|helper| **helper == name.as_str())
        {
            sugar.push(*helper);
        }
        for &reference in references {
            add(reference, name.as_str());
        }
    }
    // The module binds the file's own name, to the component. To QML a name
    // that is not capitalised is no type: in `mended.qml`, `mended` is the
    // property of that name, if there is one.
    if !own.starts_with(|c: char| c.is_ascii_uppercase())
        && let Some(symbol) = scoping.get_root_binding(own.into())
    {
        scoping
            .get_resolved_reference_ids(symbol)
            .iter()
            .for_each(|&reference| add(reference, own));
    }
    (free, sugar)
}

struct Resolver<'a, 's, 'p> {
    b: B<'a>,
    tree: &'s Tree<'a>,
    types: Types<'p>,
    /// The name of the file's own type. The module binds it, to the
    /// component or to the singleton, so JavaScript finds it; what it is to
    /// QML still has to be asked.
    own: &'s str,
    /// The names the project finds as it runs: see [`Project::dynamic_names`].
    ///
    /// [`Project::dynamic_names`]: crate::project::Project::dynamic_names
    dynamic: &'s HashSet<String>,
    free: Free,
    /// See [`Dialect::typed`].
    typed: bool,
    /// Whether a member of the name the file imports modules as
    /// (`files(namespace, member)`) is a file of a module of the project's
    /// own or of a directory, read by calling it, and not a type of a
    /// module of the package, whose singletons are its objects. It is asked
    /// of each member, as one name may be both.
    files: &'s dyn Fn(&str, &str) -> bool,
    /// How many functions what is being read is written in: `this` is the
    /// function's own there.
    functions: u32,
    uses: &'s mut Uses,
    errors: &'s mut Vec<Error>,
}

/// What a state changes of a target that is not named by its id is given
/// the target as: [`Tree::aimed`].
pub(crate) const TARGET: &str = "$target";

/// What `Type.name` is.
enum Access {
    /// A member of the type itself: an enum key, a property of a singleton.
    Static,
    /// `Type.Enum`, of `Type.Enum.Key`: the keys are on the type.
    Enum,
    /// A member of the object the type attaches to the one the expression is
    /// written in: `ListView.view`.
    Attached,
    /// A member of the one object a `pragma Singleton` file is.
    Singleton,
}

impl<'a> Resolver<'a, '_, '_> {
    fn is_free(&self, identifier: &IdentifierReference<'a>) -> bool {
        identifier.span.end > identifier.span.start
            && (self.free.contains(&(identifier.span.start, identifier.name.to_string()))
                // An id is never capitalised, so this is the type.
                || (identifier.name == self.own && self.own.starts_with(|c: char| c.is_ascii_uppercase())))
    }

    fn handle(&mut self, object: usize) -> Expression<'a> {
        let handle = self.tree.handle(object);
        self.uses.handles.insert(handle.to_string());
        self.b.id(handle)
    }

    /// The object whose names what is written at `offset` may use as its own.
    fn scope(&mut self, offset: u32) -> Expression<'a> {
        if self.tree.aimed(offset) {
            return self.b.id(TARGET);
        }
        self.handle(self.tree.scope_at(offset))
    }

    /// What reads `name` where it is written; None to leave it as it is.
    /// `written` when it is assigned to: a choice between objects is then
    /// made one place of by [`one_place`]. What
    /// the name is, is the front end's reading of the file
    /// ([`ljos_front::names`]); what JavaScript reads it as is written here.
    fn bare(&mut self, name: &str, span: Span, written: bool) -> Option<Expression<'a>> {
        let b = self.b;
        let tree = self.tree;
        if name.starts_with(|c: char| c.is_ascii_uppercase()) {
            // A singleton by itself is its object.
            let kind = self.type_name(name, span)?;
            return self
                .types
                .is_singleton(&kind)
                .then(|| b.call(b.id(name), []));
        }

        let inside = tree.object_at(span.start);
        let names = ljos_front::names::Names {
            tree: &tree.front,
            types: self.types.front(),
        };
        // What Ljos.Core gives, to a file that imports it: the front end's
        // `global` knows only QML's and JavaScript's.
        let core = (CORE_GLOBALS.contains(&name) && self.types.front().imports(CORE))
            .then_some(ljos_front::names::Global::Core);
        let resolution = names.lookup(name, span.start).map(|mut resolution| {
            // A delegate's model may have a role of any name, so a global's
            // name in a delegate comes back as the outermost model's role,
            // with nothing behind it. QML finds the global where no model
            // has the role: it is what is read when none does, Ljos.Core's
            // `bind` or `t` as much as JavaScript's `parseInt`. A message
            // written out is read as the file is compiled
            // ([`is_message_macro`](Self::is_message_macro)). What is
            // assigned to has to be one place, and is the role, as before.
            if let Some(ljos_front::names::Target::Context {
                context,
                name: role,
            }) = &resolution.target
                && !written
                && !matches!(role.as_str(), "index" | "model" | "modelData")
                && let Some(global) = ljos_front::names::global(name).or(core)
            {
                resolution.roles.push(*context);
                resolution.target = Some(ljos_front::names::Target::Global(global));
            }
            resolution
        });
        let (aimed, roles, target) = match resolution {
            Some(resolution) => {
                if let Some(ljos_front::names::Target::Global(global)) = &resolution.target {
                    match global {
                        ljos_front::names::Global::Qml => {
                            if let Some(global) = QML_GLOBALS.iter().find(|global| **global == name)
                            {
                                self.uses.globals.insert(global);
                            }
                        }
                        ljos_front::names::Global::Core => self.core(name),
                        ljos_front::names::Global::Js => self.placed(name),
                    }
                    if resolution.roles.is_empty() {
                        return None;
                    }
                }
                (
                    resolution.aimed.is_some(),
                    resolution.roles,
                    resolution.target,
                )
            }
            None => (false, Vec::new(), None),
        };
        // An id of a component around this one is no binding of the function
        // this is written in: it is found as the program runs, as below. An
        // id of this component is one, and JavaScript had already resolved
        // it wherever the script could see it, so it does not come here.
        let target = target.filter(|target| {
            !matches!(target, ljos_front::names::Target::Id(object) if tree.objects[*object].context != tree.objects[inside].context)
        });
        let read = target.map(|target| match target {
            ljos_front::names::Target::Id(object) => Some(self.handle(object)),
            ljos_front::names::Target::Property { object, name } => {
                Some(b.member(self.handle(object), &name))
            }
            ljos_front::names::Target::Context { context, name } => {
                Some(b.member(b.id(tree.data(context).unwrap_or("$data")), &name))
            }
            // A lowercase name is none of these.
            ljos_front::names::Target::Type(_)
            | ljos_front::names::Target::Namespace(_)
            | ljos_front::names::Target::Global(_) => None,
            // A value a `.ljos` file imports from a script by name is read
            // by its name, which the module imports. One imported as a type
            // only is no value, and is not imported: it is not in scope, as
            // it is to a capitalised name ([`type_name`](Self::type_name)).
            ljos_front::names::Target::Imported { .. } => {
                if !self.imported(name) {
                    self.undefined(name, span);
                }
                None
            }
        });
        let read = match read {
            Some(Some(read)) => Some(read),
            // The global behind a role is the console that says where it
            // is called, as it is where no model is.
            Some(None) => Some(self.console_at(name, span).unwrap_or_else(|| b.id(name))),
            None => None,
        };
        let mut read = read;
        if written && read.is_some() && roles.is_empty() {
            return read;
        }
        // `"name" in $data ? $data.name : outer.name`, from the outside in.
        for context in roles.into_iter().rev() {
            let given = tree.data(context).unwrap_or("$data");
            let own = b.member(b.id(given), name);
            read = Some(match read {
                Some(outer) => b.conditional(
                    b.binary(b.string(name), BinaryOperator::In, b.id(given)),
                    own,
                    outer,
                ),
                None => own,
            });
        }
        if read.is_none() && self.dynamic.contains(name) {
            // An id of another component: of the one that made this one, if
            // the program is right, which only running it tells.
            let scope = tree.scope_of(inside);
            self.uses.kernel.insert("$lookup");
            read = Some(b.call(b.id("$lookup"), [b.id(&scope), b.string(name)]));
            self.uses.handles.insert(scope);
        }
        if aimed {
            // `"name" in $target ? $target.name : root.name`. A name nothing
            // else has is the target's, or nothing.
            let own = b.member(b.id(TARGET), name);
            return Some(match read {
                Some(outer) => b.conditional(
                    b.binary(b.string(name), BinaryOperator::In, b.id(TARGET)),
                    own,
                    outer,
                ),
                None => own,
            });
        }
        if read.is_none()
            && let Some(kind) = MacroKind::named(name)
            && self.types.front().imports(CORE)
        {
            // `t(m)`, or the function itself: Ljos.Core's, as it runs.
            self.uses.core.insert(kind.name());
            return None;
        }
        if read.is_none() {
            self.undefined(name, span);
        }
        read
    }

    /// Whether `name`, written at `span`, is one of Ljós.Core's message
    /// macros: free, in a file that imports Ljos.Core, and nothing of the
    /// file's own (a property, an id) by that name. In a delegate, a name
    /// nothing else has might be a role of the model, which only the running
    /// model knows; a macro is read as the file is compiled, so `t` there is
    /// still Ljos.Core's, as it is everywhere else in the file.
    fn is_message_macro(&self, name: &str, span: Span) -> bool {
        if !self.free.contains(&(span.start, name.to_string())) || !self.types.front().imports(CORE)
        {
            return false;
        }
        let names = ljos_front::names::Names {
            tree: &self.tree.front,
            types: self.types.front(),
        };
        match names.lookup(name, span.start) {
            None => true,
            Some(resolution) => {
                let core = matches!(
                    resolution.target,
                    Some(ljos_front::names::Target::Global(
                        ljos_front::names::Global::Core
                    ))
                ) && resolution.roles.is_empty();
                // No macro is `index`, `model` or `modelData`, so a context's
                // name here is one only a model's role might have.
                let only_a_role = matches!(
                    resolution.target,
                    Some(ljos_front::names::Target::Context { .. })
                );
                (core || only_a_role) && resolution.aimed.is_none()
            }
        }
    }

    /// `` t`Hello ${name}` ``, `msg({ … })`, `plural(n, { … })`: the
    /// message, read as the file is compiled, and its values, in a call of
    /// Ljos.Core that looks it up as the program runs. The same message
    /// gives the same catalogue key and placeholders as it does to ljos-ui
    /// ([`message`]). `t(m)` of a message made elsewhere stays a call of
    /// `t`; false then, and for anything that is no macro.
    fn message(&mut self, expression: &mut Expression<'a>) -> bool {
        let Some((name, span)) = message::callee(expression) else {
            return false;
        };
        if !self.is_message_macro(name, span) {
            return false;
        }
        let call = match message::message_of(expression) {
            None => return false,
            Some(Err(error)) => {
                let span = error.span;
                self.errors.push(messages::error(error, span));
                return true;
            }
            Some(Ok(call)) => call,
        };
        let Some((function, mut values)) = messages::take(self.b, &call, expression) else {
            return false;
        };
        for value in &mut values {
            self.visit_expression(value);
        }
        self.uses.core.insert(function);
        *expression = messages::lowered(self.b, &call, function, values);
        true
    }

    /// A name that is nothing. In a typed file of Ljós's API `ljos check`
    /// says so of its type, and the page says what it says.
    fn undefined(&mut self, name: &str, span: Span) {
        self.errors.push(if self.typed {
            Error::coded(
                format!("`{name}` has no type: it is not in scope"),
                span,
                "ts-no-any",
            )
        } else {
            Error::new(format!("`{name}` is not defined"), span)
        });
    }

    /// What `Ljos.Core` gives in place of Qt's `Qt`, taken from its module
    /// of the page: no global of the page's has it.
    fn core(&mut self, name: &str) {
        if let Some(core) = CORE_GLOBALS.iter().find(|core| **core == name) {
            self.uses.core.insert(core);
        }
    }

    /// JavaScript's `console`, when the output says where things are
    /// written: `$console([file, line, column])`, the console that says
    /// where its lines come from, as qml6 does of each.
    fn placed_console(&mut self, name: &str, span: Span) -> Option<Expression<'a>> {
        self.uses.places.as_ref().filter(|_| name == "console")?;
        let names = ljos_front::names::Names {
            tree: &self.tree.front,
            types: self.types.front(),
        };
        let global = names.lookup(name, span.start).is_some_and(|resolution| {
            matches!(
                resolution.target,
                Some(ljos_front::names::Target::Global(_))
            ) && resolution.roles.is_empty()
                && resolution.aimed.is_none()
        });
        if !global {
            return None;
        }
        self.console_at(name, span)
    }

    /// `$console(place)` for the global `console`, when the output says
    /// where things are written.
    fn console_at(&mut self, name: &str, span: Span) -> Option<Expression<'a>> {
        let places = self.uses.places.as_ref().filter(|_| name == "console")?;
        let place = places.place(self.b, span.start);
        self.uses.inspect.insert("$console");
        Some(self.b.call(self.b.id("$console"), [place]))
    }

    /// A browser global the runtime has one of its own of, for a file
    /// that names things by address.
    fn placed(&mut self, name: &str) {
        if let Some(global) = PLACED_GLOBALS.iter().find(|global| **global == name) {
            self.uses.globals.insert(global);
        }
    }

    /// `test ? a(args) : b(args)` for `(test ? a : b)(args)`: each place
    /// called as itself, a member on its object.
    fn call_each(
        &self,
        callee: Expression<'a>,
        arguments: &ArenaVec<'a, Argument<'a>>,
    ) -> Expression<'a> {
        match callee {
            Expression::ConditionalExpression(conditional) => {
                let conditional = conditional.unbox();
                self.b.conditional(
                    conditional.test,
                    self.call_each(conditional.consequent, arguments),
                    self.call_each(conditional.alternate, arguments),
                )
            }
            callee => {
                let mut call = self.b.call(callee, []);
                if let Expression::CallExpression(call) = &mut call {
                    call.arguments = arguments.clone_in(self.b.allocator());
                }
                call
            }
        }
    }

    /// A capitalised name: a type, a namespace, or a global.
    fn type_name(&mut self, name: &str, span: Span) -> Option<Kind> {
        // What the file says it imports, it means, as it does to `ljos
        // check` ([`ljos_front::names`]): `VERSION` of `import { VERSION }`
        // is the script's, read by its name.
        if self.imported(name) {
            return None;
        }
        if let Some(global) = QML_GLOBALS.iter().find(|global| **global == name) {
            self.uses.globals.insert(global);
            return None;
        }
        if JS_GLOBALS.contains(&name) {
            return None;
        }
        if self.types.namespace(name).is_some() {
            self.uses.namespaces.insert(name.to_string());
            return None;
        }
        match self.types.find(&[name]) {
            Some(found) => {
                self.uses.origin(name, &found.origin);
                Some(found.kind)
            }
            // A type of the project's of the name comes first, as it does
            // to `ljos check` ([`ljos_front::names`]).
            None if CORE_GLOBALS.contains(&name) && self.types.front().imports(CORE) => {
                self.core(name);
                None
            }
            None if FETCH_GLOBALS.contains(&name) => {
                self.placed(name);
                None
            }
            None => {
                self.undefined(name, span);
                None
            }
        }
    }

    /// Whether `name` is a value a `.ljos` file imports from a script by
    /// name; the module then imports it under that name.
    fn imported(&mut self, name: &str) -> bool {
        let Some((import, imported)) = self.types.script_import(name) else {
            return false;
        };
        if imported.type_only {
            return false;
        }
        let first = self.types.first_import_of(&import.specifier);
        self.uses
            .imported
            .entry(import.specifier.clone())
            .or_insert_with(|| (first, BTreeMap::new()))
            .1
            .insert(name.to_string(), imported.imported.clone());
        true
    }

    fn access(&mut self, name: &str, member: &str, span: Span) -> Access {
        let Some(kind) = self.type_name(name, span) else {
            return Access::Static;
        };
        self.member_of(&kind, member)
    }

    /// What `member` is to a type, by whatever name the type is found.
    fn member_of(&self, kind: &Kind, member: &str) -> Access {
        match self.types.declared_enum(kind, member) {
            Some(true) => return Access::Enum,
            Some(false) => return Access::Static,
            None => {}
        }
        // The keys of the type a singleton is are on its name, as they are
        // on any component's; everything else of it is on the one object.
        let is_singleton = self.types.is_singleton(kind);
        let rest = if is_singleton {
            Access::Singleton
        } else {
            Access::Static
        };
        let Some(ty) = self.types.base(kind) else {
            return rest;
        };
        if ty.0.enum_value(member).is_some() {
            return Access::Static;
        }
        if ljos_front::TypeOracle::has_enum(
            &ljos_front::QtTypeOracle,
            ljos_front::QtType(ty.0),
            member,
        ) {
            return Access::Enum;
        }
        if types::attaches(ty, member) && !ty.0.is_singleton && !is_singleton {
            Access::Attached
        } else {
            rest
        }
    }

    /// `Type.member`, when `expression` is exactly that.
    fn type_member(&mut self, expression: &mut Expression<'a>) -> bool {
        let b = self.b;
        let Expression::StaticMemberExpression(member) = expression else {
            return false;
        };
        // `Namespace.Type.Enum`, of `Namespace.Type.Enum.Key`: the keys are
        // on the type by whatever name it is found.
        if let Expression::StaticMemberExpression(ty) = &member.object
            && let Expression::Identifier(namespace) = &ty.object
            && self.is_free(namespace)
            && self.types.namespace(namespace.name.as_str()).is_some()
            && let Some(found) = self
                .types
                .find(&[namespace.name.as_str(), ty.property.name.as_str()])
            && matches!(
                self.member_of(&found.kind, member.property.name.as_str()),
                Access::Enum
            )
        {
            let bound = local(namespace.name.as_str()).into_owned();
            self.uses.namespaces.insert(namespace.name.to_string());
            *expression = member.object.take_in(&b.allocator());
            if let Expression::StaticMemberExpression(ty) = expression {
                ty.object = b.id(&bound);
            }
            return true;
        }
        if self.namespaced_singleton(member) {
            return true;
        }
        match self.of_type(member) {
            None => return false,
            Some(Access::Enum) => *expression = member.object.take_in(&b.allocator()),
            Some(_) => {}
        }
        true
    }

    /// `Namespace.Singleton.member`, read or written: of the one object, as
    /// `Singleton.member` is. What a module of the project's own files has
    /// is the function that gives it, which has the singleton's keys and
    /// nothing else of it; a module of the package has the object.
    fn namespaced_singleton(&mut self, member: &mut StaticMemberExpression<'a>) -> bool {
        let b = self.b;
        let Expression::StaticMemberExpression(ty) = &mut member.object else {
            return false;
        };
        let Expression::Identifier(namespace) = &ty.object else {
            return false;
        };
        let name = namespace.name.to_string();
        if !self.is_free(namespace) || !(self.files)(&name, ty.property.name.as_str()) {
            return false;
        }
        let Some(found) = self.types.find(&[&name, ty.property.name.as_str()]) else {
            return false;
        };
        if !matches!(
            self.member_of(&found.kind, member.property.name.as_str()),
            Access::Singleton
        ) {
            return false;
        }
        ty.object = b.id(&local(&name));
        self.uses.namespaces.insert(name);
        let getter = member.object.take_in(&b.allocator());
        member.object = b.call(getter, []);
        true
    }

    /// `Type.member`, read or written: of the one object a singleton is, or
    /// of what the type attaches to the object the script is written in.
    /// None when it is no member of a type.
    fn of_type(&mut self, member: &mut StaticMemberExpression<'a>) -> Option<Access> {
        let b = self.b;
        let Expression::Identifier(object) = &member.object else {
            return None;
        };
        let name = object.name.as_str();
        if !self.is_free(object) || !name.starts_with(|c: char| c.is_ascii_uppercase()) {
            return None;
        }
        let span = object.span;
        let property = member.property.name.as_str();
        if let Some(bound) = self.through_global(name, property) {
            member.object = b.id(&bound);
            return Some(Access::Static);
        }
        let (access, bound) = match self.of_global_type(name, property) {
            Some(access) => (access, local(name)),
            None => (self.access(name, property, span), name.into()),
        };
        match access {
            Access::Static | Access::Enum => {
                if bound != name {
                    member.object = b.id(&bound);
                }
            }
            Access::Singleton => member.object = b.call(b.id(&bound), []),
            Access::Attached => {
                let attachee = self.scope(span.start);
                member.object = b.call(b.member(b.id(&bound), "attached"), [attachee]);
            }
        }
        Some(access)
    }

    /// `Math.Text` of `import QtQuick as Math`: a type of a namespace named
    /// as a global of JavaScript is read where the namespace is bound,
    /// `$Math`, and the name it is bound under is given. `Math.max`, which
    /// is no type of it, is JavaScript's.
    fn through_global(&mut self, namespace: &str, member: &str) -> Option<String> {
        if !JS_GLOBALS.contains(&namespace) || self.types.namespace(namespace).is_none() {
            return None;
        }
        self.types.find(&[namespace, member])?;
        self.uses.namespaces.insert(namespace.to_string());
        Some(local(namespace).into_owned())
    }

    /// `Date.Night` of `component Date`: what a type named as a global of
    /// JavaScript has itself, a key or an enum of it, a member of what it
    /// attaches, or of the one object a singleton is, is the type's, read
    /// where it is bound (`$Date`). JavaScript's `Date` has none of them;
    /// whatever else is read off the name (`Date.now()`) is JavaScript's.
    fn of_global_type(&mut self, name: &str, member: &str) -> Option<Access> {
        if !JS_GLOBALS.contains(&name) || self.types.namespace(name).is_some() {
            return None;
        }
        let found = self.types.find(&[name])?;
        let access = self.member_of(&found.kind, member);
        let ours = match access {
            Access::Enum | Access::Attached => true,
            Access::Singleton => self.types.front().member(&found.kind, member).is_some(),
            Access::Static => self.types.is_key(&found.kind, None, member),
        };
        if !ours {
            return None;
        }
        self.uses.origin(name, &found.origin);
        Some(access)
    }
}

/// Where the type of `object.Type` is named from.
enum Attaching {
    /// `Namespace.Type`: attached to the object the expression is written in.
    Here(String),
    /// `object.Namespace.Type`.
    Through(String),
    /// `object.Type`.
    Object,
}

impl<'a> Resolver<'a, '_, '_> {
    /// Whether `name` is what the module binds a namespace under: its own
    /// name, or [`local`]'s of it.
    fn is_namespace_binding(&self, name: &str) -> bool {
        let namespace = name
            .strip_prefix('$')
            .filter(|global| JS_GLOBALS.contains(global))
            .unwrap_or(name);
        self.types.namespace(namespace).is_some()
    }

    /// `object.Type.member`: a member of what the type attaches to that
    /// object, and no property of it (`delegate.ListView.isCurrentItem`).
    /// `Namespace.Type.member` is of what it attaches to the object the
    /// expression is written in, and `object.Namespace.Type.member` of what
    /// it attaches to the object.
    fn attached_member(&mut self, member: &mut StaticMemberExpression<'a>) -> bool {
        let span = member.span;
        let wanted = member.property.name.to_string();
        let Expression::StaticMemberExpression(inner) = &mut member.object else {
            return false;
        };
        let Some(attached) = self.attachment(inner, Some(&wanted), span) else {
            return false;
        };
        member.object = attached;
        true
    }

    /// `object.Type`, held as a value (`const said = item.SplitView`): what
    /// the type attaches to the object. `Namespace.Type` is the type.
    fn attached_object(&mut self, expression: &mut Expression<'a>) -> bool {
        let Expression::StaticMemberExpression(member) = expression else {
            return false;
        };
        let span = member.span;
        let Some(attached) = self.attachment(member, None, span) else {
            return false;
        };
        *expression = attached;
        true
    }

    /// `Type.attached(object)` for `object.Type`, if the type attaches
    /// `wanted`, or anything at all when nothing is asked of it.
    fn attachment(
        &mut self,
        inner: &mut StaticMemberExpression<'a>,
        wanted: Option<&str>,
        span: Span,
    ) -> Option<Expression<'a>> {
        let b = self.b;
        let name = inner.property.name.to_string();
        if !name.starts_with(|c: char| c.is_ascii_uppercase()) {
            return None;
        }
        // A type of a namespace is the type, wherever the namespace is named:
        // what the compiler wrote names it too, by the name it is bound under
        // (`$Math` for `Math`).
        if wanted.is_none()
            && let Expression::Identifier(object) = &inner.object
            && self.is_namespace_binding(object.name.as_str())
        {
            return None;
        }
        // `Type.Enum.Key`: a key that has the name of a type is still a key.
        if self.is_enum(&inner.object) {
            return None;
        }
        let of = match &inner.object {
            Expression::Identifier(object)
                if self.is_free(object)
                    && object.name.starts_with(|c: char| c.is_ascii_uppercase()) =>
            {
                // `Qt.Window`, `Text.Text`: a member of a type or a global.
                self.types.namespace(object.name.as_str())?;
                Attaching::Here(object.name.to_string())
            }
            Expression::StaticMemberExpression(outer)
                if self.types.namespace(outer.property.name.as_str()).is_some() =>
            {
                Attaching::Through(outer.property.name.to_string())
            }
            _ => Attaching::Object,
        };
        let namespace = match &of {
            Attaching::Here(namespace) | Attaching::Through(namespace) => Some(namespace.as_str()),
            Attaching::Object => None,
        };
        let path: Vec<&str> = namespace.into_iter().chain([name.as_str()]).collect();
        let found = self.types.find(&path)?;
        let ty = self.types.base(&found.kind)?;
        if ty.0.is_singleton {
            return None;
        }
        match wanted {
            Some(wanted) if !types::attaches(ty, wanted) => return None,
            None if ty.0.attached().is_none() || matches!(of, Attaching::Here(_)) => return None,
            _ => {}
        }
        Some(match of {
            Attaching::Here(namespace) => {
                let ty = b.member(b.id(&local(&namespace)), &name);
                self.uses.namespaces.insert(namespace);
                let attachee = self.scope(span.start);
                b.call(b.member(ty, "attached"), [attachee])
            }
            Attaching::Through(namespace) => {
                let ty = b.member(b.id(&local(&namespace)), &name);
                self.uses.namespaces.insert(namespace);
                let Expression::StaticMemberExpression(outer) = &mut inner.object else {
                    unreachable!()
                };
                let mut attachee = outer.object.take_in(&b.allocator());
                self.visit_expression(&mut attachee);
                b.call(b.member(ty, "attached"), [attachee])
            }
            Attaching::Object => {
                self.uses.origin(&name, &found.origin);
                let mut attachee = inner.object.take_in(&b.allocator());
                self.visit_expression(&mut attachee);
                // Imported as `$Date` when it is named `Date`.
                b.call(b.member(b.id(&local(&name)), "attached"), [attachee])
            }
        })
    }

    /// Whether `expression` is `Type.Enum` or `Namespace.Type.Enum`: an enum
    /// of a type, by the type's name.
    fn is_enum(&self, expression: &Expression<'a>) -> bool {
        let Expression::StaticMemberExpression(member) = expression else {
            return false;
        };
        let found = match &member.object {
            Expression::Identifier(ty) if self.is_free(ty) => self.types.find(&[ty.name.as_str()]),
            Expression::StaticMemberExpression(ty) => match &ty.object {
                Expression::Identifier(namespace) if self.is_free(namespace) => {
                    self.types.namespace(namespace.name.as_str()).and_then(|_| {
                        self.types
                            .find(&[namespace.name.as_str(), ty.property.name.as_str()])
                    })
                }
                _ => None,
            },
            _ => None,
        };
        found.is_some_and(|found| {
            matches!(
                self.member_of(&found.kind, member.property.name.as_str()),
                Access::Enum
            )
        })
    }

    /// `Qt.createQmlObject("import QtQuick; Item {}", parent)`: the object of
    /// the component the text is, which [`texts`] makes of it. True when
    /// `expression` became that.
    fn text_object(&mut self, expression: &mut Expression<'a>) -> bool {
        let Expression::CallExpression(call) = expression else {
            return false;
        };
        let Some(first) = texts::given(call) else {
            return false;
        };
        let Some((source, holes)) = texts::written(first) else {
            return false;
        };
        let index = self.uses.texts.len();
        let span = first.span();
        self.uses.texts.push(Text {
            source,
            span,
            holes,
        });
        let b = self.b;
        let mut arguments = std::mem::replace(&mut call.arguments, b.vec()).into_iter();
        let mut put = Vec::new();
        if let Some(first) = arguments.next() {
            texts::put(first.into_expression(), &mut put);
        }
        let made = if put.is_empty() {
            b.id(&texts::name(index))
        } else {
            b.call(b.id(&texts::name(index)), put)
        };
        // Its object finds names where the text is written.
        let scope =
            (!self.dynamic.is_empty()).then(|| self.tree.scope_of(self.tree.object_at(span.start)));
        let context = scope.as_deref().map(|scope| b.id(scope));
        self.uses.handles.extend(scope);
        self.uses.kernel.insert("$file");
        let create = b.member(
            b.call(b.id("$file"), std::iter::once(made).chain(context)),
            "createObject",
        );
        *expression = b.call(create, arguments.next().map(Argument::into_expression));
        true
    }

    /// `Qt.createComponent("QtQuick3D", "TextureInput")`: a type of a module
    /// as a component. The module has it whether the file imports it or not.
    fn module_component(&mut self, expression: &Expression<'a>) -> Option<Expression<'a>> {
        let Expression::CallExpression(call) = expression else {
            return None;
        };
        if paths::qt_method(call) != Some("createComponent") {
            return None;
        }
        let [
            Argument::StringLiteral(uri),
            Argument::StringLiteral(name),
            ..,
        ] = call.arguments.as_slice()
        else {
            return None;
        };
        let (uri, name) = (uri.value.as_str(), name.value.as_str());
        let origin = match self.types.project.module_type(uri, name) {
            Some(file) => Origin::File(file.to_string()),
            None => {
                qt_types::module(uri)?.type_named(name)?;
                Origin::Module(uri.to_string())
            }
        };
        self.uses.origin(name, &origin);
        self.uses.kernel.insert("$file");
        // By the name it is imported under: `Date` is `$Date`.
        Some(self.b.call(self.b.id("$file"), [self.b.id(&local(name))]))
    }
}

impl<'a> VisitMut<'a> for Resolver<'a, '_, '_> {
    // `import("./Page.qml")` asks for the file's module once the program
    // gets there. Put a component in the path's place and the file would
    // be imported with this module, which a dynamic import is written not
    // to do; so the path stays what it says, for the bundler to split.
    fn visit_import_expression(&mut self, import: &mut ImportExpression<'a>) {
        if !matches!(import.source, Expression::StringLiteral(_)) {
            self.visit_expression(&mut import.source);
        }
        if let Some(options) = &mut import.options {
            self.visit_expression(options);
        }
    }

    fn visit_expression(&mut self, expression: &mut Expression<'a>) {
        // The scripts are parsed as TypeScript so that QML's type annotations
        // parse; none of it is meant to reach the output.
        loop {
            let inner = match expression {
                Expression::TSAsExpression(it) => it.expression.take_in(&self.b.allocator()),
                Expression::TSSatisfiesExpression(it) => it.expression.take_in(&self.b.allocator()),
                Expression::TSNonNullExpression(it) => it.expression.take_in(&self.b.allocator()),
                Expression::TSTypeAssertion(it) => it.expression.take_in(&self.b.allocator()),
                _ => break,
            };
            *expression = inner;
        }
        if self.message(expression) {
            return;
        }

        // What a file named by its path makes finds names where the path is
        // written, if the project finds any as it runs.
        let scope = (!self.dynamic.is_empty() && !expression.span().is_empty()).then(|| {
            self.tree
                .scope_of(self.tree.object_at(expression.span().start))
        });
        if let Some(component) = self.module_component(expression) {
            *expression = component;
            return;
        }
        if self.text_object(expression) {
            walk_mut::walk_expression(self, expression);
            return;
        }
        let Uses {
            paths,
            kernel,
            handles,
            ..
        } = &mut *self.uses;
        if paths.rewrite(self.b, kernel, expression, scope.as_deref())
            && let Some(scope) = scope
        {
            handles.insert(scope);
        }
        if let Expression::StaticMemberExpression(member) = expression
            && self.attached_member(member)
        {
            return;
        }
        if self.type_member(expression) || self.attached_object(expression) {
            return;
        }
        match expression {
            Expression::Identifier(identifier) if self.is_free(identifier) => {
                let (name, span) = (identifier.name.as_str(), identifier.span);
                if let Some(console) = self.placed_console(name, span) {
                    *expression = console;
                } else if let Some(read) = self.bare(name, span, false) {
                    *expression = read;
                }
            }
            // A role is called on its row, and the global behind it as it
            // is: `"f" in $data ? $data.f(x) : f(x)`, not a conditional
            // callee, which would call the row's function with no `this`.
            Expression::CallExpression(call)
                if !call.optional
                    && matches!(&call.callee, Expression::Identifier(identifier) if self.is_free(identifier)) =>
            {
                walk_mut::walk_expression(self, expression);
                let Expression::CallExpression(call) = expression else {
                    return;
                };
                if matches!(call.callee, Expression::ConditionalExpression(_)) {
                    let allocator = self.b.allocator();
                    let callee = call.callee.take_in(&allocator);
                    let arguments = call.arguments.take_in(&allocator);
                    *expression = self.call_each(callee, &arguments);
                }
            }
            // In a binding or a handler `this` is the object it is written
            // on, and what a state changes when it is written in one.
            Expression::ThisExpression(this) if self.functions == 0 && !this.span.is_empty() => {
                *expression = self.scope(this.span.start);
            }
            _ => walk_mut::walk_expression(self, expression),
        }
    }

    /// `hours = 5`, `count++`: the property is written where it is read.
    fn visit_simple_assignment_target(&mut self, target: &mut SimpleAssignmentTarget<'a>) {
        if let SimpleAssignmentTarget::AssignmentTargetIdentifier(identifier) = target
            && self.is_free(identifier)
        {
            let (name, span) = (identifier.name.as_str(), identifier.span);
            match self.bare(name, span, true) {
                Some(Expression::StaticMemberExpression(member)) => {
                    *target = SimpleAssignmentTarget::StaticMemberExpression(member);
                }
                Some(read) => match one_place(self.b, read, name) {
                    Some(Expression::StaticMemberExpression(member)) => {
                        *target = SimpleAssignmentTarget::StaticMemberExpression(member);
                    }
                    _ => self
                        .errors
                        .push(Error::new(format!("`{name}` cannot be assigned to"), span)),
                },
                None => {}
            }
            return;
        }
        // `ToolTip.visible = true` is told to what the type attaches, as
        // `ToolTip.visible` is read from it.
        if let SimpleAssignmentTarget::StaticMemberExpression(member) = target
            && (self.attached_member(member)
                || self.namespaced_singleton(member)
                || self.of_type(member).is_some())
        {
            return;
        }
        walk_mut::walk_simple_assignment_target(self, target);
    }

    /// `{ "Page.qml": 1 }`: a key is a name, whatever it looks like.
    fn visit_property_key(&mut self, key: &mut PropertyKey<'a>) {
        if !matches!(key, PropertyKey::StringLiteral(_)) {
            walk_mut::walk_property_key(self, key);
        }
    }

    fn visit_object_property(&mut self, property: &mut ObjectProperty<'a>) {
        walk_mut::walk_object_property(self, property);
        if property.shorthand {
            let same = match (&property.key, &property.value) {
                (PropertyKey::StaticIdentifier(key), Expression::Identifier(value)) => {
                    key.name == value.name
                }
                _ => false,
            };
            property.shorthand = same;
        }
    }

    fn visit_formal_parameter(&mut self, parameter: &mut FormalParameter<'a>) {
        parameter.type_annotation = None;
        // `value?: string`: JavaScript has no such mark, and a parameter
        // left out is undefined there as it is.
        parameter.optional = false;
        walk_mut::walk_formal_parameter(self, parameter);
    }

    fn visit_function(&mut self, function: &mut Function<'a>, flags: ScopeFlags) {
        function.return_type = None;
        function.type_parameters = None;
        // One that was written, and not the component's own.
        let written = u32::from(!function.span.is_empty());
        self.functions += written;
        walk_mut::walk_function(self, function, flags);
        self.functions -= written;
    }

    fn visit_arrow_function_expression(&mut self, arrow: &mut ArrowFunctionExpression<'a>) {
        arrow.return_type = None;
        arrow.type_parameters = None;
        walk_mut::walk_arrow_function_expression(self, arrow);
    }

    fn visit_variable_declarator(&mut self, declarator: &mut VariableDeclarator<'a>) {
        declarator.type_annotation = None;
        walk_mut::walk_variable_declarator(self, declarator);
    }

    fn visit_new_expression(&mut self, new: &mut NewExpression<'a>) {
        new.type_arguments = None;
        walk_mut::walk_new_expression(self, new);
    }

    fn visit_call_expression(&mut self, call: &mut CallExpression<'a>) {
        call.type_arguments = None;
        walk_mut::walk_call_expression(self, call);
    }

    fn visit_tagged_template_expression(&mut self, tagged: &mut TaggedTemplateExpression<'a>) {
        tagged.type_arguments = None;
        walk_mut::walk_tagged_template_expression(self, tagged);
    }
}

/// `("n" in $data ? $data : root).n` for what reads
/// `"n" in $data ? $data.n : root.n`: which object has the name is only
/// known as the program runs, and whichever it is, its member is the one
/// place to write. None where a side is no member, as a global is.
fn one_place<'a>(b: B<'a>, read: Expression<'a>, name: &str) -> Option<Expression<'a>> {
    Some(b.member(holder(b, read, name)?, name))
}

/// The object `read` finds `name` on.
fn holder<'a>(b: B<'a>, read: Expression<'a>, name: &str) -> Option<Expression<'a>> {
    let allocator = b.allocator();
    match read {
        Expression::StaticMemberExpression(mut member) if member.property.name == name => {
            Some(member.object.take_in(&allocator))
        }
        Expression::ConditionalExpression(mut choice) => Some(b.conditional(
            choice.test.take_in(&allocator),
            holder(b, choice.consequent.take_in(&allocator), name)?,
            holder(b, choice.alternate.take_in(&allocator), name)?,
        )),
        _ => None,
    }
}

/// Takes out the bindings of the objects nothing names.
struct Pruner<'s, 't> {
    used: &'s HashSet<String>,
    tree: &'s Tree<'t>,
}

impl Pruner<'_, '_> {
    /// A name the analysis gave an object that has no id (`$7`). `$scope`: a
    /// context nothing looks anything up in.
    fn is_unused(&self, name: &str) -> bool {
        let ours = self.tree.is_unnamed(name)
            || name
                .strip_prefix("$scope")
                .is_some_and(|rest| rest.bytes().all(|byte| byte.is_ascii_digit()));
        ours && !self.used.contains(name)
    }
}

impl<'a> VisitMut<'a> for Pruner<'_, '_> {
    fn visit_statements(&mut self, statements: &mut oxc_allocator::ArenaVec<'a, Statement<'a>>) {
        statements.retain(|statement| {
            let Statement::VariableDeclaration(declaration) = statement else {
                return true;
            };
            let [declarator] = declaration.declarations.as_slice() else {
                return true;
            };
            let BindingPattern::BindingIdentifier(identifier) = &declarator.id else {
                return true;
            };
            !(declarator.span.is_empty() && self.is_unused(identifier.name.as_str()))
        });
        walk_mut::walk_statements(self, statements);
    }

    fn visit_jsx_opening_element(&mut self, element: &mut JSXOpeningElement<'a>) {
        element.attributes.retain(|attribute| {
            let JSXAttributeItem::Attribute(attribute) = attribute else {
                return true;
            };
            let JSXAttributeName::Identifier(name) = &attribute.name else {
                return true;
            };
            if name.name != "$self" {
                return true;
            }
            let Some(JSXAttributeValue::ExpressionContainer(container)) = &attribute.value else {
                return true;
            };
            let JSXExpression::Identifier(identifier) = &container.expression else {
                return true;
            };
            !self.is_unused(identifier.name.as_str())
        });
        walk_mut::walk_jsx_opening_element(self, element);
    }
}

pub(crate) use ljos_front::names::{
    CORE, CORE_GLOBALS, FETCH_GLOBALS, JS_GLOBALS, QML_GLOBALS, SUGAR_GLOBALS,
};

/// What a type is called in the compiled module. A type named as one of
/// JavaScript's globals (`Object` of `Ljos.Core`) is that type only where a
/// type goes: in a script the name is JavaScript's, and so it is in what
/// the compiler writes (`Object.setPrototypeOf`). Such a type is bound
/// under a name of its own, `$Object`, that nothing else can mean. So is
/// whatever else the file names a type by: an inline component (`component
/// Date`), the file itself (`Date.qml`), and a namespace (`import QtQuick
/// as Math`). Every binding of the name and every reference the compiler
/// writes to it go through here, so the two agree.
pub(crate) fn local(name: &str) -> std::borrow::Cow<'_, str> {
    if JS_GLOBALS.contains(&name) {
        format!("${name}").into()
    } else {
        name.into()
    }
}

/// [`local`] of a dotted type name: `Math.Item` is `$Math.Item`, its first
/// name being what the module binds, the type's or its namespace's.
pub(crate) fn local_path(name: &str) -> std::borrow::Cow<'_, str> {
    let (first, rest) = name
        .split_once('.')
        .map_or((name, None), |(a, b)| (a, Some(b)));
    match (local(first), rest) {
        (std::borrow::Cow::Borrowed(_), _) => name.into(),
        (owned, None) => owned,
        (owned, Some(rest)) => format!("{owned}.{rest}").into(),
    }
}

/// The page's globals a file is given the runtime's of instead, from
/// `QtQml`: `fetch` finds what a relative address names beside the file
/// (a live example's files are not on any server), as QML's
/// `XMLHttpRequest` does, and goes only where the page lets a request go.
pub(crate) const PLACED_GLOBALS: &[&str] = &["fetch"];

/// What `import "lib.js" as Lib` or `import QtQuick.Controls as C` is to the
/// module: a namespace import of `source`, under `prefix` for a Qt module.
pub(crate) fn namespace_source(source: &Source, prefix: &str) -> Option<String> {
    match source {
        Source::Module(uri) => Some(format!("{prefix}/{}", uri.replace('.', "/"))),
        Source::Path(path)
            if path.ends_with(".js")
                || path.ends_with(".mjs")
                || super::module::is_module(path) =>
        {
            Some(
                if path.starts_with("./") || path.starts_with("../") || path.starts_with('/') {
                    path.clone()
                } else {
                    format!("./{path}")
                },
            )
        }
        Source::Path(_) => None,
    }
}
