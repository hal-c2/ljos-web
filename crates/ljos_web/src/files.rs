//! Where a file is compiled from: the files of its project, and what they
//! say its modules are.
//!
//! `qmlc` reads them from the disk, and a page that compiles is given them
//! as texts. Both go through [`Files`], so the rules of what a module is
//! (the `qmldir` at its place under the first import path that has one, a
//! `# block` line, a build's `CMakeLists.txt`) are one piece of code, not a
//! copy for each.

use std::{
    collections::{BTreeMap, HashMap, HashSet},
    path::{Component, Path, PathBuf},
};

use ljos_front::{QtTypeOracle, TypeOracle, discover};
use ljos_ir::files::{Dialect, is_component_file, split};

use crate::{
    Error, Options, Output, Project,
    compat::{self, Compat, Overlay},
    compile, compile_script,
    schemas::{self, Schemas},
    shell::block_files,
};

/// What a compile may read. Paths are absolute; one that is not there reads
/// as nothing.
pub trait Files {
    fn read(&self, path: &Path) -> Option<String>;
    /// The names in a directory, each with whether it is a directory.
    fn entries(&self, directory: &Path) -> Vec<(String, bool)>;
    fn is_file(&self, path: &Path) -> bool;
    /// The path with `.` and `..` taken out and links followed, when it is
    /// there.
    fn canonicalize(&self, path: &Path) -> Option<PathBuf>;
}

/// Files given as texts, by their paths from the project's directory, which
/// is `/`: what a page that compiles has.
#[derive(Debug, Clone, Default)]
pub struct Memory {
    files: BTreeMap<PathBuf, String>,
    directories: HashSet<PathBuf>,
}

impl Memory {
    pub fn new<P: AsRef<str>, T: Into<String>>(files: impl IntoIterator<Item = (P, T)>) -> Self {
        let mut memory = Self::default();
        memory.directories.insert(PathBuf::from("/"));
        for (path, text) in files {
            let Some(path) = normalized(&Path::new("/").join(path.as_ref())) else {
                continue;
            };
            memory
                .directories
                .extend(path.ancestors().skip(1).map(Path::to_path_buf));
            memory.files.insert(path, text.into());
        }
        memory
    }
}

impl Files for Memory {
    fn read(&self, path: &Path) -> Option<String> {
        self.files.get(&normalized(path)?).cloned()
    }

    fn entries(&self, directory: &Path) -> Vec<(String, bool)> {
        let Some(directory) = normalized(directory) else {
            return Vec::new();
        };
        let mut found: BTreeMap<String, bool> = BTreeMap::new();
        for path in self.files.keys() {
            let Ok(rest) = path.strip_prefix(&directory) else {
                continue;
            };
            let mut parts = rest.components();
            let Some(Component::Normal(first)) = parts.next() else {
                continue;
            };
            *found
                .entry(first.to_string_lossy().into_owned())
                .or_default() |= parts.next().is_some();
        }
        found.into_iter().collect()
    }

    fn is_file(&self, path: &Path) -> bool {
        normalized(path).is_some_and(|path| self.files.contains_key(&path))
    }

    fn canonicalize(&self, path: &Path) -> Option<PathBuf> {
        let path = normalized(path)?;
        (self.files.contains_key(&path) || self.directories.contains(&path)).then_some(path)
    }
}

/// An absolute path with `.` and `..` taken out; none for one that leaves
/// the root.
pub(crate) fn normalized(path: &Path) -> Option<PathBuf> {
    // Not `is_absolute`: on a target with no OS (wasm32-unknown-unknown) no
    // path is, as there `/` alone is no prefix.
    if !path.has_root() {
        return None;
    }
    let mut parts: Vec<&std::ffi::OsStr> = Vec::new();
    for part in path.components() {
        match part {
            Component::Normal(name) => parts.push(name),
            Component::ParentDir => {
                parts.pop()?;
            }
            Component::CurDir | Component::RootDir | Component::Prefix(_) => {}
        }
    }
    let mut normal = PathBuf::from("/");
    normal.extend(parts);
    Some(normal)
}

/// Where `path` is as [`Files::canonicalize`] says it, or where it would be
/// were it made: below the nearest directory that is there.
#[cfg(feature = "schemas")]
fn placed(files: &dyn Files, path: &Path) -> Option<PathBuf> {
    files.canonicalize(path).or_else(|| match path.file_name() {
        Some(name) => Some(placed(files, directory(path))?.join(name)),
        None => normalized(path),
    })
}

/// How the files of a project are looked through: what `qmlc`'s options say.
pub struct Load<'f> {
    pub files: &'f dyn Files,
    /// The project's directory (`--root`): otherwise the nearest directory
    /// above the file whose `CMakeLists.txt` starts a project.
    pub root: Option<PathBuf>,
    /// Looked in for a module before the root, in order (`-I`).
    pub imports: Vec<PathBuf>,
    /// Modules that stand in for types a program has in C++ (`--with`).
    pub with: Vec<PathBuf>,
    /// File selectors, the first to have a file deciding (`--select`).
    pub selectors: Vec<String>,
    /// The stand-ins made of the project's type dumps (`--types`), as
    /// [`Layered`](crate::dump::Layered) shows them: a type of one is the
    /// dump's only where nothing else of the project has it, so a mock of
    /// the module, or its QML, is what is run.
    pub dumped: Option<PathBuf>,
    /// Whether a `.qml` file is compiled as it is written or lowered to
    /// Ljós's API first (`--compat`).
    pub compat: Compat,
    /// What `import QtQuick.Controls` is to the pass that lowers it
    /// (`--style`): Basic when none is named.
    pub style: Option<String>,
}

/// Where a compile of a file looks for its modules: one answer, whichever
/// asks, the compile or what lists a file's blocks.
struct Places {
    /// The file's directory, which a file of the project is named from.
    base: PathBuf,
    /// The project's directory: `--root`, or the one a build starts.
    root: Option<PathBuf>,
    /// The import paths in order, then the project's directory.
    paths: Vec<PathBuf>,
    with: Vec<PathBuf>,
    qt: Vec<PathBuf>,
    /// The `qmldir` under Qt's directories of each module the file imports
    /// that Qt's table does not describe: QML of its own, which is not
    /// looked through with the rest of Qt.
    unlisted: Vec<PathBuf>,
}

/// A module a compile takes, and what says so.
pub(crate) struct Found {
    pub(crate) module: discover::Module,
    pub(crate) directory: PathBuf,
    standing: bool,
    /// Its `qmldir`, which a `# block` line is in; none when it is a build's
    /// file that says what the module is.
    pub(crate) qmldir: Option<PathBuf>,
}

/// What compiling one file gave, and what was found wrong on the way that
/// did not stop it.
pub struct Compiled {
    pub result: Result<Output, Vec<Error>>,
    /// The file as it is written, also under `--compat lower`: the places in
    /// `result` are places in it.
    pub source: String,
    pub warnings: Vec<String>,
    /// Under `--compat lower`, each file of the project the pass kept as it
    /// is written, by its canonical path, with why (`compat::Lowered::kept`).
    pub kept: Vec<(PathBuf, String)>,
    /// The schemas its tools have by their types, with the files that decide
    /// them: the output is another when one of them changes, and need not
    /// import it.
    pub schemas: Schemas,
}

impl<'f> Load<'f> {
    pub fn new(files: &'f dyn Files) -> Self {
        Self {
            files,
            root: None,
            imports: Vec::new(),
            with: Vec::new(),
            selectors: Vec::new(),
            dumped: None,
            compat: Compat::Keep,
            style: None,
        }
    }

    /// What `file` says: what the one a selector puts in its place says,
    /// when there is one.
    pub fn read(&self, file: &Path) -> Option<String> {
        self.files
            .read(&self.chosen(file))
            .or_else(|| self.shader_type(file))
    }

    /// The text of the type a shader is, when `file` is the one made of it
    /// (`ripple.wgsl/Shader.ljos`), which is on no disk: read from the
    /// shader, or from the `.ljsh` made of it beside it.
    pub fn shader_type(&self, file: &Path) -> Option<String> {
        let shader = crate::shader::type_of(file.to_str()?)?;
        let source = self.files.read(Path::new(shader));
        let artifact = self.files.read(Path::new(&crate::shader::prebuilt(shader)));
        if source.is_none() && artifact.is_none() {
            return None;
        }
        let name = Path::new(shader).file_name()?.to_str()?;
        Some(crate::shader::type_text(
            name,
            source.as_deref(),
            artifact.as_deref(),
        ))
    }

    /// Whether `file` is there to compile: on the disk, or the type of a
    /// shader that is.
    pub fn has(&self, file: &Path) -> bool {
        self.files.is_file(&self.chosen(file)) || self.shader_type(file).is_some()
    }

    /// The file read for `file`: the one a selector puts in its place, when
    /// there is one.
    pub(crate) fn chosen(&self, file: &Path) -> PathBuf {
        self.variants(file)
            .find(|variant| self.files.is_file(variant))
            .unwrap_or_else(|| file.to_path_buf())
    }

    /// Where each selector would have a file in the place of `file`, in the
    /// order they decide.
    fn variants(&self, file: &Path) -> impl Iterator<Item = PathBuf> {
        let at = file.parent().zip(file.file_name());
        self.selectors.iter().filter_map(move |selector| {
            let (directory, name) = at?;
            Some(directory.join(format!("+{selector}")).join(name))
        })
    }

    /// The paths that decide what [`read`](Self::read) gives of `file`: the
    /// one it is read from, and before it each that was looked for and is
    /// not there, which made would be read instead. Of a file that is not
    /// there, all of them.
    #[cfg(feature = "schemas")]
    pub(crate) fn looked_at(&self, file: &Path) -> Vec<PathBuf> {
        let mut paths = Vec::new();
        for path in self.variants(file).chain([file.to_path_buf()]) {
            paths.extend(placed(self.files, &path));
            if self.files.is_file(&path) {
                break;
            }
        }
        paths
    }

    /// Compiles `path` as `qmlc` does: a `.js` file as the script a QML file
    /// imports, a `.ts` or `.lts` file as the module it is, a QML file with its project unless `alone`. `lowered` gives
    /// the tree handed to Solid instead of Solid's output.
    pub fn compile(
        &self,
        path: &Path,
        options: &mut Options,
        alone: bool,
        lowered: bool,
    ) -> Option<Compiled> {
        if self.compat == Compat::Lower && !alone {
            return self.compile_lowered(path, options, lowered);
        }
        let source = self.read(path)?;
        let mut warnings = Vec::new();
        let stem = path
            .file_stem()
            .and_then(|stem| stem.to_str())
            .unwrap_or("Component");
        let file_name = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or_default();
        let is_module = crate::is_module(file_name);
        let is_script = is_module || path.extension().is_some_and(|extension| extension == "js");
        options.name = stem.to_string();
        options.shader_type = path.to_str().and_then(crate::shader::type_of).is_some();
        options.dialect = Dialect::of(file_name).unwrap_or_default();
        options.project =
            (!alone && !is_script).then(|| self.project(path, &options.qt_imports, &mut warnings));
        let directory = directory(path);
        options.files = (!alone).then(|| {
            let mut files = Vec::new();
            self.walk(directory, directory, &is_component_file, &mut files);
            // A literal may name a file of the project above the directory
            // (`"../Shells/Focus/Shell.qml"`), as Qt resolves it against
            // the file that names it: only the directories the literals
            // climb to are listed, not the rest of the project.
            for climbed in self.climbed(path, &source) {
                self.walk(&climbed, directory, &is_component_file, &mut files);
            }
            files.sort();
            files.dedup();
            files
        });
        options.pictures = (!alone).then(|| {
            let mut pictures = Vec::new();
            self.walk(
                directory,
                directory,
                &|name| !is_component_file(name),
                &mut pictures,
            );
            pictures
        });
        options.schemas = match (&options.project, self.files.canonicalize(directory)) {
            (Some(project), Some(base)) if schemas::has_call(&source) => {
                let root = self.root.clone().unwrap_or_else(|| self.project_root(path));
                schemas::written(self, project, stem, [&base, &root])
            }
            _ => Schemas::default(),
        };
        let result = if is_module {
            let renamed = path.with_file_name(crate::quick::module::lts_name(file_name));
            let taken = !crate::quick::module::is_lts(file_name) && self.files.is_file(&renamed);
            crate::compile_module(&source, file_name, taken, options)
        } else if is_script {
            compile_script(&source, options)
        } else if lowered {
            crate::lowered(&source, options)
        } else {
            compile(&source, options)
        };
        if let (false, Some(project)) = (is_script, &options.project) {
            warnings.extend(crate::quick::unsure_namespaces(project, options));
        }
        Some(Compiled {
            result,
            source,
            warnings,
            kept: Vec::new(),
            schemas: std::mem::take(&mut options.schemas),
        })
    }

    /// [`compile`](Self::compile) over the project lowered to Ljós's API
    /// (`--compat lower`). A `.qml` file is lowered with its project; a rows
    /// module the pass writes beside one (`Main.rows.ts`) is not on any
    /// disk, and is the one lowering `Main.qml` writes. A `.ljos` file is
    /// Ljós's already and compiles as it is, but the `.qml` files of its
    /// project it names are lowered around it. A script is the project's
    /// and compiles as it is.
    fn compile_lowered(
        &self,
        path: &Path,
        options: &mut Options,
        lowered: bool,
    ) -> Option<Compiled> {
        let name = path.file_name()?.to_str()?;
        let entry = match name.strip_suffix(".rows.ts") {
            Some(stem) if !self.files.is_file(path) => path.with_file_name(format!("{stem}.qml")),
            _ if is_component_file(name) => path.to_path_buf(),
            _ => return self.as_written().compile(path, options, false, lowered),
        };
        let mut done = compat::lower(self, &entry, &options.qt_imports, self.style.as_deref());
        let kept = std::mem::take(&mut done.kept);
        let mut written = std::mem::take(&mut done.written);
        let overlay = Overlay::new(self.files, done);
        let mut compiled = Load {
            files: &overlay,
            ..self.as_written()
        }
        .compile(path, options, false, lowered)?;
        if let Some(written) = overlay
            .held(&self.chosen(path))
            .and_then(|path| written.remove(&path))
        {
            let placed = |errors: Vec<Error>| -> Vec<Error> {
                errors
                    .into_iter()
                    .map(|error| written.place(error))
                    .collect()
            };
            compiled.result = match compiled.result {
                Ok(output) => Ok(Output {
                    warnings: placed(output.warnings),
                    ..output
                }),
                Err(errors) => Err(placed(errors)),
            };
            compiled.source = written.source;
        }
        compiled.kept = kept;
        Some(compiled)
    }

    /// This load, with each file compiled as it is written.
    fn as_written(&self) -> Load<'f> {
        Load {
            files: self.files,
            root: self.root.clone(),
            imports: self.imports.clone(),
            with: self.with.clone(),
            selectors: self.selectors.clone(),
            dumped: self.dumped.clone(),
            compat: Compat::Keep,
            style: self.style.clone(),
        }
    }

    /// The directory the project `path` is in starts at.
    pub(crate) fn project_root(&self, path: &Path) -> PathBuf {
        let directory = path.parent().unwrap_or(Path::new("/"));
        directory
            .ancestors()
            .find(|ancestor| {
                self.files
                    .read(&ancestor.join("CMakeLists.txt"))
                    .is_some_and(|text| {
                        text.lines()
                            .any(|line| line.trim_start().starts_with("project("))
                    })
            })
            .unwrap_or(directory)
            .to_path_buf()
    }

    /// The project the one at `root` is built as a part of, if any: the
    /// nearest directory above whose build takes it in
    /// (`add_subdirectory(QtExampleStyle)`).
    fn including<'p>(&self, root: &'p Path) -> Option<&'p Path> {
        root.ancestors().skip(1).find(|above| {
            let Ok(part) = root.strip_prefix(above) else {
                return false;
            };
            let part = part.to_string_lossy();
            self.files
                .read(&above.join("CMakeLists.txt"))
                .is_some_and(|text| {
                    text.lines()
                        .filter_map(|line| line.trim_start().strip_prefix("add_subdirectory("))
                        .any(|rest| {
                            let named = rest
                                .split([')', ' '])
                                .next()
                                .unwrap_or(rest)
                                .trim_matches('"');
                            named.trim_end_matches('/') == part
                        })
                })
        })
    }

    /// The whole program the project at `root` is of: what is built with it
    /// is in the same program, and the files that one keeps are there for
    /// all of it.
    fn program_root<'p>(&self, root: &'p Path) -> &'p Path {
        let mut whole = root;
        while let Some(above) = self.including(whole) {
            whole = above;
        }
        whole
    }

    /// The files under `root` that say what a module is.
    fn descriptions(&self, root: &Path, found: &mut Vec<PathBuf>) {
        for (name, is_directory) in self.files.entries(root) {
            let path = root.join(&name);
            if is_directory {
                if is_source(&name) {
                    self.descriptions(&path, found);
                }
            } else if name == "qmldir" || name == "CMakeLists.txt" {
                found.push(path);
            }
        }
    }

    /// The files in `directory` and under it that `wanted` takes the name
    /// of, by their path from `base`.
    fn walk(
        &self,
        directory: &Path,
        base: &Path,
        wanted: &dyn Fn(&str) -> bool,
        found: &mut Vec<String>,
    ) {
        let (Some(directory), Some(base)) = (
            self.files.canonicalize(directory),
            self.files.canonicalize(base),
        ) else {
            return;
        };
        self.walk_in(&directory, &base, wanted, found);
    }

    fn walk_in(
        &self,
        directory: &Path,
        base: &Path,
        wanted: &dyn Fn(&str) -> bool,
        found: &mut Vec<String>,
    ) {
        for (name, is_directory) in self.files.entries(directory) {
            let path = directory.join(&name);
            if is_directory {
                if is_source(&name) {
                    self.walk_in(&path, base, wanted, found);
                }
            } else if wanted(&name) {
                found.push(relative(base, &path));
            }
        }
    }

    /// The directories above `path`'s a literal of `source` climbs to
    /// (`"../Shells/" + name` names `../Shells`), those inside the project
    /// or an import path, and none inside another: what a url above the
    /// directory can name.
    fn climbed(&self, path: &Path, source: &str) -> Vec<PathBuf> {
        let Some(base) = self.files.canonicalize(directory(path)) else {
            return Vec::new();
        };
        let root = self.root.clone().unwrap_or_else(|| self.project_root(path));
        let fences: Vec<PathBuf> = self
            .imports
            .iter()
            .chain([&root])
            .filter_map(|place| self.files.canonicalize(place))
            .collect();
        let mut climbed: Vec<PathBuf> = climbing_literals(source)
            .filter_map(|literal| {
                let named = &literal[..=literal.rfind('/')?];
                self.files.canonicalize(&normalized(&base.join(named))?)
            })
            .filter(|named| fences.iter().any(|fence| named.starts_with(fence)))
            .collect();
        climbed.sort();
        // A directory under one already listed is listed with it.
        climbed.dedup_by(|inner, outer| inner.starts_with(outer));
        climbed
    }

    /// Where `path` looks for its modules; none when it is not there.
    fn places(&self, path: &Path, qt: &[PathBuf]) -> Option<Places> {
        let base = self.files.canonicalize(directory(path))?;
        let path = self.files.canonicalize(path)?;
        let root = self
            .root
            .clone()
            .unwrap_or_else(|| self.project_root(&path));
        let root = self.files.canonicalize(&root);
        let canonical = |paths: &[PathBuf]| -> Vec<PathBuf> {
            paths
                .iter()
                .filter_map(|path| self.files.canonicalize(path))
                .collect()
        };
        // The import paths given come before the project's root.
        let paths = canonical(&self.imports)
            .into_iter()
            .chain(root.clone())
            .collect();
        let qt = canonical(qt);
        let imported = self
            .read(&path)
            .and_then(|source| crate::imports(&source).ok())
            .map(|imports| imports.modules)
            .unwrap_or_default();
        let unlisted = self.unlisted(&qt, imported.iter());
        Some(Places {
            base,
            root,
            paths,
            with: canonical(&self.with),
            qt,
            unlisted,
        })
    }

    /// The `qmldir` under Qt's directories `qt` of each of the modules
    /// `uris` that Qt's table does not describe.
    fn unlisted<'u>(&self, qt: &[PathBuf], uris: impl Iterator<Item = &'u String>) -> Vec<PathBuf> {
        uris.filter(|uri| !QtTypeOracle.has_module(uri))
            .filter_map(|uri| {
                let place = uri.replace('.', "/");
                // The first of Qt's directories to have it, as Qt looks.
                qt.iter()
                    .map(|root| root.join(&place).join("qmldir"))
                    .find(|qmldir| self.files.is_file(qmldir))
            })
            .collect()
    }

    /// The project's directory `path` is compiled in, and the modules its
    /// compile takes; none when it is not there.
    pub(crate) fn found_modules(
        &self,
        path: &Path,
        qt: &[PathBuf],
        warnings: &mut Vec<String>,
    ) -> Option<(PathBuf, Vec<Found>)> {
        let places = self.places(path, qt)?;
        let found = self.found(
            &places.paths,
            &places.with,
            &places.qt,
            &places.unlisted,
            true,
            warnings,
        );
        Some((places.root.unwrap_or(places.base), found))
    }

    /// The modules a compile takes. The modules are
    /// what the `qmldir` and `CMakeLists.txt` files under the import `paths`
    /// and the stand-ins' directories `with` say; a stand-in's types stand
    /// in for ones the program has in C++. A `qmldir` is its module's only
    /// at the module's place under one of those directories or the installed
    /// Qt's `qt` (`App/Media/qmldir` for `App.Media`), and of two under
    /// import paths the one under the earlier is, as Qt looks in its import
    /// path: the import paths in order, then Qt's. A stand-in's adds to the
    /// module what it has in C++, wherever the rest of it is. A build's file
    /// says what its modules are wherever it is, when `dump` asks for it.
    fn found(
        &self,
        paths: &[PathBuf],
        with: &[PathBuf],
        qt: &[PathBuf],
        unlisted: &[PathBuf],
        dump: bool,
        warnings: &mut Vec<String>,
    ) -> Vec<Found> {
        let dumped = self
            .dumped
            .as_ref()
            .filter(|_| dump)
            .and_then(|dumped| self.files.canonicalize(dumped));
        let lots: Vec<(&Path, bool)> = paths
            .iter()
            .map(|path| (path.as_path(), false))
            .chain(with.iter().map(|path| (path.as_path(), true)))
            .chain(dumped.iter().map(|path| (path.as_path(), true)))
            .collect();
        // Qt's are places but not looked through: a file of one of its
        // modules is compiled with the module it is in, not with all of Qt.
        let places: Vec<(&Path, bool)> = lots
            .iter()
            .copied()
            .chain(qt.iter().map(|path| (path.as_path(), false)))
            .collect();
        // Each module described, with the directory its files are named
        // from, whether it stands in, and the rank of the place its `qmldir`
        // is at.
        let mut described = Vec::new();
        let mut misplaced = Vec::new();
        let mut read_qmldirs = HashSet::new();
        let mut groups: Vec<(&Path, bool, Vec<PathBuf>)> = lots
            .iter()
            .map(|&(lot, standing)| {
                let mut found = Vec::new();
                self.descriptions(lot, &mut found);
                found.sort();
                (lot, standing, found)
            })
            .collect();
        // Qt's own QML modules the table has no word of are what their
        // `qmldir` says, as any on Qt's import path.
        if let Some(first) = qt.first() {
            groups.push((first.as_path(), false, unlisted.to_vec()));
        }
        for (lot, standing, found) in groups {
            for description in found {
                let directory = description.parent().unwrap_or(lot).to_path_buf();
                if description.ends_with("CMakeLists.txt") {
                    let Some(text) = self.files.read(&description) else {
                        continue;
                    };
                    described.extend(
                        discover::cmake(&text)
                            .into_iter()
                            .map(|module| (module, directory.clone(), standing, None, None)),
                    );
                    continue;
                }
                // A directory under two import paths has one place.
                if !read_qmldirs.insert(description.clone()) {
                    continue;
                }
                let Some(text) = self.files.read(&description) else {
                    continue;
                };
                let Some(module) = qmldir(&text) else {
                    continue;
                };
                let place = module.uri.replace('.', "/");
                match places
                    .iter()
                    .position(|(place_root, _)| place_root.join(&place) == directory)
                {
                    Some(rank) => {
                        let standing = places[rank].1;
                        described.push((
                            module,
                            directory,
                            standing,
                            (!standing).then_some(rank),
                            Some(description),
                        ));
                    }
                    None => misplaced.push((description, module.uri)),
                }
            }
        }
        let mut first = HashMap::new();
        for (module, _, _, rank, _) in &described {
            if let Some(rank) = rank {
                let best = first.entry(module.uri.clone()).or_insert(*rank);
                *best = (*best).min(*rank);
            }
        }
        // One out of its place whose module is found elsewhere is another
        // import path's (`mocks/App/Media` when `mocks` is not one): only one
        // whose module is nowhere is worth a word.
        for (description, uri) in misplaced {
            if !described.iter().any(|(module, ..)| module.uri == uri) {
                let place = uri.replace('.', "/");
                warnings.push(format!(
                    "{} says it is module `{uri}`, but is not `{place}/qmldir` under an import path, so it is not that module",
                    description.display()
                ));
            }
        }
        described
            .into_iter()
            .filter(|(module, _, _, rank, _)| {
                rank.is_none_or(|rank| first.get(&module.uri) == Some(&rank))
            })
            .map(|(module, directory, standing, _, qmldir)| Found {
                module,
                directory,
                standing,
                qmldir,
            })
            .collect()
    }

    /// Adds the modules `found`, their files by the path from `base`: the
    /// directory of the file being compiled. Each key it chooses a file for
    /// goes in `chosen`, whether or not that file is read.
    fn modules(
        &self,
        project: &mut Project,
        found: Vec<Found>,
        base: &Path,
        chosen: &mut HashSet<String>,
        warnings: &mut Vec<String>,
    ) {
        let dumped = self
            .dumped
            .as_ref()
            .and_then(|dumped| self.files.canonicalize(dumped));
        for Found {
            module,
            directory,
            standing,
            qmldir,
        } in found
        {
            let of_dump = dumped
                .as_ref()
                .is_some_and(|dumped| directory.starts_with(dumped));
            let blocks = qmldir
                .and_then(|qmldir| self.files.read(&qmldir))
                .map(|text| block_files(&text))
                .unwrap_or_default();
            project.add_module(&module.uri);
            for ty in module.types {
                if of_dump && project.module_type(&module.uri, &ty.name).is_some() {
                    continue;
                }
                let Some(file) = self.files.canonicalize(&directory.join(&ty.path)) else {
                    continue;
                };
                let Some(key) = split(&relative(base, &file)).map(|(key, _)| key.to_string())
                else {
                    continue;
                };
                if !project.has(&key) {
                    // Chosen already, and not read or not parsed.
                    if !chosen.insert(key.clone()) {
                        continue;
                    }
                    // Of two files of one name the `.ljos` one is read,
                    // whichever the entry names, as the walks read them
                    // (ljos-ui docs/DIALECT.md §4.23); the type keeps the
                    // name the entry declares.
                    let ljos = file.with_extension("ljos");
                    let qml = file.with_extension("qml");
                    let clash = self.files.is_file(&ljos) && self.files.is_file(&qml);
                    let file = if self.files.is_file(&ljos) {
                        ljos
                    } else {
                        file
                    };
                    let read = self.read(&file);
                    if clash {
                        let name = file.file_name().unwrap_or_default().to_string_lossy();
                        warnings.push(left_out(&qml, &name, read.is_some()));
                    }
                    let Some(source) = read else {
                        continue;
                    };
                    if project.add_file(&relative(base, &file), &source).is_err() {
                        continue;
                    }
                }
                project.add_type(&module.uri, &ty.name, &key);
                if blocks.contains(&ty.path) {
                    project.add_block(&key);
                }
                if standing {
                    project.stand_in(&key);
                }
            }
        }
    }

    /// Adds the files the builds under `root` keep in the program, each by
    /// the path from `base`: the ones that go with a module and the ones
    /// kept by themselves.
    fn kept(&self, project: &mut Project, root: &Path, base: &Path) {
        let mut found = Vec::new();
        self.descriptions(root, &mut found);
        for description in found
            .iter()
            .filter(|description| description.ends_with("CMakeLists.txt"))
        {
            let Some(text) = self.files.read(description) else {
                continue;
            };
            let directory = description.parent().unwrap_or(root);
            let modules = discover::cmake(&text);
            let with = modules.iter().flat_map(|module| {
                module
                    .resources
                    .iter()
                    .map(|resource| (module.address(resource), resource.clone()))
            });
            let alone = discover::kept(&text)
                .into_iter()
                .map(|resource| (resource.address, resource.path));
            for (address, path) in with.chain(alone) {
                let Some(file) = self.files.canonicalize(&directory.join(&path)) else {
                    continue;
                };
                project.add_resource(&address, &relative(base, &file));
            }
        }
    }

    /// The QML files `path` is compiled with: the ones next to it, which is
    /// where the components it names are and where it is used, and the ones
    /// in the directories any of them imports. One that does not parse is
    /// left out here and reported when it is compiled itself.
    pub fn project(&self, path: &Path, qt: &[PathBuf], warnings: &mut Vec<String>) -> Project {
        let mut project = Project::new();
        let root = directory(path);
        let canonical = (self.files.canonicalize(root), self.files.canonicalize(path));
        let places = self.places(path, qt);
        // The keys a module or a walk chose a file for, whether or not it
        // was read or parsed: a `.ljos` file that is not is still the one of
        // its name, and the `.qml` file it was chosen over stays out in
        // every pass.
        let mut chosen: HashSet<String> = HashSet::new();
        if let Some(places) = &places {
            let found = self.found(
                &places.paths,
                &places.with,
                &places.qt,
                &places.unlisted,
                true,
                warnings,
            );
            self.modules(&mut project, found, &places.base, &mut chosen, warnings);
            if let Some(project_root) = &places.root {
                // A program's files are one lot, whichever part names one.
                self.kept(&mut project, self.program_root(project_root), &places.base);
            }
        }
        // A file's key is its path from the compiled file's directory,
        // without the extension: `Clock`, `content/Clock`.
        let mut loaded = HashSet::new();
        let mut pending = vec![String::new()];
        while let Some(directory) = pending.pop() {
            if !loaded.insert(directory.clone()) {
                continue;
            }
            let Some(here) = self.files.canonicalize(&root.join(&directory)) else {
                continue;
            };
            let mut names: Vec<(&str, Dialect, &String)> = Vec::new();
            let entries = self.files.entries(&here);
            for (name, is_directory) in &entries {
                if let Some((stem, dialect)) = split(name).filter(|_| !is_directory) {
                    names.push((stem, dialect, name));
                }
            }
            // `.ljos` first: of two files of one name it is the one read,
            // as `ljos run` reads them (ljos-ui docs/DIALECT.md §4.23).
            names.sort_by_key(|(_, dialect, _)| *dialect != Dialect::Ljos);
            // The file chosen for each name here, and whether it was read.
            let mut read_here: HashMap<&str, (&String, bool)> = HashMap::new();
            for (stem, _, name) in names {
                if let Some((read, readable)) = read_here.get(stem) {
                    warnings.push(left_out(&here.join(name), read, *readable));
                    continue;
                }
                let file = if directory.is_empty() {
                    name.to_string()
                } else {
                    format!("{directory}/{name}")
                };
                let key = ljos_ir::files::stem(&file);
                // A module's file of the name was chosen first, and stays,
                // and the module said its own clash.
                if project.has(key) || chosen.contains(key) {
                    continue;
                }
                let source = self.read(&here.join(name));
                read_here.insert(stem, (name, source.is_some()));
                chosen.insert(key.to_string());
                let Some(source) = source else {
                    continue;
                };
                let _ = project.add_file(&file, &source);
            }
            pending.extend(project.directories());
        }
        // A file may be made by one anywhere in the program that names it by
        // its path, and finds in that one what it does not have itself: the
        // rest of the program is there for what it names.
        if let (Some(base), Some(path)) = canonical {
            let project_root = self
                .root
                .clone()
                .unwrap_or_else(|| self.project_root(&path));
            let mut found = Vec::new();
            self.walk(&project_root, &base, &is_component_file, &mut found);
            // `.ljos` before the `.qml` file of its name, which is left out.
            fn order(file: &str) -> Option<(&str, bool)> {
                split(file).map(|(key, dialect)| (key, dialect != Dialect::Ljos))
            }
            found.sort_by(|a, b| order(a).cmp(&order(b)));
            // What this walk chose, by key: a clash in a directory only it
            // reaches is said here, as the walk by directory says its own.
            let mut read_here: HashMap<&str, (&str, bool)> = HashMap::new();
            for file in &found {
                let Some((key, _)) = split(file) else {
                    continue;
                };
                if let Some((read, readable)) = read_here.get(key) {
                    let name = Path::new(read).file_name().unwrap_or_default();
                    warnings.push(left_out(
                        &base.join(file),
                        &name.to_string_lossy(),
                        *readable,
                    ));
                    continue;
                }
                // A module's file of the name, or one the walk by directory
                // chose, stays, and that walk said its own clashes.
                if chosen.contains(key) || project.has(key) {
                    continue;
                }
                let source = self.read(&base.join(file));
                read_here.insert(key, (file, source.is_some()));
                let Some(source) = source else {
                    continue;
                };
                let _ = project.add_file(file, &source);
            }
        }
        // A shader a file imports is the type made of it (`ripple.wgsl/
        // Shader`), which no walk finds: it is on no disk.
        for shader in project.imported_shaders() {
            let key = format!("{shader}/{}", crate::shader::TYPE);
            if project.has(&key) {
                continue;
            }
            if let Some(text) = self.shader_type(&root.join(format!("{key}.ljos"))) {
                let _ = project.add_ljos(&key, &text);
            }
        }
        // A part of the project may import a module of Qt's own QML that
        // the compiled file does not: what the compiled file gives that part
        // is typed by that module's types, so it is found as the compiled
        // file's are, until no file it brings imports another.
        if let Some(places) = &places {
            let mut taken: HashSet<PathBuf> = places.unlisted.iter().cloned().collect();
            loop {
                let imported = project.imported_modules();
                let more: Vec<PathBuf> = self
                    .unlisted(
                        &places.qt,
                        imported.iter().filter(|uri| !project.has_module(uri)),
                    )
                    .into_iter()
                    .filter(|qmldir| taken.insert(qmldir.clone()))
                    .collect();
                if more.is_empty() {
                    break;
                }
                // Only those modules: the build's file was read with the rest.
                let found = self.found(&[], &[], &places.qt, &more, false, warnings);
                self.modules(&mut project, found, &places.base, &mut chosen, warnings);
            }
        }
        project
    }
}

/// What is said of `file`, left out for `read`, the file of its name read in
/// its place: or, when `read` could not be read, chosen all the same.
fn left_out(file: &Path, read: &str, readable: bool) -> String {
    if readable {
        format!(
            "{} is left out: `{read}` is read in its place",
            file.display()
        )
    } else {
        format!(
            "{} is left out: `{read}` is the file of its name, and it cannot be read",
            file.display()
        )
    }
}

/// The directory a file named by `path` is in.
pub(crate) fn directory(path: &Path) -> &Path {
    match path.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => parent,
        _ => Path::new("."),
    }
}

/// The start of each quoted text in `source` that climbs out of its
/// directory (`"../Shells/Focus/Shell.qml"`, `` `../Shells/${name}` ``), up to
/// where the quote or a template's first substitution ends it. Read off the
/// text, not the tree: one that is no url only lists a directory more.
fn climbing_literals(source: &str) -> impl Iterator<Item = &str> {
    source.char_indices().filter_map(move |(at, quote)| {
        if !matches!(quote, '"' | '\'' | '`') {
            return None;
        }
        let rest = &source[at + 1..];
        let rest = rest.strip_prefix("./").unwrap_or(rest);
        if !rest.starts_with("../") {
            return None;
        }
        let end = rest.find([quote, '\n']).unwrap_or(rest.len());
        let literal = &rest[..end];
        Some(literal.find("${").map_or(literal, |at| &literal[..at]))
    })
}

/// What a build or a package manager put there is not the project, and
/// neither are the files a selector chooses from: each is another by its
/// name.
fn is_source(name: &str) -> bool {
    !name.starts_with(['.', '+'])
        && !name.starts_with("build")
        && name != "node_modules"
        && name != "target"
}

/// `to` from the directory `from`, both absolute: `../imports/Clock.qml`.
fn relative(from: &Path, to: &Path) -> String {
    let from: Vec<Component> = from.components().collect();
    let to: Vec<Component> = to.components().collect();
    let common = from.iter().zip(&to).take_while(|(a, b)| a == b).count();
    let mut parts: Vec<String> = vec!["..".to_string(); from.len() - common];
    parts.extend(
        to[common..]
            .iter()
            .map(|part| part.as_os_str().to_string_lossy().into_owned()),
    );
    parts.join("/")
}

/// What a `qmldir` says its module is, with the types its Ljós `# block Name
/// 1.0 File.qml ...` comments declare (ADR 0003): a comment to Qt, which
/// fails an import on a line it does not know, and a type of the module to
/// Ljós. The `ljos_front` pinned here reads past them as Qt does; ljos-ui's
/// commit acab2643 ("ljos_front: a # block qmldir comment declares its
/// type") reads them in `discover::qmldir` itself, and with `ljos_front`,
/// `ljos_syntax` and `qt_types` at a rev that has it this goes.
fn qmldir(text: &str) -> Option<discover::Module> {
    let mut module = discover::qmldir(text)?;
    for line in text.lines() {
        let Some(rest) = line.trim_start().strip_prefix('#').map(str::trim_start) else {
            continue;
        };
        let Some(rest) = rest
            .strip_prefix("block")
            .filter(|rest| rest.starts_with(char::is_whitespace))
        else {
            continue;
        };
        let mut words = rest.split_whitespace();
        let (Some(name), Some(_version), Some(path)) = (words.next(), words.next(), words.next())
        else {
            continue;
        };
        let is_type_name = name.starts_with(|first: char| first.is_ascii_uppercase());
        // A plain line may say so too, for Qt, and is the same type.
        if is_type_name
            && is_component_file(path)
            && !module
                .types
                .iter()
                .any(|ty| ty.name == name && ty.path == path)
        {
            module.types.push(discover::Type {
                name: name.to_string(),
                path: path.to_string(),
            });
        }
    }
    Some(module)
}
