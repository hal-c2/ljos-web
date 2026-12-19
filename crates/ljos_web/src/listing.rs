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
//!
//! Some specifiers are neither: the bundler turns an `import()` of a
//! template, a sum or a `.concat()` into a glob of every file it may name,
//! expands `import.meta.glob`, and copies the file a `new URL(…,
//! import.meta.url)` names. Those are read when it builds, so they are
//! listed, each glob as Rollup's `dynamicImportToGlob` forms it: what is
//! written out kept, `*` for each part only the running program knows.

use ljos_syntax::ast::{LjosBindingValue, LjosDocument, LjosMember, LjosObject};
use oxc_allocator::Allocator;
use oxc_ast::ast::{
    CallExpression, Expression, ImportExpression, NewExpression, ObjectPropertyKind, Program,
};
use oxc_ast_visit::{Visit, walk};
use oxc_parser::Parser;
use oxc_span::{SourceType, Span};
use oxc_syntax::operator::BinaryOperator;
use oxc_syntax::scope::ScopeFlags;

use crate::{Error, Imports, QT_MODULE, parse_errors};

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

    /// `glob` as a file names it to the bundler, once.
    fn add_glob(&mut self, glob: String) {
        if !self.globs.contains(&glob) {
            self.globs.push(glob);
        }
    }
}

/// The extensions of the modules the bundler reads as they are, which the
/// compiler never compiles: Vite resolves `.mjs`, `.mts`, `.jsx` and `.tsx`,
/// and reads a `.cjs` or `.cts` it is pointed at.
const PLAIN_MODULES: [&str; 6] = [".mjs", ".cjs", ".mts", ".cts", ".jsx", ".tsx"];

pub(crate) fn is_plain_module(path: &str) -> bool {
    PLAIN_MODULES
        .iter()
        .any(|extension| path.ends_with(extension))
        && !path.ends_with(".d.mts")
        && !path.ends_with(".d.cts")
}

/// What the plain module `name` imports: its `import` and `export … from`
/// statements, what its `import()`s and the rest the bundler expands name,
/// and, in a CommonJS one, its `require("…")`s. What only a type needs is
/// erased before the bundler reads anything, so it is not listed.
pub(crate) fn plain_module(source: &str, name: &str) -> Result<Imports, Vec<Error>> {
    let source_type = SourceType::from_path(name)
        .map_err(|unknown| vec![Error::new(unknown.to_string(), Span::default())])?;
    let commonjs = source_type.is_commonjs();
    // Vite reads every module it bundles as one, and a CommonJS file may
    // hold either form, which the parser then tells apart by its text.
    let source_type = if commonjs {
        source_type.with_unambiguous(true)
    } else {
        source_type.with_module(true)
    };
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, source_type).parse();
    if !parsed.diagnostics.is_empty() {
        return Err(parse_errors(parsed.diagnostics));
    }
    let mut found = crate::quick::module::specifiers(&parsed.program, |_| true);
    Later {
        found: &mut found,
        require: commonjs,
    }
    .visit_program(&parsed.program);
    Ok(found)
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
    Later {
        found,
        require: false,
    }
    .visit_program(program);
}

/// What the `import()`s in every script of `document` name, added to
/// `found`: its bindings, handlers, property values and functions, in each
/// object and component of it.
pub(crate) fn later_in_document(document: &LjosDocument<'_>, found: &mut Imports) {
    object(
        &document.root,
        &mut Later {
            found,
            require: false,
        },
    );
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
    /// Whether `require("…")` reads a module, as it does in a CommonJS one.
    require: bool,
}

impl<'a> Visit<'a> for Later<'_> {
    fn visit_import_expression(&mut self, import: &ImportExpression<'a>) {
        if let Some(specifier) = literal(&import.source) {
            self.found.add(specifier);
        } else {
            let glob = glob_of(&import.source);
            if !glob.contains('*') {
                // A sum of what is written out names one file.
                self.found.add(&glob);
            } else if !glob.starts_with('*') {
                // Rollup reads `**` in a dynamic import as one directory,
                // and leaves a glob that starts with what the running
                // program knows as an import it cannot expand.
                self.found.add_glob(glob.replace("**", "*"));
            }
        }
        walk::walk_import_expression(self, import);
    }

    fn visit_call_expression(&mut self, call: &CallExpression<'a>) {
        if is_import_meta_member(&call.callee, "glob") {
            self.meta_glob(call);
        } else if self.require
            && call.callee.is_specific_id("require")
            && call.arguments.len() == 1
            && let Some(specifier) = call.arguments[0].as_expression().and_then(literal)
        {
            self.found.add(specifier);
        }
        walk::walk_call_expression(self, call);
    }

    fn visit_new_expression(&mut self, new: &NewExpression<'a>) {
        if new.callee.is_specific_id("URL")
            && let [path, base] = new.arguments.as_slice()
            && base
                .as_expression()
                .is_some_and(|base| is_import_meta_member(base, "url"))
            && let Some(path) = path.as_expression()
        {
            let glob = glob_of(path);
            // An address is fetched by whoever opens the page; only a path
            // names a file the bundler copies. It is beside the module, as
            // a URL's path is, never a package's however it is written.
            if !is_address(&glob) {
                if !glob.contains('*') {
                    push(&mut self.found.paths, &glob);
                } else if !glob.starts_with('*') {
                    self.found.add_glob(glob);
                }
            }
        }
        walk::walk_new_expression(self, new);
    }
}

impl Later<'_> {
    /// `import.meta.glob(patterns, { base })`: each pattern Vite expands,
    /// from `base` when one is given; a `!` pattern only takes files out.
    fn meta_glob(&mut self, call: &CallExpression<'_>) {
        let Some(patterns) = call
            .arguments
            .first()
            .and_then(|first| first.as_expression())
        else {
            return;
        };
        // Every `base` the options name: of two, which one the bundler
        // takes is its own to say, so each is held to the bundle.
        let bases: Vec<&str> = call
            .arguments
            .get(1)
            .and_then(|options| options.as_expression())
            .map(|options| match options.get_inner_expression() {
                Expression::ObjectExpression(object) => object
                    .properties
                    .iter()
                    .filter_map(|property| match property {
                        ObjectPropertyKind::ObjectProperty(property)
                            if !property.computed
                                && property.key.static_name().as_deref() == Some("base") =>
                        {
                            literal(&property.value)
                        }
                        _ => None,
                    })
                    .collect(),
                _ => Vec::new(),
            })
            .unwrap_or_default();
        let mut each = |pattern: &str| {
            if pattern.starts_with('!') {
                return;
            }
            // A pattern from the root is not below any base: it is listed
            // as written, for the preflight to refuse.
            if bases.is_empty() || pattern.starts_with('/') {
                self.found.add_glob(pattern.to_string());
                return;
            }
            for base in &bases {
                self.found.add_glob(format!(
                    "{}/{}",
                    base.trim_end_matches('/'),
                    pattern.strip_prefix("./").unwrap_or(pattern)
                ));
            }
        };
        match patterns.get_inner_expression() {
            Expression::ArrayExpression(array) => {
                for element in &array.elements {
                    if let Some(pattern) = element.as_expression().and_then(literal) {
                        each(pattern);
                    }
                }
            }
            patterns => {
                if let Some(pattern) = literal(patterns) {
                    each(pattern);
                }
            }
        }
    }
}

/// `source` as a glob of the files it may name, as Rollup forms one for a
/// dynamic import: what is written out kept, and `*` for anything else.
/// A template's text is read as it is cooked, escapes and all, so a `..`
/// spelled with one still climbs.
fn glob_of(source: &Expression<'_>) -> String {
    match source.get_inner_expression() {
        Expression::StringLiteral(literal) => literal.value.to_string(),
        Expression::TemplateLiteral(template) => {
            let mut glob = String::new();
            for (index, quasi) in template.quasis.iter().enumerate() {
                let value = &quasi.value;
                glob.push_str(value.cooked.as_ref().unwrap_or(&value.raw).as_str());
                if let Some(expression) = template.expressions.get(index) {
                    glob.push_str(&glob_of(expression));
                }
            }
            glob
        }
        Expression::BinaryExpression(sum) if sum.operator == BinaryOperator::Addition => {
            glob_of(&sum.left) + &glob_of(&sum.right)
        }
        Expression::CallExpression(call) => match call.callee.get_inner_expression() {
            Expression::StaticMemberExpression(member) if member.property.name == "concat" => {
                let mut glob = glob_of(&member.object);
                for argument in &call.arguments {
                    match argument.as_expression() {
                        Some(argument) => glob.push_str(&glob_of(argument)),
                        None => glob.push('*'),
                    }
                }
                glob
            }
            _ => "*".to_string(),
        },
        _ => "*".to_string(),
    }
}

/// Whether `callee` is `import.meta.<property>`.
fn is_import_meta_member(callee: &Expression<'_>, property: &str) -> bool {
    match callee.get_inner_expression() {
        Expression::StaticMemberExpression(member) => {
            member.property.name == property
                && matches!(
                    member.object.get_inner_expression(),
                    Expression::ImportMeta(_)
                )
        }
        _ => false,
    }
}

/// Whether `path` is an address (`https://…`, `data:…`, `//host/…`)
/// rather than a path.
fn is_address(path: &str) -> bool {
    if path.starts_with("//") {
        return true;
    }
    let mut chars = path.chars();
    chars.next().is_some_and(|c| c.is_ascii_alphabetic())
        && path.split_once(':').is_some_and(|(scheme, _)| {
            scheme
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'))
        })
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
