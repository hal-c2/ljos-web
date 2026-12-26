//! A project given as texts, compiled as `qmlc` compiles it from a
//! directory: what a page that compiles QML does.
//!
//! Each file is compiled by [`Load::compile`] over [`Memory`], with the
//! project's directory as the root, so its output is what `qmlc --root DIR`
//! prints for it. What a page needs on top of that is how the modules link:
//! which of their imports name another file of the project and which a
//! module of the page's, what each exports, and where each says
//! `import.meta`, which no address a page makes a module at can stand for.
//! Those are given as offsets in UTF-16 code units, as a page's strings
//! count them.

use std::{
    collections::{BTreeMap, BTreeSet, HashMap},
    path::{Component, Path, PathBuf},
};

use ljos_syntax::ast::LjosImportSource;
use oxc_allocator::Allocator;
use oxc_span::SourceType;
use oxc_syntax::module_record::ExportExportName;

use crate::{
    Options,
    compat::{self, Compat, Written},
    files::{Load, Memory},
};

/// `aliases`: the module `module` is the directory `dir` of the project, as
/// `ljos run --alias` imports it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Alias {
    pub module: String,
    pub dir: String,
}

#[derive(Debug, Clone, Default)]
pub struct Request {
    /// Each file of the project, by its path from the project's directory.
    pub files: BTreeMap<String, String>,
    /// The file to compile, with every file it needs.
    pub entry: String,
    pub aliases: Vec<Alias>,
    /// Directories of the project a module is looked for in before its
    /// place under the project's own, as `qmlc -I` looks.
    pub imports: Vec<String>,
    /// The modules the page can give what it compiles (`solid-js`,
    /// `ljos-web/QtQuick`): an import of any other is an error where the QML
    /// imports it. None when anything goes.
    pub modules: Option<BTreeSet<String>>,
    /// The QML modules the page has besides those of Qt's table and the
    /// runtime's: one of Qt's own QML that it was built with.
    pub installed: Vec<String>,
    /// The type dumps of the project (`ljostypes.json`), by their paths
    /// among `files`, whose types stand in as `qmlc --types` makes them.
    /// None for every file of the project named `ljostypes.json`, as native
    /// Ljós finds them.
    pub types: Option<Vec<String>>,
    /// Whether each object says where it is written, as `qmlc --inspect`.
    pub inspect: bool,
    /// Whether the project's `.qml` files are lowered to Ljós's API before
    /// they compile, as `qmlc --compat` (docs/LJOS_WEB.md A35).
    pub compat: Compat,
    /// What `import QtQuick.Controls` is to that pass, as `qmlc --style`.
    pub style: Option<String>,
}

/// The name a type dump has, wherever in the project it is.
pub const DUMP_NAME: &str = "ljostypes.json";

/// Where a file's import is to.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Target {
    /// Another file of the project, by its path.
    File(String),
    /// A module the page has: `ljos-web/QtQuick`.
    Module(String),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Link {
    /// The specifier's string literal, quotes and all.
    pub start: u32,
    pub end: u32,
    pub target: Target,
}

/// One compiled file.
#[derive(Debug, Clone)]
pub struct Module {
    /// Its path in the project, as the links name it.
    pub file: String,
    /// What `qmlc` prints for it.
    pub code: String,
    pub links: Vec<Link>,
    /// Where it says `import.meta`.
    pub metas: Vec<(u32, u32)>,
    /// The names it exports, `default` among them, with those an
    /// `export *` of another file of the project brings.
    pub exports: BTreeSet<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Diagnostic {
    /// The file as it was given, when the problem is in one.
    pub file: Option<String>,
    /// Where it starts and ends, 1-based, columns in characters: what
    /// `ljos check` prints and an editor underlines.
    pub line: Option<usize>,
    pub column: Option<usize>,
    pub end_line: Option<usize>,
    pub end_column: Option<usize>,
    pub message: String,
    /// What kind of problem, as `ljos check` names it: `syntax`,
    /// `qt-global`, `ts-forbidden`.
    pub code: Option<String>,
}

impl Diagnostic {
    /// A problem with a file as a whole, or with none.
    fn whole(file: Option<String>, message: String) -> Self {
        Self {
            file,
            line: None,
            column: None,
            end_line: None,
            end_column: None,
            message,
            code: None,
        }
    }

    /// A compile error, where it is in the file's text.
    fn of(file: String, source: &str, error: crate::Error) -> Self {
        let (line, column) = error.position(source);
        let (end_line, end_column) = error.end(source);
        Self {
            file: Some(file),
            line: Some(line),
            column: Some(column),
            end_line: Some(end_line),
            end_column: Some(end_column),
            message: error.message,
            code: error.code.map(str::to_string),
        }
    }
}

#[derive(Debug, Clone)]
pub struct Compiled {
    /// The entry first, then each file it needs, in the order found.
    pub modules: Vec<Module>,
    /// What was wrong and did not stop the compile, as `qmlc` warns of it.
    pub warnings: Vec<String>,
    /// Under [`Compat::Lower`], each file the pass kept as it is written,
    /// by its path as it was given, with why: what `qmlc --compat-report`
    /// says, so a page can tell a lowered project from one kept whole.
    pub kept: Vec<(String, String)>,
    /// The files with a tool whose schemas its types would write, where this
    /// is built without what writes them (`schemas` in Cargo.toml): compiled
    /// here, those tools have only the schemas written by hand.
    pub schemas: Vec<String>,
}

/// The files given, as a compile reads them.
fn memory_of(files: &BTreeMap<String, String>) -> Memory {
    Memory::new(
        files
            .iter()
            .map(|(path, text)| (path.as_str(), text.as_str())),
    )
}

/// The project's directory, which the files are given from.
const ROOT: &str = "/";

/// Compiles the entry and every file of the project it imports, each as
/// `qmlc --root` compiles it. Nothing is compiled for the page that it
/// cannot link: all of it, or what was wrong.
pub fn compile(request: &Request) -> Result<Compiled, Vec<Diagnostic>> {
    let (mut files, given) = aliased(&request.files, &request.aliases);
    let dumped = dumped(request, &mut files)?;
    let named = |file: &str| given.get(file).cloned().unwrap_or_else(|| file.to_string());
    let imports: Vec<PathBuf> = request
        .imports
        .iter()
        .filter_map(|dir| normal(dir))
        .map(|dir| Path::new(ROOT).join(dir))
        .collect();
    let entry = normal(&request.entry)
        .filter(|entry| files.contains_key(entry))
        .ok_or_else(|| {
            vec![Diagnostic::whole(
                Some(request.entry.clone()),
                "no such file".into(),
            )]
        })?;
    let mut kept = Vec::new();
    let mut written: HashMap<String, Written> = HashMap::new();
    // Lowered once for the whole page: the texts the pass writes, and the
    // rows modules beside them, are files of the project from then on, as
    // `ljos migrate` would leave them. A `.ljos` entry is read as written,
    // and the `.qml` files of its project are lowered around it.
    if request.compat == Compat::Lower && ljos_ir::files::is_component_file(&entry) {
        let memory = memory_of(&files);
        let load = Load {
            root: Some(PathBuf::from(ROOT)),
            imports: imports.clone(),
            dumped: dumped.clone(),
            ..Load::new(&memory)
        };
        let lowered = compat::lower(
            &load,
            &Path::new(ROOT).join(&entry),
            &[],
            request.style.as_deref(),
        );
        for (path, text) in lowered.texts {
            if let Ok(path) = path.strip_prefix(ROOT) {
                files.insert(path.to_string_lossy().into_owned(), text);
            }
        }
        for (path, file) in lowered.written {
            if let Ok(path) = path.strip_prefix(ROOT) {
                written.insert(path.to_string_lossy().into_owned(), file);
            }
        }
        for (path, cause) in lowered.kept {
            if let Ok(path) = path.strip_prefix(ROOT) {
                kept.push((named(&path.to_string_lossy()), cause));
            }
        }
    }
    let memory = memory_of(&files);
    let load = Load {
        root: Some(PathBuf::from(ROOT)),
        imports,
        dumped,
        ..Load::new(&memory)
    };

    let mut modules: Vec<Module> = Vec::new();
    let mut diagnostics = Vec::new();
    let mut warnings = Vec::new();
    let mut schemas = Vec::new();
    let mut seen = BTreeSet::from([entry.clone()]);
    let mut pending = vec![entry];
    let mut index = 0;
    while index < pending.len() {
        let file = pending[index].clone();
        index += 1;
        // A shader a `ShaderItem` draws is no module of the project's: the
        // page is given what it draws, as the build gives it (vite.js).
        if crate::shader::is_shader(&file) {
            modules.push(shader_module(&file, &files));
            continue;
        }
        let mut options = Options {
            installed: request.installed.clone(),
            inspect: request.inspect.then(|| file.clone()),
            ..Options::default()
        };
        let path = Path::new(ROOT).join(&file);
        let Some(compiled) = load.compile(&path, &mut options, false, false) else {
            continue;
        };
        if compiled.schemas.wanted {
            schemas.push(named(&file));
        }
        let unwritten = compiled.schemas.warning(&named(&file));
        for warning in compiled.warnings.into_iter().chain(unwritten) {
            if !warnings.contains(&warning) {
                warnings.push(warning);
            }
        }
        // What is wrong in a lowered file is said where it is written.
        let written = written.get(&file);
        let source = written.map_or(&compiled.source, |written| &written.source);
        let placed = |error| match written {
            Some(written) => written.place(error),
            None => error,
        };
        let output = match compiled.result {
            Ok(mut output) => {
                for warning in std::mem::take(&mut output.warnings) {
                    let warning = placed(warning);
                    let (line, column) = warning.position(source);
                    warnings.push(format!(
                        "{}:{line}:{column}: {}",
                        named(&file),
                        warning.message
                    ));
                }
                output
            }
            Err(errors) => {
                diagnostics.extend(
                    errors
                        .into_iter()
                        .map(|error| Diagnostic::of(named(&file), source, placed(error))),
                );
                continue;
            }
        };
        let module = linked(&file, output.code);
        for link in &module.links {
            match &link.target {
                Target::File(target) => {
                    // The type a shader is (`ripple.wgsl/Shader.ljos`) is
                    // made of the shader, and a shader may be given only
                    // as the `.ljsh` made of it.
                    let made = load.has(&Path::new(ROOT).join(target))
                        || (crate::shader::is_shader(target)
                            && files.contains_key(&crate::shader::prebuilt(target)));
                    if !files.contains_key(target) && !made {
                        diagnostics.push(Diagnostic::whole(
                            Some(named(&file)),
                            format!("`{target}` is not among the files given"),
                        ));
                    } else if seen.insert(target.clone()) {
                        pending.push(target.clone());
                    }
                }
                Target::Module(specifier) => {
                    if request
                        .modules
                        .as_ref()
                        .is_some_and(|modules| !modules.contains(specifier))
                    {
                        let error = placed(absent(&compiled.source, specifier));
                        diagnostics.push(Diagnostic::of(named(&file), source, error));
                    }
                }
            }
        }
        modules.push(module);
    }
    if !diagnostics.is_empty() {
        // A file that does not parse is left out of the project, so what
        // imports it is told its type is unknown: the syntax error is why.
        // The file's own compile says its syntax errors too: each once.
        let mut broken = syntax_errors(&files, &named);
        for diagnostic in diagnostics {
            if !broken.contains(&diagnostic) {
                broken.push(diagnostic);
            }
        }
        return Err(broken);
    }
    starred(&mut modules);
    Ok(Compiled {
        modules,
        warnings,
        kept,
        schemas,
    })
}

/// Puts the stand-ins of the project's type dumps among its files, where
/// `qmlc --types` shows them, and says where that is: None when the project
/// has no dump. A dump that does not read is the whole answer.
fn dumped(
    request: &Request,
    files: &mut BTreeMap<String, String>,
) -> Result<Option<PathBuf>, Vec<Diagnostic>> {
    let paths: Vec<String> = match &request.types {
        Some(paths) => paths.clone(),
        None => request
            .files
            .keys()
            .filter(|path| path.rsplit('/').next() == Some(DUMP_NAME))
            .filter(|path| {
                path.split('/')
                    .all(|part| !part.starts_with(['.', '+']) && part != "node_modules")
            })
            .cloned()
            .collect(),
    };
    if paths.is_empty() {
        return Ok(None);
    }
    let mut read = Vec::new();
    for path in paths {
        let Some(text) = request.files.get(&path) else {
            return Err(vec![Diagnostic::whole(Some(path), "no such file".into())]);
        };
        match crate::dump::read(&path, text) {
            Ok(dump) => read.push((path, dump)),
            Err(error) => return Err(vec![dump_diagnostic(error)]),
        }
    }
    let stand_ins = crate::dump::stand_ins(&read).map_err(|error| vec![dump_diagnostic(error)])?;
    for (path, text) in stand_ins {
        files.insert(format!("{}/{path}", crate::dump::DIRECTORY), text);
    }
    Ok(Some(Path::new(ROOT).join(crate::dump::DIRECTORY)))
}

fn dump_diagnostic(error: crate::dump::DumpError) -> Diagnostic {
    Diagnostic {
        line: Some(error.line),
        column: Some(error.column),
        end_line: Some(error.line),
        end_column: Some(error.column),
        ..Diagnostic::whole(Some(error.file), error.message)
    }
}

/// What does not parse among the QML files of the project: those it
/// reads, so not a `.qml` file the `.ljos` file of its name is read in
/// place of.
fn syntax_errors(
    files: &BTreeMap<String, String>,
    named: &dyn Fn(&str) -> String,
) -> Vec<Diagnostic> {
    use ljos_ir::files::Dialect;
    let read = |file: &str| match ljos_ir::files::split(file) {
        Some((key, Dialect::Qml)) => !files.contains_key(&format!("{key}.ljos")),
        Some((_, Dialect::Ljos)) => true,
        None => false,
    };
    let mut found = Vec::new();
    for (file, source) in files.iter().filter(|(file, _)| read(file)) {
        let allocator = Allocator::default();
        for error in ljos_syntax::parse(&allocator, source).diagnostics {
            found.push(Diagnostic::of(named(file), source, error.into()));
        }
    }
    found
}

/// The files as the compiler is to see them: an aliased module's own files
/// are those of its directory, at the module's place. With them, the path
/// each was given as, where that is another.
fn aliased(
    files: &BTreeMap<String, String>,
    aliases: &[Alias],
) -> (BTreeMap<String, String>, HashMap<String, String>) {
    let mut shown: BTreeMap<String, String> = files
        .iter()
        .filter_map(|(path, text)| Some((normal(path)?, text.clone())))
        .collect();
    let mut given = HashMap::new();
    // Directly in `dir`, not in a directory under it: a module's own files.
    let direct = |path: &str, dir: &str| {
        path.strip_prefix(dir)
            .and_then(|rest| rest.strip_prefix('/'))
            .filter(|rest| !rest.contains('/'))
            .map(str::to_string)
    };
    for alias in aliases {
        let (Some(dir), place) = (normal(&alias.dir), alias.module.replace('.', "/")) else {
            continue;
        };
        shown.retain(|path, _| direct(path, &place).is_none());
        for (path, text) in files {
            let Some(path) = normal(path) else { continue };
            if let Some(name) = direct(&path, &dir) {
                let at = format!("{place}/{name}");
                given.insert(at.clone(), path.clone());
                shown.insert(at, text.clone());
            }
        }
    }
    (shown, given)
}

/// A path of the project as one: `a/b.qml`, with no `.`, `..` or leading
/// slash. None for one that leaves the project.
fn normal(path: &str) -> Option<String> {
    let mut parts = Vec::new();
    for part in Path::new(path).components() {
        match part {
            Component::Normal(name) => parts.push(name.to_str()?),
            Component::ParentDir => {
                parts.pop()?;
            }
            _ => {}
        }
    }
    (!parts.is_empty()).then(|| parts.join("/"))
}

/// What a module imports and exports, read from what was compiled.
fn linked(file: &str, code: String) -> Module {
    let allocator = Allocator::default();
    let parsed = oxc_parser::Parser::new(&allocator, &code, SourceType::mjs()).parse();
    let record = &parsed.module_record;
    let units = Units::of(&code);
    let directory = Path::new(file).parent().unwrap_or(Path::new(""));
    let target = |specifier: &str| {
        if specifier.starts_with("./") || specifier.starts_with("../") {
            Target::File(
                normal(&directory.join(specifier).to_string_lossy())
                    .unwrap_or_else(|| specifier.to_string()),
            )
        } else {
            Target::Module(specifier.to_string())
        }
    };
    let mut links = Vec::new();
    for (specifier, requests) in &record.requested_modules {
        let target = target(specifier.as_str());
        for request in requests {
            links.push(Link {
                start: units.at(request.span.start),
                end: units.at(request.span.end),
                target: target.clone(),
            });
        }
    }
    // `import("./Page.qml")`: only one written as a string is the project's
    // to link; one put together when it runs is the page's to resolve.
    for import in &record.dynamic_imports {
        let written =
            &code[import.module_request.start as usize..import.module_request.end as usize];
        let specifier = written
            .strip_prefix('"')
            .and_then(|rest| rest.strip_suffix('"'));
        if let Some(specifier) = specifier.filter(|specifier| !specifier.contains(['\\', '"'])) {
            links.push(Link {
                start: units.at(import.module_request.start),
                end: units.at(import.module_request.end),
                target: target(specifier),
            });
        }
    }
    links.sort_by_key(|link| link.start);
    let metas = record
        .import_metas
        .iter()
        .map(|span| (units.at(span.start), units.at(span.end)))
        .collect();
    let mut exports = BTreeSet::new();
    for entry in record
        .local_export_entries
        .iter()
        .chain(&record.indirect_export_entries)
    {
        match &entry.export_name {
            ExportExportName::Name(name) => {
                exports.insert(name.name.to_string());
            }
            ExportExportName::Default(_) => {
                exports.insert("default".to_string());
            }
            ExportExportName::Null => {}
        }
    }
    // An `export *` of another file brings what that one exports, which is
    // known once all are compiled.
    for entry in &record.star_export_entries {
        if let Some(request) = &entry.module_request
            && let Some(path) = normal(&directory.join(request.name.as_str()).to_string_lossy())
        {
            exports.insert(format!("*{path}"));
        }
    }
    Module {
        file: file.to_string(),
        code,
        links,
        metas,
        exports,
    }
}

/// The module a shader is to the page: the address of the `.ljsh` it is
/// drawn with, which holds it. A build that compiles no shaders (this one
/// as wasm) draws the `.ljsh` given beside it (`ripple.wgsl.ljsh`); one
/// that does not compile is a `.ljsh` of no stages, whose error the item's
/// `state` says.
fn shader_module(file: &str, files: &BTreeMap<String, String>) -> Module {
    use crate::shader;
    let name = file.rsplit('/').next().unwrap_or(file);
    let prebuilt = files.get(&shader::prebuilt(file));
    let source = files.get(file);
    let vertex = file
        .strip_suffix(".frag")
        .and_then(|stem| files.get(&format!("{stem}.vert")));
    let made = match (prebuilt, source) {
        (Some(artifact), source) if source.is_none() || !cfg!(feature = "shaders") => {
            shader::artifact(&format!("{name}.ljsh"), artifact, None)
        }
        (_, Some(source)) => shader::artifact(name, source, vertex.map(String::as_str)),
        _ => Err(format!("`{file}` is not among the files given")),
    };
    let text = made.unwrap_or_else(|log| shader::failed(&log));
    let address = format!("data:application/json,{}", escaped(&text));
    Module {
        file: file.to_string(),
        code: format!(
            "export default {};\n",
            serde_json::to_string(&address).unwrap_or_default()
        ),
        links: Vec::new(),
        metas: Vec::new(),
        exports: BTreeSet::from(["default".to_string()]),
    }
}

/// `text` as a part of an address, as `encodeURIComponent` writes it.
fn escaped(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&byte) {
            out.push(byte as char);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

/// Puts in place of each `*file` of a module's exports what that file
/// exports, `default` aside.
fn starred(modules: &mut [Module]) {
    let mut changed = true;
    while changed {
        changed = false;
        let known: HashMap<String, BTreeSet<String>> = modules
            .iter()
            .map(|module| (module.file.clone(), module.exports.clone()))
            .collect();
        for module in modules.iter_mut() {
            let stars: Vec<String> = module
                .exports
                .iter()
                .filter(|name| name.starts_with('*'))
                .cloned()
                .collect();
            for star in stars {
                for name in known.get(&star[1..]).into_iter().flatten() {
                    if name != "default"
                        && !name.starts_with('*')
                        && module.exports.insert(name.clone())
                    {
                        changed = true;
                    }
                }
            }
        }
    }
    for module in modules {
        module.exports.retain(|name| !name.starts_with('*'));
    }
}

/// An import of a module the page cannot give: an error where the QML
/// imports it, as that of a module nobody has.
fn absent(source: &str, specifier: &str) -> crate::Error {
    let uri = specifier
        .strip_prefix("ljos-web/")
        .unwrap_or(specifier)
        .replace('/', ".");
    let allocator = Allocator::default();
    let parsed = ljos_syntax::parse(&allocator, source);
    // The import of the module itself, else of the one nearest above it.
    let import = parsed
        .document
        .imports
        .iter()
        .filter_map(|import| match &import.source {
            LjosImportSource::Module(imported) => Some((imported.to_string(), import)),
            _ => None,
        })
        .filter(|(imported, _)| *imported == uri || uri.starts_with(&format!("{imported}.")))
        .max_by_key(|(imported, _)| imported.len())
        .map(|(_, import)| import);
    let span = import.map_or_else(oxc_span::Span::default, |import| import.span);
    let message = if uri == "QtQuick.Controls" || uri.starts_with("QtQuick.Controls.") {
        format!(
            "module \"{uri}\" is not in this page: the styles of Qt Quick Controls are QML of Qt's own, which a page has only when it was built with them (ljos-web requests 13 and 36)"
        )
    } else {
        format!("module \"{uri}\" is not in this page")
    };
    crate::Error::new(message, span)
}

/// Byte offsets of a text as UTF-16 code units.
struct Units<'t> {
    text: &'t str,
}

impl<'t> Units<'t> {
    fn of(text: &'t str) -> Self {
        Self { text }
    }

    fn at(&self, byte: u32) -> u32 {
        let byte = (byte as usize).min(self.text.len());
        if self.text.is_ascii() {
            return byte as u32;
        }
        self.text[..byte].encode_utf16().count() as u32
    }
}
