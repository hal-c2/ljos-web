//! A script a QML file imports: `import "logic.js" as Logic`.
//!
//! To QML that is a JavaScript file whose functions and variables are what
//! `Logic` has. A module is the same thing said the other way round, so the
//! script becomes one: what it declares at the top is exported, what it
//! `.import`s is imported, and `Qt` and the like are imported from where
//! QML's globals are.
//!
//! ```js
//! .pragma library
//! .import QtQuick as QQ
//! var board = [];
//! function index(column, row) { return column + row * 10; }
//! ```
//!
//! ```js
//! import * as QQ from "ljos-web/QtQuick";
//! export var board = [];
//! export function index(column, row) { return column + row * 10; }
//! ```
//!
//! A module is evaluated once, which is what `.pragma library` asks for.
//! Without it Qt gives every object that imports the script a copy of its
//! own, with the object's properties in scope: that is not done, and a name
//! such a script takes from whoever imports it is an error here.
//!
//! A `.js` file whose top level imports or exports is an ECMAScript module
//! already, as Node tells them apart, and is compiled as one: what it
//! exports is what its name reaches, and it has no directives (ljos-ui
//! #1472, as the desktop does).

use std::collections::{BTreeMap, BTreeSet, HashSet};

use ljos_front::{QtTypeOracle, TypeOracle};
use oxc_allocator::Allocator;
use oxc_ast::ast::*;
use oxc_ast_visit::{Visit, VisitMut, walk_mut};
use oxc_parser::Parser;
use oxc_semantic::SemanticBuilder;
use oxc_span::{GetSpan, SourceType, Span};

use super::{
    names::{JS_GLOBALS, PLACED_GLOBALS, QML_GLOBALS, namespace_source},
    paths::{Paths, qt_method},
};
use crate::{Error, Options, build::B, parse_errors, project::Source};

/// `.pragma library`, `.import QtQuick as QQ`: what is not JavaScript.
struct Directives {
    /// The script with the directives commented out, everything else where
    /// it was.
    text: String,
    library: bool,
    imports: Vec<(Source, String)>,
    errors: Vec<Error>,
}

fn directives(source: &str) -> Directives {
    let mut found = Directives {
        text: source.to_string(),
        library: false,
        imports: Vec::new(),
        errors: Vec::new(),
    };
    let mut offset = 0;
    for line in source.split_inclusive('\n') {
        let start = offset + (line.len() - line.trim_start().len());
        offset += line.len();
        let code = line.trim_start().split("//").next().unwrap_or_default();
        let words: Vec<&str> = code.split_whitespace().collect();
        let span = Span::new(start as u32, (start + code.trim_end().len()) as u32);
        match words.as_slice() {
            [".pragma", "library"] => found.library = true,
            [".pragma", ..] => found.errors.push(Error::new(
                "`.pragma library` is the only pragma a script has",
                span,
            )),
            [".import", what, "as", name] | [".import", what, _, "as", name] => {
                let quoted = what.trim_matches(|c| c == '"' || c == '\'');
                let what = if quoted.len() < what.len() {
                    Source::Path(quoted.to_string())
                } else {
                    Source::Module((*what).to_string())
                };
                found.imports.push((what, (*name).to_string()));
            }
            [".import", ..] => {
                found.errors.push(Error::new(
                    "an import of a script is `.import Module as Name`",
                    span,
                ));
            }
            _ => continue,
        }
        found.text.replace_range(start..start + 2, "//");
    }
    found
}

/// Whether the `.js` file `source` is an ECMAScript module: one whose top
/// level has an `import` or an `export`. A classic script can have
/// neither, so none changes what it is. A text that names neither word is
/// not parsed at all.
fn is_module(source: &str) -> bool {
    if !source.contains("import") && !source.contains("export") {
        return false;
    }
    let text = directives(source).text;
    let allocator = Allocator::default();
    // Read as a script, the parser still takes `import` and `export` as a
    // module's declarations, and leaves saying they do not belong to what
    // reads it after.
    Parser::new(&allocator, &text, SourceType::script())
        .parse()
        .program
        .body
        .iter()
        .any(Statement::is_module_declaration)
}

/// What the script imports: its `.import`s, and what an `import("…")`
/// anywhere in it names.
pub(crate) fn imports(source: &str) -> Result<crate::Imports, Vec<Error>> {
    if is_module(source) {
        return module_imports(source);
    }
    let Directives {
        text,
        imports,
        errors,
        ..
    } = directives(source);
    if !errors.is_empty() {
        return Err(errors);
    }
    let mut found = crate::Imports::default();
    for (what, _) in imports {
        match what {
            Source::Module(module) => found.modules.push(module),
            Source::Path(path) => found.paths.push(path),
        }
    }
    // Read as the compiler reads it, so that a script whose `import()`s
    // cannot be said is refused rather than said to import nothing.
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, &text, SourceType::script()).parse();
    if !parsed.diagnostics.is_empty() {
        return Err(parse_errors(parsed.diagnostics));
    }
    crate::listing::later_in_program(&parsed.program, &mut found);
    Ok(found)
}

/// What a `.js` module imports: every specifier its `import`s and
/// `export … from`s name, as a TypeScript module's are read. A package's
/// name and a URL are among them: the compiled module hands those to the
/// bundler as written, and the bundler does not hold a site to its
/// manifest, so they are listed for whoever does to refuse. It has no
/// `@ljos/core` of a TypeScript module's. What an `import("…")` in it
/// names is listed too.
fn module_imports(source: &str) -> Result<crate::Imports, Vec<Error>> {
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, SourceType::mjs()).parse();
    if !parsed.diagnostics.is_empty() {
        return Err(parse_errors(parsed.diagnostics));
    }
    let mut found = super::module::specifiers(&parsed.program, |_| true);
    crate::listing::later_in_program(&parsed.program, &mut found);
    Ok(found)
}

pub(crate) fn compile(source: &str, options: &Options) -> Result<String, Vec<Error>> {
    if is_module(source) {
        return compile_module(source, options);
    }
    let allocator = Allocator::default();
    let Directives {
        text,
        library,
        imports,
        errors,
    } = directives(source);
    if !errors.is_empty() {
        return Err(errors);
    }
    let text = allocator.alloc_str(&text);
    let parsed = Parser::new(&allocator, text, SourceType::script()).parse();
    if !parsed.diagnostics.is_empty() {
        return Err(parse_errors(parsed.diagnostics));
    }
    let mut program = parsed.program;
    let b = B::new(&allocator);

    let aliases: Vec<&str> = imports.iter().map(|(_, alias)| alias.as_str()).collect();
    let free = free(&program, &aliases, library)?;

    let mut paths = Paths::default();
    paths.known.clone_from(&options.files);
    let mut kernel = BTreeSet::new();
    let mut globals = BTreeSet::new();
    Script {
        b,
        paths: &mut paths,
        kernel: &mut kernel,
        free: &free,
        globals: &mut globals,
        as_written: false,
    }
    .visit_program(&mut program);

    // What is declared at the top is what the script is to whoever imports
    // it. A name declared twice is exported once.
    let mut exported = HashSet::new();
    let authored = std::mem::replace(&mut program.body, b.vec());
    let mut body = Vec::new();
    for statement in authored {
        let mut names = Vec::new();
        match &statement {
            Statement::FunctionDeclaration(function) => {
                names.extend(function.id.as_ref().map(|id| id.name.as_str()))
            }
            Statement::ClassDeclaration(class) => {
                names.extend(class.id.as_ref().map(|id| id.name.as_str()))
            }
            Statement::VariableDeclaration(declaration) => {
                for declarator in &declaration.declarations {
                    names.extend(
                        declarator
                            .id
                            .get_binding_identifiers()
                            .iter()
                            .map(|id| id.name.as_str()),
                    );
                }
            }
            _ => {}
        }
        if names.is_empty() || names.iter().any(|name| exported.contains(*name)) {
            body.push(statement);
            continue;
        }
        exported.extend(names.into_iter().map(str::to_string));
        body.push(match statement {
            Statement::FunctionDeclaration(function) => {
                b.export(Declaration::FunctionDeclaration(function))
            }
            Statement::ClassDeclaration(class) => b.export(Declaration::ClassDeclaration(class)),
            Statement::VariableDeclaration(declaration) => {
                b.export(Declaration::VariableDeclaration(declaration))
            }
            other => other,
        });
    }

    let prefix = &options.qt_module;
    let mut head = Vec::new();
    let (files, tables) = paths.statements(b, options);
    if !kernel.is_empty() {
        head.push(b.import_named(kernel.iter().copied(), &format!("{prefix}/object")));
    }
    if !globals.is_empty() {
        head.push(b.import_named(globals.iter().copied(), &format!("{prefix}/QtQml")));
    }
    for (what, alias) in &imports {
        // A script is compiled without its project, so a module of the
        // project has no files here. Said now, not as a 500 for a package
        // path that was never there.
        if let Source::Module(uri) = what
            && !QtTypeOracle.has_module(uri)
            && !options.installed.iter().any(|module| module == uri)
        {
            return Err(vec![Error::new(
                format!(
                    "`{uri}` is not a Qt module or an installed one: a script can't import a module of its project yet; import its script by path"
                ),
                Span::default(),
            )]);
        }
        match namespace_source(what, prefix) {
            Some(module) => head.push(b.import_namespace(alias, &module)),
            None => {
                return Err(vec![Error::new(
                    format!(
                        "`{alias}` is a directory: a script imports a module or another script"
                    ),
                    Span::default(),
                )]);
            }
        }
    }
    head.extend(files);
    head.extend(tables);
    program.body.extend(head);
    program.body.extend(body);
    program.source_type = SourceType::mjs();
    Ok(oxc_codegen::Codegen::new().build(&program).code)
}

/// Where the script names something of QML's, by span start: what it does
/// not declare, and neither imports under `aliases` nor is JavaScript's.
/// Anything else it does not declare is nothing a module could find, and
/// is an error.
fn free(
    program: &Program<'_>,
    aliases: &[&str],
    library: bool,
) -> Result<HashSet<u32>, Vec<Error>> {
    let mut errors = Vec::new();
    let mut free = HashSet::new();
    let semantic = SemanticBuilder::new()
        .with_build_nodes(true)
        .build(program)
        .semantic;
    let scoping = semantic.scoping();
    let mut unresolved: Vec<_> = scoping.root_unresolved_references().iter().collect();
    unresolved.sort_by_key(|(name, _)| name.as_str());
    for (name, references) in unresolved {
        let name = name.as_str();
        let spans = references.iter().map(|reference| {
            semantic
                .nodes()
                .get_node(scoping.get_reference(*reference).node_id())
                .kind()
                .span()
        });
        // A script imported under a name is what the name means, even
        // one a global has.
        if aliases.contains(&name) {
            continue;
        }
        if QML_GLOBALS.contains(&name) || PLACED_GLOBALS.contains(&name) {
            free.extend(spans.map(|span| span.start));
        } else if !JS_GLOBALS.contains(&name) {
            let message = if library {
                format!("`{name}` is not defined")
            } else {
                format!(
                    "`{name}` is not defined: a script that is not a library takes it from the object that imports it, which is not done yet"
                )
            };
            errors.extend(
                spans
                    .min_by_key(|span| span.start)
                    .map(|span| Error::new(message, span)),
            );
        }
    }
    if errors.is_empty() {
        Ok(free)
    } else {
        errors.sort_by_key(|error| error.span.start);
        Err(errors)
    }
}

/// A `.js` file that is an ECMAScript module, as it is: what it exports
/// is what it gives, and it is made once, as a library is. Its paths and
/// what it names of QML's are what they are in a script.
fn compile_module(source: &str, options: &Options) -> Result<String, Vec<Error>> {
    let allocator = Allocator::default();
    // A module has no directives: one is the error it is.
    let text = allocator.alloc_str(source);
    let parsed = Parser::new(&allocator, text, SourceType::mjs()).parse();
    if !parsed.diagnostics.is_empty() {
        return Err(parse_errors(parsed.diagnostics));
    }
    let mut program = parsed.program;
    let b = B::new(&allocator);
    let free = free(&program, &[], true)?;
    // What the module binds at its top level, which the names given to
    // what it asks of QML's must not be.
    let bound: Vec<(String, Span)> = {
        let semantic = SemanticBuilder::new().build(&program).semantic;
        let scoping = semantic.scoping();
        scoping
            .iter_bindings_in(scoping.root_scope_id())
            .map(|symbol| {
                (
                    scoping.symbol_name(symbol).to_owned(),
                    scoping.symbol_span(symbol),
                )
            })
            .collect()
    };

    let mut paths = Paths::default();
    paths.known.clone_from(&options.files);
    let mut kernel = BTreeSet::new();
    let mut globals = BTreeSet::new();
    Script {
        b,
        paths: &mut paths,
        kernel: &mut kernel,
        free: &free,
        globals: &mut globals,
        as_written: false,
    }
    .visit_program(&mut program);

    let prefix = &options.qt_module;
    let mut head = Vec::new();
    let (files, tables) = paths.statements(b, options);
    // `$file1`, `$files1`, `$url`: a module that binds one of them itself
    // would declare it twice. Renaming either is not done, so it is said.
    let given: HashSet<String> = kernel
        .iter()
        .chain(&globals)
        .map(|name| (*name).to_owned())
        .chain((0..paths.count()).map(|index| format!("$file{}", paths.first + index + 1)))
        .chain((0..tables.len()).map(|index| format!("$files{}", index + 1)))
        .collect();
    // Bound at the top it is declared twice; bound in a function, the
    // name the compiler wrote there (`$url`, `URL` of `new URL`) is that
    // binding, not the import or JavaScript's.
    let mut clashing: BTreeMap<u32, (String, Span)> = bound
        .into_iter()
        .filter(|(name, _)| given.contains(name))
        .map(|(name, span)| (span.start, (name, span)))
        .collect();
    clashing.extend(
        captured(&program)
            .into_iter()
            .map(|(name, span)| (span.start, (name, span))),
    );
    let clashes: Vec<Error> = clashing
        .into_values()
        .map(|(name, span)| {
            Error::new(
                format!(
                    "`{name}` is the name the module's import of a QML file or helper takes; call it something else"
                ),
                span,
            )
        })
        .collect();
    if !clashes.is_empty() {
        return Err(clashes);
    }
    if !kernel.is_empty() {
        head.push(b.import_named(kernel.iter().copied(), &format!("{prefix}/object")));
    }
    if !globals.is_empty() {
        head.push(b.import_named(globals.iter().copied(), &format!("{prefix}/QtQml")));
    }
    head.extend(files);
    head.extend(tables);
    let authored = std::mem::replace(&mut program.body, b.vec());
    program.body.extend(head);
    program.body.extend(authored);
    Ok(oxc_codegen::Codegen::new().build(&program).code)
}

/// The bindings a name the compiler wrote resolves to: one it wrote has
/// no span, and is meant to be the module's import or JavaScript's.
fn captured(program: &Program<'_>) -> Vec<(String, Span)> {
    struct Written<'p> {
        scoping: &'p oxc_semantic::Scoping,
        found: Vec<(String, Span)>,
    }
    impl<'a> Visit<'a> for Written<'_> {
        fn visit_identifier_reference(&mut self, identifier: &IdentifierReference<'a>) {
            if identifier.span.is_empty()
                && let Some(reference) = identifier.reference_id.get()
                && let Some(symbol) = self.scoping.get_reference(reference).symbol_id()
            {
                self.found.push((
                    self.scoping.symbol_name(symbol).to_owned(),
                    self.scoping.symbol_span(symbol),
                ));
            }
        }
    }
    let scoping = SemanticBuilder::new()
        .build(program)
        .semantic
        .into_scoping();
    let mut written = Written {
        scoping: &scoping,
        found: Vec::new(),
    };
    written.visit_program(program);
    written.found
}

struct Script<'a, 's> {
    b: B<'a>,
    paths: &'s mut Paths,
    kernel: &'s mut BTreeSet<&'static str>,
    /// Where the script names something of QML's, by span start.
    free: &'s HashSet<u32>,
    /// The ones it still names when the paths are what they are.
    globals: &'s mut BTreeSet<&'static str>,
    /// Inside what an own `Qt` is called with: a path there is that
    /// method's, however it is put together.
    as_written: bool,
}

impl Script<'_, '_> {
    /// `Qt.resolvedUrl(…)` on a `Qt` the script binds itself, an import or
    /// a parameter: that one's method, which is not QML's to rewrite.
    fn calls_own_qt(&self, expression: &Expression<'_>) -> bool {
        let Expression::CallExpression(call) = expression else {
            return false;
        };
        let Expression::StaticMemberExpression(member) = &call.callee else {
            return false;
        };
        qt_method(call).is_some()
            && matches!(&member.object, Expression::Identifier(qt) if !self.free.contains(&qt.span.start))
    }
}

impl<'a> VisitMut<'a> for Script<'a, '_> {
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
        if self.calls_own_qt(expression) {
            // That method is given its arguments as written: a literal, a
            // sum or a choice naming a QML file stays text, not the
            // component QML's would make. No call of QML's `Qt` can be in
            // them, as `Qt` there is still the module's own.
            let as_written = std::mem::replace(&mut self.as_written, true);
            walk_mut::walk_expression(self, expression);
            self.as_written = as_written;
            return;
        }
        if self.as_written {
            walk_mut::walk_expression(self, expression);
            return;
        }
        self.paths.rewrite(self.b, self.kernel, expression, None);
        walk_mut::walk_expression(self, expression);
    }

    fn visit_identifier_reference(&mut self, identifier: &mut IdentifierReference<'a>) {
        if !identifier.span.is_empty()
            && self.free.contains(&identifier.span.start)
            && let Some(global) = QML_GLOBALS
                .iter()
                .chain(PLACED_GLOBALS)
                .find(|global| **global == identifier.name.as_str())
        {
            self.globals.insert(global);
        }
    }

    fn visit_property_key(&mut self, key: &mut PropertyKey<'a>) {
        if !matches!(key, PropertyKey::StringLiteral(_)) {
            walk_mut::walk_property_key(self, key);
        }
    }
}
