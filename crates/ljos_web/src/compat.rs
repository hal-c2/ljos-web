//! Qt's QML lowered to Ljós's API before it is compiled
//! (docs/LJOS_WEB.md A35, ljos-ui's docs/adr/0004-compat-lowering-before-the-ir.md).
//!
//! With [`Compat::Lower`] a `.qml` file is not compiled as it is written:
//! `qml_compat`'s pass rewrites the project's files to Ljós's API, each with
//! the files it names, all of them or none (a group), and the compile reads
//! the lowered texts in their place. That is the pass `ljos run --compat
//! lower` runs, and `ljos migrate` writes, so a file is lowered to the same
//! text on every target. The pass only ever sees the project's own files:
//! a module of Qt's, of the runtime's or of a stand-in is read, never
//! written. A `.ljos` file is Ljós's API already and is never lowered.

use std::{
    collections::{BTreeMap, BTreeSet, HashMap},
    ops::Range,
    path::{Path, PathBuf},
    str::FromStr,
};

use oxc_span::Span;
use qml_compat::{Held, Lowering, ProjectScript};

use crate::{
    Error, Project,
    files::{Files, Load, directory, normalized},
    project::Dialect,
};

/// Whether a `.qml` file runs as it is written or lowered to Ljós's API
/// first: `--compat keep|lower`, as `ljos run` takes it.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum Compat {
    /// As it is written: what the web has always compiled.
    #[default]
    Keep,
    /// Lowered to Ljós's API with its group, where the pass can.
    Lower,
}

impl FromStr for Compat {
    type Err = String;

    fn from_str(text: &str) -> Result<Self, Self::Err> {
        match text {
            "keep" => Ok(Self::Keep),
            "lower" => Ok(Self::Lower),
            other => Err(format!("`--compat {other}`: it is `keep` or `lower`")),
        }
    }
}

/// What the pass made of a project: the texts the compile reads in place of
/// the files there, and the rows modules it wrote beside them, by their
/// absolute paths; and why each file it kept was kept.
#[derive(Debug, Default)]
pub struct Lowered {
    pub texts: BTreeMap<PathBuf, String>,
    /// Each file of `texts` that was lowered, as it is written. A rows
    /// module is written nowhere else, and has none.
    pub written: BTreeMap<PathBuf, Written>,
    /// Each file kept as it is written, with why: the first fault the pass
    /// found in its group.
    pub kept: Vec<(PathBuf, String)>,
}

/// A lowered file as it is written, and what of it the pass changed: what is
/// wrong in the lowered text is said where it is in this one, which is the
/// one a person has.
#[derive(Debug, Clone)]
pub struct Written {
    pub source: String,
    /// In order, not overlapping: the bytes of `source` that were replaced,
    /// and how many took their place.
    changes: Vec<(Range<usize>, usize)>,
}

impl Written {
    /// `error`, found in the lowered text, at its place in `source`.
    pub fn place(&self, error: Error) -> Error {
        let Span { start, end, .. } = error.span;
        Error {
            span: Span::new(self.offset(start, false), self.offset(end, true)),
            ..error
        }
    }

    /// Where `lowered`, an offset into the lowered text, is in `source`. One
    /// in what the pass wrote is where that starts, or where it ends when
    /// it is the `end` of a span.
    fn offset(&self, lowered: u32, end: bool) -> u32 {
        let lowered = lowered as usize;
        let (mut replaced, mut written) = (0, 0);
        for (range, length) in &self.changes {
            let start = range.start - replaced + written;
            let past = start + length;
            if lowered < start || (end && lowered == start) {
                break;
            }
            if lowered < past || (end && lowered == past) {
                return if end { range.end } else { range.start } as u32;
            }
            replaced += range.len();
            written += length;
        }
        (lowered + replaced - written) as u32
    }
}

/// Lowers the project the file `entry` is compiled with, as [`Load`] finds
/// it. `style` is what `import QtQuick.Controls` is (Basic when none).
pub fn lower(load: &Load, entry: &Path, qt: &[PathBuf], style: Option<&str>) -> Lowered {
    let Some(pass) = pass(load, entry, qt, style, &|_| true) else {
        return Lowered::default();
    };
    let mut done = Lowered::default();
    for edit in pass.edits {
        // Nothing was written before, so there is nothing to drop.
        if let qml_compat::ScriptEdit::Put { path, text } = edit
            && let Some(path) = normalized(&pass.base.join(path))
        {
            done.texts.insert(path, text);
        }
    }
    for key in &pass.lowered {
        let Some(path) = pass.paths.get(key) else {
            continue;
        };
        match pass.lowering.lowering(key) {
            Some(qml_compat::Outcome::Kept(kept)) => {
                done.kept.push((path.clone(), kept.cause.to_string()));
            }
            Some(qml_compat::Outcome::Lowered(lowered)) => {
                let Some(source) = pass.sources.get(key) else {
                    continue;
                };
                if *source == lowered.text {
                    continue;
                }
                let changes = lowered
                    .changes
                    .iter()
                    .map(|change| (change.range.clone(), change.replacement.len()))
                    .collect();
                let written = Written {
                    source: source.clone(),
                    changes,
                };
                done.texts.insert(path.clone(), lowered.text.clone());
                done.written.insert(path.clone(), written);
            }
            _ => {}
        }
    }
    done
}

/// The pass over the project the file `entry` is compiled with, settled.
pub(crate) struct Pass {
    pub lowering: Lowering,
    /// The file read for each key: the one a selector chose, by its
    /// canonical path.
    pub paths: HashMap<String, PathBuf>,
    pub sources: HashMap<String, String>,
    /// The files the pass was free to write.
    pub lowered: BTreeSet<String>,
    /// The rows modules it wrote, by their paths from `base`.
    pub edits: Vec<qml_compat::ScriptEdit>,
    /// The canonical directory of `entry`, which the keys are from.
    pub base: PathBuf,
}

/// [`lower`]'s pass, free to write only the project's own `.qml` files
/// that `writable` takes (by their canonical paths). The others are read:
/// a group that holds one is kept whole, as `ljos migrate` keeps a group
/// with a file it was not given.
pub(crate) fn pass(
    load: &Load,
    entry: &Path,
    qt: &[PathBuf],
    style: Option<&str>,
    writable: &dyn Fn(&Path) -> bool,
) -> Option<Pass> {
    let mut warnings = Vec::new();
    let project = load.project(entry, qt, &mut warnings);
    let base = load.files.canonicalize(directory(entry))?;
    let root = load
        .root
        .clone()
        .or_else(|| {
            let entry = load.files.canonicalize(entry)?;
            Some(load.project_root(&entry))
        })
        .and_then(|root| load.files.canonicalize(&root))
        .unwrap_or_else(|| base.clone());
    // What is looked in for a module that is not the project's own: read
    // where a file names it, never lowered. An import directory (`-I`)
    // inside the project is where it keeps its own modules, and stays its
    // own; a stand-in, a dump or Qt's is never the project's, wherever it is.
    let imports = (load.imports.iter())
        .filter_map(|path| load.files.canonicalize(path))
        .filter(|path| !path.starts_with(&root));
    let others: Vec<PathBuf> = (load.with.iter())
        .chain(load.dumped.iter())
        .chain(qt)
        .filter_map(|path| load.files.canonicalize(path))
        .filter(|path| *path != root)
        .chain(imports)
        .collect();
    let own = |path: &Path| path.starts_with(&root) && !others.iter().any(|o| path.starts_with(o));

    let mut lowering = Lowering::new();
    let mut sources = HashMap::new();
    let mut paths = HashMap::new();
    let mut lowered = BTreeSet::new();
    let mut owned = BTreeSet::new();
    for key in project.keys() {
        let Some(path) = normalized(&base.join(project.file_name(key))) else {
            continue;
        };
        let path = load.chosen(&path);
        let Some(text) = load.files.read(&path) else {
            continue;
        };
        if own(&path) {
            owned.insert(key.clone());
        }
        // A `.ljos` file is Ljós's API already: the pass never sees it, as
        // ljos-ui's never does. Held read-only it would be a file that
        // stays Qt's, and every `.qml` file it uses would be kept to match
        // (a migration done a file at a time would keep the next file).
        match project.dialect(key) {
            Dialect::Ljos => {}
            Dialect::Qml if own(&path) && writable(&path) => {
                lowering.put(key, text.clone());
                lowered.insert(key.clone());
            }
            Dialect::Qml => lowering.put_read_only(key, text.clone()),
        }
        sources.insert(key.clone(), text);
        paths.insert(key.clone(), path);
    }
    // A script of the project's where a rows module would go is the
    // project's, and keeps the file it would be written for.
    let scripts: HashMap<String, String> = lowered
        .iter()
        .filter_map(|key| {
            let path = qml_compat::rows_path(key);
            let text = load.files.read(&normalized(&base.join(&path))?)?;
            Some((path, text))
        })
        .collect();
    let around = Around {
        load,
        project: &project,
        base: &base,
        sources: &sources,
        scripts: &scripts,
        owned: &owned,
        style: style.unwrap_or(qml_compat::CONTROLS_STYLE),
    };

    let edits = lowering.settle(&around);
    Some(Pass {
        lowering,
        paths,
        sources,
        lowered,
        edits,
        base,
    })
}

/// The files of a project with the pass's texts in place of the ones it
/// lowered, and the rows modules it wrote beside them.
pub struct Overlay<'f> {
    files: &'f dyn Files,
    texts: BTreeMap<PathBuf, String>,
}

impl<'f> Overlay<'f> {
    pub fn new(files: &'f dyn Files, lowered: Lowered) -> Self {
        Self {
            files,
            texts: lowered.texts,
        }
    }

    /// The pass's text `path` names, which is keyed by its canonical path:
    /// a file asked for by a path relative to where the compiler runs, or
    /// through a link, is found under its directory's canonical path.
    pub(crate) fn held(&self, path: &Path) -> Option<PathBuf> {
        if let Some(plain) = normalized(path)
            && self.texts.contains_key(&plain)
        {
            return Some(plain);
        }
        let directory = match path.parent() {
            Some(parent) if !parent.as_os_str().is_empty() => parent,
            _ => Path::new("."),
        };
        let held = self.files.canonicalize(directory)?.join(path.file_name()?);
        self.texts.contains_key(&held).then_some(held)
    }
}

impl Files for Overlay<'_> {
    fn read(&self, path: &Path) -> Option<String> {
        self.held(path)
            .and_then(|path| self.texts.get(&path).cloned())
            .or_else(|| self.files.read(path))
    }

    fn entries(&self, at: &Path) -> Vec<(String, bool)> {
        let mut entries = self.files.entries(at);
        let Some(at) = self.files.canonicalize(at).or_else(|| normalized(at)) else {
            return entries;
        };
        for path in self.texts.keys() {
            if path.parent() == Some(at.as_path())
                && let Some(name) = path.file_name().and_then(|name| name.to_str())
                && !entries.iter().any(|(there, _)| there == name)
            {
                entries.push((name.to_string(), false));
            }
        }
        entries
    }

    fn is_file(&self, path: &Path) -> bool {
        self.held(path).is_some() || self.files.is_file(path)
    }

    fn canonicalize(&self, path: &Path) -> Option<PathBuf> {
        self.files.canonicalize(path).or_else(|| self.held(path))
    }
}

/// The project as the pass reads it, keyed as [`Load::project`] keys its
/// files: by their paths from the compiled file's directory, `base`.
struct Around<'p> {
    load: &'p Load<'p>,
    project: &'p Project,
    base: &'p Path,
    sources: &'p HashMap<String, String>,
    scripts: &'p HashMap<String, String>,
    /// The project's own files: its `.qml` ones, which the pass may
    /// lower, and its `.ljos` ones, which are Ljós's API already.
    owned: &'p BTreeSet<String>,
    style: &'p str,
}

impl Around<'_> {
    /// The root object of the file `file` (a key): held, else from its
    /// text, else from the files.
    fn root_of(&self, held: &dyn Held, file: &str) -> Option<qml_compat::Root> {
        if let Some(root) = held.root(file) {
            return root;
        }
        if let Some(text) = self.sources.get(file) {
            return qml_compat::root(text);
        }
        let path = normalized(&self.base.join(self.project.file_name(file)))?;
        qml_compat::root(&self.load.read(&path)?)
    }

    /// The root object of the type `name` beside the file `key`.
    fn root_beside(&self, held: &dyn Held, key: &str, name: &str) -> Option<qml_compat::Root> {
        let sibling = match key.rsplit_once('/') {
            Some((dir, _)) => format!("{dir}/{name}"),
            None => name.to_string(),
        };
        self.root_of(held, &sibling)
    }

    /// Whether the project's module `uri` is one of its own, whose files
    /// the pass may read as written in the project.
    fn is_own_module(&self, uri: &str) -> bool {
        let mut files = self.project.front().module_files(uri).peekable();
        files.peek().is_some() && files.all(|file| self.owned.contains(file))
    }
}

impl qml_compat::Project for Around<'_> {
    fn locals<'a>(&'a self, key: &'a str, held: &'a dyn Held) -> Box<dyn qml_compat::Locals + 'a> {
        Box::new(Locals {
            around: self,
            key,
            held,
        })
    }

    fn module_files(&self, _: &str, uri: &str) -> Vec<String> {
        self.project
            .front()
            .module_files(uri)
            .map(str::to_owned)
            .collect()
    }

    fn script(&self, _: &str, path: &str) -> Option<ProjectScript<'_>> {
        self.scripts
            .get_key_value(path)
            .map(|(path, text)| ProjectScript {
                path: path.clone(),
                text,
            })
    }
}

/// What the pass is told of the project around the file `key`.
struct Locals<'a> {
    around: &'a Around<'a>,
    key: &'a str,
    held: &'a dyn Held,
}

impl qml_compat::Locals for Locals<'_> {
    fn root(&self, name: &str) -> Option<qml_compat::Root> {
        let around = self.around;
        around.root_beside(self.held, self.key, name).or_else(|| {
            // A type of a module the file is a type of, wherever the
            // module's files are.
            let front = around.project.front();
            front
                .modules_of(self.key)
                .iter()
                .find_map(|uri| front.module_type(uri, name))
                .and_then(|file| around.root_of(self.held, file))
        })
    }

    fn controls_style(&self) -> Option<&str> {
        Some(self.around.style)
    }

    fn module(&self, uri: &str) -> Option<qml_compat::ProjectModule> {
        let around = self.around;
        if around.is_own_module(uri) {
            Some(qml_compat::ProjectModule::Files)
        } else if around.project.has_module(uri)
            && around.project.front().module_files(uri).next().is_none()
        {
            // A module the project's build makes with no QML: its types are
            // the program's, which a stand-in or a dump gives the web.
            Some(qml_compat::ProjectModule::Native)
        } else {
            None
        }
    }

    fn imported(&self, from: qml_compat::Imported<'_>, name: &str) -> Option<qml_compat::Root> {
        let front = self.around.project.front();
        let file = match from {
            qml_compat::Imported::Module(uri) => front.module_type(uri, name)?.to_owned(),
            qml_compat::Imported::Dir(path) => join(&front.import_dir(self.key, path), name),
        };
        self.around.root_of(self.held, &file)
    }

    fn unlisted(&self, uri: &str, name: &str) -> Option<Option<qml_compat::Root>> {
        let mut dirs = Vec::new();
        let mut found = None;
        for key in self.around.project.front().module_files(uri) {
            let dir = key.rsplit_once('/').map_or("", |(dir, _)| dir);
            if dirs.contains(&dir) {
                continue;
            }
            dirs.push(dir);
            // Which directory's file a file of the module finds is its
            // own's, and the pass is not told which file asks.
            if let Some(root) = self.around.root_beside(self.held, key, name)
                && found.replace(root).is_some()
            {
                return None;
            }
        }
        Some(found)
    }

    fn imports_type(&self, from: qml_compat::Imported<'_>, name: &str) -> Option<bool> {
        let around = self.around;
        let front = around.project.front();
        match from {
            // Only a module of the project's own QML is known whole: one of
            // a build may have types in C++ that no file is.
            qml_compat::Imported::Module(uri) => around
                .is_own_module(uri)
                .then(|| front.module_type(uri, name).is_some()),
            qml_compat::Imported::Dir(path) => {
                let dir = front.import_dir(self.key, path);
                // A directory outside the project may have any type; one a
                // `qmldir` describes names its types there, not by its files.
                let outside = dir.starts_with("..") || dir.starts_with('/');
                let described = normalized(&around.base.join(&dir).join("qmldir"))
                    .is_some_and(|qmldir| around.load.files.is_file(&qmldir));
                (!outside && !described).then(|| {
                    let file = join(&dir, name);
                    front.has(&file) || around.sources.contains_key(&file)
                })
            }
        }
    }
}

/// The key of the file `name` in the directory `dir` (a key).
fn join(dir: &str, name: &str) -> String {
    if dir.is_empty() {
        name.to_string()
    } else {
        format!("{dir}/{name}")
    }
}
