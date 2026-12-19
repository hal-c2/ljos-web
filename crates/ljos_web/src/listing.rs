//! What a file imports, said as the compiler hands it on ([`Imports`]), for
//! whoever holds a project to a list (`qmlc --imports`, the site preflight).
//!
//! `import("./Page.qml")` asks for a module once the program gets there, and
//! the compiler leaves a literal specifier as written for the bundler to
//! split off (`quick/names.rs`, `quick/script.rs`, and a TypeScript module's
//! erased text). The bundler reads it when it builds, as it reads an
//! `import` statement's, so it is listed wherever a script holds one. An
//! `import(name)` only the running program can read is a fetch then, and is
//! not.

use ljos_syntax::ast::{LjosBindingValue, LjosDocument, LjosMember, LjosObject};
use oxc_ast::ast::{Expression, ImportExpression, Program};
use oxc_ast_visit::{Visit, walk};
use oxc_syntax::scope::ScopeFlags;

use crate::{Imports, QT_MODULE};

impl Imports {
    /// `specifier` as a file names it to the bundler, once: one of
    /// ljos-web's QML modules is that module (`ljos-web/QtQuick/Controls`
    /// is `QtQuick.Controls`, what `import QtQuick.Controls` is compiled
    /// to), the runtime's API (`ljos-web/web/face`) is ljos-web's and not
    /// listed, a bare name is a package's, and a path or URL is said as
    /// written.
    pub(crate) fn add(&mut self, specifier: &str) {
        let runtime = specifier
            .strip_prefix(QT_MODULE)
            .and_then(|rest| rest.strip_prefix('/'));
        match runtime {
            // A module's name starts with a capital (`QtQuick`,
            // `Ljos/Design`), as `packages/runtime/modules.js` reads the
            // package's exports; the package's other entries do not.
            Some(module) if module.starts_with(|first: char| first.is_ascii_uppercase()) => {
                let module = module.replace('/', ".");
                if !self.modules.contains(&module) {
                    self.modules.push(module);
                }
            }
            Some(_) => {}
            None if is_bare(specifier) => push(&mut self.packages, specifier),
            None => push(&mut self.paths, specifier),
        }
    }
}

fn push(list: &mut Vec<String>, specifier: &str) {
    if !list.iter().any(|seen| seen == specifier) {
        list.push(specifier.to_string());
    }
}

/// A specifier that is neither a path (`./`, `../`, `/`) nor a URL: a
/// package's, which the bundler never looks for beside the file, though
/// one there has its name.
fn is_bare(specifier: &str) -> bool {
    let scheme = specifier.split_once(':').is_some_and(|(scheme, _)| {
        scheme.starts_with(|first: char| first.is_ascii_alphabetic())
            && scheme
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "+.-".contains(c))
    });
    !(specifier.starts_with("./")
        || specifier.starts_with("../")
        || specifier.starts_with('/')
        || scheme)
}

/// What `program`'s `import()`s name, added to `found`.
pub(crate) fn later_in_program(program: &Program<'_>, found: &mut Imports) {
    Later { found }.visit_program(program);
}

/// What the `import()`s in every script of `document` name, added to
/// `found`: its bindings, handlers, property values and functions, in each
/// object and component of it.
pub(crate) fn later_in_document(document: &LjosDocument<'_>, found: &mut Imports) {
    object(&document.root, &mut Later { found });
}

// Every member is matched by name, so one that comes to hold a script is a
// compile error here until it is read.
fn object<'a>(object: &LjosObject<'a>, later: &mut Later<'_>) {
    for member in &object.members {
        match member {
            LjosMember::Object(inner) => self::object(inner, later),
            LjosMember::Binding(binding) => value(&binding.value, later),
            LjosMember::Property(property) => {
                if let Some(written) = &property.value {
                    value(written, later);
                }
            }
            LjosMember::Function(function) => later.visit_function(function, ScopeFlags::Function),
            LjosMember::InlineComponent(component) => self::object(&component.object, later),
            LjosMember::Signal(_) | LjosMember::Enum(_) => {}
        }
    }
}

fn value<'a>(value: &LjosBindingValue<'a>, later: &mut Later<'_>) {
    match value {
        LjosBindingValue::Expression(expression) => later.visit_expression(expression),
        LjosBindingValue::Statement(statement) => later.visit_statement(statement),
        LjosBindingValue::Object(inner) => object(inner, later),
        LjosBindingValue::Objects(objects) => {
            for inner in objects {
                object(inner, later);
            }
        }
    }
}

struct Later<'s> {
    found: &'s mut Imports,
}

impl<'a> Visit<'a> for Later<'_> {
    fn visit_import_expression(&mut self, import: &ImportExpression<'a>) {
        if let Some(specifier) = literal(&import.source) {
            self.found.add(specifier);
        }
        walk::walk_import_expression(self, import);
    }
}

/// The specifier `source` is, when it is written out: in quotes, or in
/// backquotes with nothing put in (`` import(`./Page.qml`) ``), and through
/// parentheses and a type's assertion, which leave the value as it is.
fn literal<'s>(source: &'s Expression<'_>) -> Option<&'s str> {
    match source.get_inner_expression() {
        Expression::StringLiteral(literal) => Some(literal.value.as_str()),
        Expression::TemplateLiteral(template) if template.expressions.is_empty() => template
            .quasis
            .first()
            .and_then(|quasi| quasi.value.cooked.as_ref())
            .map(|cooked| cooked.as_str()),
        _ => None,
    }
}
