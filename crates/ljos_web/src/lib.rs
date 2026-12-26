//! QML in, Solid out.
//!
//! ```text
//! .qml ──oxc (QML mode)──▶ QML tree with Oxc expression leaves
//!      ──lower──────────▶ Oxc Program: component function + JSX nodes
//!      ──resolve────────▶ QML names bound to JavaScript bindings
//!      ──solidjs-compiler▶ templates, grouped effects, delegated events
//! ```
//!
//! One parser, one arena, one AST. The QML grammar is a mode of Oxc's own
//! parser, the lowering builds the nodes Solid's JSX transform takes as input,
//! and Solid's transform runs on them unchanged.

mod build;
pub mod compat;
mod dialects;
pub mod dump;
pub mod files;
pub mod given;
mod listing;
pub use ljos_front::discover;
mod lower;
pub mod message;
pub mod migrate;
mod project;
mod quick;
mod registry;
mod resolve;
pub mod schemas;
mod scope;
pub mod shader;
pub mod shell;
pub mod theme;

use std::borrow::Cow;

use oxc_allocator::Allocator;
use oxc_ast::ast::Program;
use oxc_diagnostics::Diagnostics;
use oxc_span::Span;

pub use project::{Dialect, Project};
pub use qt_types::{native_types, written_types};
pub use solidjs_compiler::CompileOptions as SolidOptions;

use crate::{build::B, lower::Lower, registry::Types, scope::Scopes};

/// What Qt's modules are imported under unless [`Options::qt_module`] says
/// otherwise, which is what `qmlc --imports` reads a specifier by.
pub(crate) const QT_MODULE: &str = "ljos-web";

#[derive(Debug, Clone)]
pub struct Options {
    /// The component's name, normally the file's stem.
    pub name: String,
    /// Module that exports the dialect's singletons (`Shell`, `Theme`, ...).
    pub host_module: String,
    /// Module that exports the unit helpers and `Qt`.
    pub runtime_module: String,
    /// What Qt's modules are imported under: `QtQuick.Controls` is
    /// `ljos-web/QtQuick/Controls`, and the object model `ljos-web/object`.
    pub qt_module: String,
    /// Extension put on the import of a sibling component (`./Name.qml`).
    /// A `.ljos` component's import has `.ljos` in the place of its `.qml`
    /// (`./Name.ljos`, `./Name.ljos.js`), as its file is named: see
    /// [`Options::extension`].
    pub component_extension: String,
    /// Which API the file is written in, as its extension says: a `.ljos`
    /// file is Ljós's, and its own name ends in `.ljos`.
    pub dialect: Dialect,
    /// The files the component is compiled with: what their instances of it
    /// set decides what it takes from outside, and a type none of them is, is
    /// an error. Without a project the file is compiled alone: it takes only
    /// what it declares, and a type it does not know is taken to be a
    /// component next to it.
    pub project: Option<Project>,
    /// The QML files in the file's directory and under it, by their path
    /// from it (`towers/Melee.qml`): what a path may name that is only put
    /// together when the program runs. With those in the directories above
    /// it the file's literals climb to (`../Shells/Focus/Shell.qml`), inside
    /// the project or an import path. None when nobody looked.
    pub files: Option<Vec<String>>,
    /// The other files there, likewise (`images/logo.png`): what a source
    /// written with no suffix (`images/logo`) may be the picture of.
    pub pictures: Option<Vec<String>>,
    /// A path is taken from the file it is written in, whatever it is given
    /// to: what Qt 5 did, and Qt 6 does for a program that sets
    /// `QML_COMPAT_RESOLVE_URLS_ON_ASSIGNMENT`. Otherwise one given to a
    /// property a component declares is taken from the component's file.
    pub urls_on_assignment: bool,
    /// Where the Qt that is installed keeps its QML modules: a module whose
    /// `qmldir` is in its place under one of them is Qt's, which the runtime
    /// puts together from there (`Qt5Compat.GraphicalEffects`). A module
    /// imported that is neither this, nor in Qt's table, nor the runtime's,
    /// nor the project's, is not installed: an error, when the file is
    /// compiled with its project.
    pub qt_imports: Vec<std::path::PathBuf>,
    /// The modules that are installed though no directory says so: those a
    /// page that compiles was built with (`QtQuick.Controls.Basic`).
    pub installed: Vec<String>,
    /// Where each object, binding and `console` call is written, put in the
    /// output for an inspector (`ljos-web/inspect`): the file is called
    /// this there. None for a page that is not inspected, which pays
    /// nothing for it.
    pub inspect: Option<String>,
    /// The file is a shader's type (`ripple.wgsl/Shader.ljos`): the shader
    /// it names is the `.ljsh` the build makes of it. A shader any other
    /// file names (an Effect's `.frag`) is the file, read as it is written.
    pub shader_type: bool,
    /// The schemas its tools have by the types of their `call`
    /// ([`files::Load`] writes them), given to each as if the file did.
    pub schemas: schemas::Schemas,
    pub solid: SolidOptions,
}

impl Options {
    /// What the import of a component file written in `dialect` ends with:
    /// [`component_extension`](Self::component_extension) for a `.qml`
    /// file, and for a `.ljos` one the same with `.ljos` in the place of
    /// its `.qml`, since the two files of a type name are two modules. An
    /// extension that does not start with `.qml` is every file's.
    pub fn extension(&self, dialect: Dialect) -> Cow<'_, str> {
        match (dialect, self.component_extension.strip_prefix(".qml")) {
            (Dialect::Ljos, Some(rest)) => Cow::Owned(format!(".ljos{rest}")),
            _ => Cow::Borrowed(&self.component_extension),
        }
    }
}

impl Default for Options {
    fn default() -> Self {
        Self {
            name: "Component".to_string(),
            host_module: "ljos-web/host".to_string(),
            runtime_module: "ljos-web/runtime".to_string(),
            qt_module: QT_MODULE.to_string(),
            component_extension: ".qml".to_string(),
            dialect: Dialect::Qml,
            project: None,
            files: None,
            pictures: None,
            urls_on_assignment: false,
            qt_imports: Vec::new(),
            installed: Vec::new(),
            inspect: None,
            shader_type: false,
            schemas: schemas::Schemas::default(),
            solid: SolidOptions::default(),
        }
    }
}

#[derive(Debug)]
pub struct Output {
    pub code: String,
    pub map: Option<String>,
    /// What the file has that Qt warns of as it loads it, and runs.
    pub warnings: Vec<Error>,
}

impl Output {
    /// A module with neither a map nor anything to warn of.
    fn plain(code: String) -> Self {
        Self {
            code,
            map: None,
            warnings: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Error {
    pub message: String,
    /// Offsets into the QML source.
    pub span: Span,
    /// What kind of error it is, as `ljos check` names it (`qt-global`):
    /// what an editor keys a fix on. None for one `ljos check` gives no name.
    pub code: Option<&'static str>,
}

impl Error {
    pub(crate) fn new(message: impl Into<String>, span: Span) -> Self {
        Self {
            message: message.into(),
            span,
            code: None,
        }
    }

    pub(crate) fn coded(message: impl Into<String>, span: Span, code: &'static str) -> Self {
        Self {
            code: Some(code),
            ..Self::new(message, span)
        }
    }

    /// One-based line and column of the error in `source`.
    pub fn position(&self, source: &str) -> (usize, usize) {
        place(source, self.span.start)
    }

    /// One-based line and column just past the error in `source`: where an
    /// editor ends its underline. An error with no extent ends where it
    /// starts.
    pub fn end(&self, source: &str) -> (usize, usize) {
        place(source, self.span.end.max(self.span.start))
    }
}

/// Lines and columns count characters, as `ljos check` counts them.
fn place(source: &str, offset: u32) -> (usize, usize) {
    let mut offset = (offset as usize).min(source.len());
    while !source.is_char_boundary(offset) {
        offset -= 1;
    }
    let before = &source[..offset];
    let line = before.matches('\n').count() + 1;
    let column = before.chars().rev().take_while(|c| *c != '\n').count() + 1;
    (line, column)
}

impl From<ljos_syntax::Diagnostic> for Error {
    fn from(diagnostic: ljos_syntax::Diagnostic) -> Self {
        Self::coded(diagnostic.message, diagnostic.span, "syntax")
    }
}

/// Compiles a QML file to a JavaScript module whose default export is a Solid
/// component.
pub fn compile(source: &str, options: &Options) -> Result<Output, Vec<Error>> {
    let allocator = Allocator::default();
    let (program, target, warnings) = lower(&allocator, source, options)?;
    let mut solid = options.solid.clone();
    // The lowering never writes `<Show>`, so Solid's Show pass, which builds
    // the whole program's scoping before it looks for one, would only cost a
    // compile (and the playground compiles on every edit).
    solid.lower_show = false;
    if target == Target::Quick {
        // A binding is a getter the object's slot memoizes itself, and a
        // conditional in one is just an expression.
        solid.wrap_conditionals = false;
        solid.memo_wrapper = solidjs_compiler::Wrapper::Disabled;
        // Nothing of the DOM is in the output: what makes an object is
        // Solid's own `createComponent`.
        if solid.module_name == SolidOptions::default().module_name {
            solid.module_name = "solid-js".into();
        }
    }
    solidjs_compiler::compile_program(&allocator, program, source, &solid)
        .map(|output| Output {
            code: output.code,
            map: output.source_map,
            warnings,
        })
        .map_err(|error| vec![Error::new(error.to_string(), Span::default())])
}

/// Compiles a script a QML file imports (`import "logic.js" as Logic`) to
/// the module that import is: what the script declares, exported.
pub fn compile_script(source: &str, options: &Options) -> Result<Output, Vec<Error>> {
    quick::script::compile(source, options).map(Output::plain)
}

/// Whether `path` names a TypeScript module a QML file imports by path:
/// `size.ts`, or `size.lts`, which may use Ljós's syntax too.
pub fn is_module(path: &str) -> bool {
    quick::module::is_module(path)
}

/// Compiles `source`, the TypeScript module named `name` (`size.lts`), to
/// the ECMAScript module it is with its types erased. `taken`: whether a
/// file is where renaming a `.ts` module to `.lts` would put it, which the
/// error for Ljós's syntax in a `.ts` module says instead of the rename.
pub fn compile_module(
    source: &str,
    name: &str,
    taken: bool,
    options: &Options,
) -> Result<Output, Vec<Error>> {
    quick::module::compile(source, name, taken, options).map(Output::plain)
}

/// What a file imports, read as compiling it reads it: the modules it names
/// and the paths it names, each as written.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Imports {
    pub modules: Vec<String>,
    pub paths: Vec<String>,
    /// What a module names by a bare specifier (`solid-js`), which the
    /// bundler looks for among packages, never beside the file.
    pub packages: Vec<String>,
    /// The globs the bundler expands when it builds, relative to the file
    /// as a path is: `` import(`./pages/${name}.js`) `` is `./pages/*.js`,
    /// and so is `import.meta.glob("./pages/*.js")`. Each reads every file
    /// it matches, so a glob reaches as far as its static part does.
    pub globs: Vec<String>,
}

/// What a QML document imports, from the parser, so that whoever holds a
/// project to a list sees what the compiler will read and nothing else: its
/// `import`s, and what an `import("…")` in any of its scripts names.
pub fn imports(source: &str) -> Result<Imports, Vec<Error>> {
    let allocator = Allocator::default();
    let parsed = ljos_syntax::parse(&allocator, source);
    if !parsed.diagnostics.is_empty() {
        return Err(parsed.diagnostics.into_iter().map(Error::from).collect());
    }
    let mut found = Imports::default();
    for import in &parsed.document.imports {
        match &import.source {
            ljos_syntax::ast::LjosImportSource::Module(module) => {
                found.modules.push(module.to_string())
            }
            ljos_syntax::ast::LjosImportSource::Path(path) => found.paths.push(path.to_string()),
        }
    }
    listing::later_in_document(&parsed.document, &mut found);
    Ok(found)
}

/// What a script imports (`.import "more.js" as More`), or, for a `.js`
/// module, every specifier its `import`s and `export … from`s name, as
/// [`module_imports`] reads a TypeScript module's; and in either, what an
/// `import("…")` anywhere in it names.
pub fn script_imports(source: &str) -> Result<Imports, Vec<Error>> {
    quick::script::imports(source)
}

/// What the TypeScript module `name` imports, statically or with an
/// `import("…")`: every specifier it names but `@ljos/core`'s `import`s and
/// the runtime's API, as written, a package's name and a URL too; a QML
/// module of ljos-web's (`ljos-web/QtQuick`) as the module.
pub fn module_imports(source: &str, name: &str) -> Result<Imports, Vec<Error>> {
    quick::module::imports(source, name)
}

/// Whether `path` names a module the bundler reads as it is, one the
/// compiler never compiles: `.mjs`, `.cjs`, `.mts`, `.cts`, `.jsx` or
/// `.tsx` (a declaration file, `.d.mts`, runs nothing).
pub fn is_plain_module(path: &str) -> bool {
    listing::is_plain_module(path)
}

/// What the module `name`, one [`is_plain_module`] says the bundler reads
/// as it is, imports: statically, with an `import("…")`, or with a
/// `require("…")` in a CommonJS one (`.cjs`, `.cts`), as written.
pub fn plain_module_imports(source: &str, name: &str) -> Result<Imports, Vec<Error>> {
    listing::plain_module(source, name)
}

/// The tree handed to Solid's compiler, printed. Solid never sees this text;
/// it is here to look at what the lowering built.
pub fn lowered_source(source: &str, options: &Options) -> Result<String, Vec<Error>> {
    lowered(source, options).map(|output| output.code)
}

/// [`lowered_source`], with what compiling the file warns of.
pub(crate) fn lowered(source: &str, options: &Options) -> Result<Output, Vec<Error>> {
    let allocator = Allocator::default();
    let (program, _, warnings) = lower(&allocator, source, options)?;
    Ok(Output {
        warnings,
        ..Output::plain(oxc_codegen::Codegen::new().build(&program).code)
    })
}

/// Solid takes a `ref` prop as where to put what an element or component
/// makes, never as a value, so a QML property of that name would reach its
/// object as something else: it is an error instead.
pub(crate) fn solid_takes(member: &ljos_syntax::ast::LjosMember<'_>) -> Option<Error> {
    use ljos_syntax::ast::LjosMember;
    let span = match member {
        LjosMember::Binding(binding) if binding.name.as_simple() == Some("ref") => {
            binding.name.span
        }
        LjosMember::Property(property) if property.name.name.as_str() == "ref" => {
            property.name.span
        }
        _ => return None,
    };
    Some(Error::new(
        "a property named `ref` is not supported by the web target: Solid takes `ref` as a reference to the object",
        span,
    ))
}

pub(crate) fn parse_errors(diagnostics: Diagnostics) -> Vec<Error> {
    diagnostics
        .into_iter()
        .map(|diagnostic| {
            let span = diagnostic
                .labels
                .first()
                .map_or_else(Span::default, |label| {
                    let start = label.offset();
                    Span::new(start, start + label.len())
                });
            Error::coded(diagnostic.message.to_string(), span, "syntax")
        })
        .collect()
}

/// What the file's types are, which decides everything about the output.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Target {
    /// A dialect of the registry: its elements are the target's own.
    Dialect,
    /// Qt's modules: objects of the QtQuick runtime.
    Quick,
}

/// The module, what it is for, and what is to be warned of in the file.
fn lower<'a>(
    allocator: &'a Allocator,
    source: &'a str,
    options: &Options,
) -> Result<(Program<'a>, Target, Vec<Error>), Vec<Error>> {
    let parsed = ljos_syntax::parse(allocator, source);
    if !parsed.diagnostics.is_empty() {
        return Err(parsed.diagnostics.into_iter().map(Error::from).collect());
    }

    // The file is part of its own project: it may use itself, and its inline
    // components are used nowhere else.
    let open = options.project.is_none();
    let mut project = options.project.clone().unwrap_or_default();
    // The file being compiled is its project's in its own dialect, whatever
    // was read beside it.
    project.insert_document(&options.name, &parsed.document, options.dialect);
    let types = Types::of(&parsed.document.imports);
    let b = B::new(allocator);
    if !types.has_dialect() {
        let (program, warnings) = quick::lower(b, source, parsed.document, &project, options)?;
        return Ok((program, Target::Quick, warnings));
    }
    let usages = project.usages();

    let mut errors = Vec::new();
    let scopes = Scopes::analyze(&parsed.document, &mut errors);
    let mut lower = Lower::new(b, &scopes, types, &project, &usages, &options.name, open);
    let component = lower.component(&options.name, parsed.document.root);
    errors.append(&mut lower.errors);
    let Some(component) = component else {
        return Err(errors);
    };

    let mut body = b.vec();
    body.extend(std::mem::take(&mut lower.inline));
    body.push(component);
    let mut program = b.program(source, body);
    let resolved = resolve::resolve(b, &mut program, &scopes, types, &mut errors);
    if !errors.is_empty() {
        return Err(errors);
    }

    let mut imports = Vec::new();
    if !lower.solid.is_empty() {
        imports.push(b.import_named(lower.solid.iter().copied(), "solid-js"));
    }
    let mut runtime = lower.runtime.clone();
    runtime.extend(resolved.runtime);
    if !runtime.is_empty() {
        imports.push(b.import_named(runtime.iter().copied(), &options.runtime_module));
    }
    if !resolved.host.is_empty() {
        imports.push(b.import_named(
            resolved.host.iter().map(String::as_str),
            &options.host_module,
        ));
    }
    for component in &lower.components {
        let source = format!(
            "./{component}{}",
            options.extension(project.dialect(component))
        );
        imports.push(b.import_default(component, &source));
    }
    for (index, import) in imports.into_iter().enumerate() {
        program.body.insert(index, import);
    }
    Ok((program, Target::Dialect, Vec::new()))
}
