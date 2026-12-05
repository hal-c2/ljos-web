//! `qmlc --migrate`: writes the files `--compat lower` lowers in Ljós's own
//! API, as ljos-ui's `ljos migrate` does (docs/LJOS_WEB.md A38). The two
//! are one pass (`qml_compat`), so a migrated file draws what the lowered
//! run drew.
//!
//! | To | What |
//! |---|---|
//! | stdout | for each file the pass lowers, `lowered <file> (N edits)` (or `would lower`), then `wrote <module>` (or `would write`) for each rows module beside it the lowered file imports, then `renamed <file> to <Name>.ljos, and what names it in <files>; files outside <directory> were not looked in` (or `would rename`, or `kept <file>: it would be renamed to <Name>.ljos, but <Name>.ljos is in the way`), which is said too of each `.qml` file already in Ljós's API; `kept <file>:<line>:<column>: <why>` for each it cannot lower whole; then `N files, M lowered, K kept` |
//! | stderr | `<file>: <error>` for a file that could not be read or written, or a module that would overwrite another file |
//!
//! | Status | Means |
//! |---|---|
//! | 0 | Every file was read (a kept file is not a failure: it runs as written). |
//! | 2 | A file could not be read or written; the others were still handled. |
//!
//! Each file is lowered with the group the lowered run lowers it with: the
//! project `qmlc --compat lower` compiles it with, under the same `--root`,
//! `-I`, `--with` and `--qt`. The pass may write only the files named: one
//! a file not named uses is kept, saying which file to name too, as that
//! file stays Qt's and reads it as Qt's.
//!
//! Its scripts stay JavaScript (`pragma Scripts: JavaScript`): the web has
//! no checker to say they keep the rules of typed scripts, which is what
//! ljos-ui's migrate asks before it takes the pragma out.

use std::{
    collections::BTreeSet,
    io::Write,
    path::{Path, PathBuf},
};

use qml_compat::Outcome;

use crate::{compat, files::Load};

mod rename;

use rename::absolute;

/// What `--migrate` is asked to do.
pub struct Migrate<'a> {
    pub load: &'a Load<'a>,
    /// Where the Qt that is installed keeps its QML modules.
    pub qt: &'a [PathBuf],
    /// What `import QtQuick.Controls` is (Basic when none).
    pub style: Option<&'a str>,
    /// Write each lowered file in place. Without it nothing is changed and
    /// it says what it would do.
    pub write: bool,
}

/// A file named and what the pass made of it.
struct Decided {
    file: PathBuf,
    /// The project root its renames look below.
    root: PathBuf,
    written: String,
    outcome: Outcome,
}

impl Migrate<'_> {
    /// Migrates the files `paths` names (directories for every `.qml` file
    /// below them), saying what it does on `out` and what fails on `err`.
    /// The exit status.
    pub fn run(&self, paths: &[PathBuf], out: &mut dyn Write, err: &mut dyn Write) -> u8 {
        let mut failed = false;
        // Each file with the root of its project: the directory named, or
        // the directory of a file named, or the directory its module is
        // imported from.
        let mut files: Vec<(PathBuf, PathBuf)> = Vec::new();
        for path in paths {
            if path.is_dir() {
                let root = root_of(&absolute(path));
                let mut below = Vec::new();
                if let Err((_, e)) = rename::files_below(path, is_qt_file, &mut below) {
                    let _ = writeln!(err, "{}: {e}", path.display());
                    failed = true;
                }
                files.extend(below.into_iter().map(|file| (file, root.clone())));
            } else if is_ljos_file(path) {
                // Ljós's API already.
                continue;
            } else {
                let file = absolute(path);
                let dir = file.parent().unwrap_or(&file).to_owned();
                files.push((path.clone(), root_of(&dir)));
            }
        }
        let named: BTreeSet<PathBuf> = (files.iter())
            .filter_map(|(file, _)| self.load.files.canonicalize(file))
            .collect();

        // Every file is lowered before any is written: a file written would
        // be read by the pass of the next, which then lowers another group.
        let mut decided = Vec::new();
        // A file named by its directory and by itself is done, and
        // counted, once; one that cannot be resolved is still counted by
        // its path, as one that fails is.
        let mut seen = BTreeSet::new();
        for (file, root) in &files {
            let canonical = self.load.files.canonicalize(file);
            if !seen.insert(canonical.clone().unwrap_or_else(|| absolute(file))) {
                continue;
            }
            let text = match std::fs::read_to_string(file) {
                Ok(text) => text,
                Err(e) => {
                    let _ = writeln!(err, "{}: {e}", file.display());
                    failed = true;
                    continue;
                }
            };
            let Some(canonical) = canonical else {
                continue;
            };
            // The pass whose entry is the file: the one a lowered run of it
            // compiles it from.
            let writable = |path: &Path| named.contains(path);
            let found =
                compat::pass(self.load, file, self.qt, self.style, &writable).and_then(|pass| {
                    let (key, _) = pass.paths.iter().find(|(_, path)| **path == canonical)?;
                    let outcome = pass.lowering.lowering(key)?.clone();
                    let written = pass
                        .lowering
                        .written(key)
                        .unwrap_or(text.as_str())
                        .to_owned();
                    Some((outcome, written))
                });
            // A file the pass does not write (one of a stand-in's, or outside
            // the project) is not migrated, as ljos-ui's skips it.
            if let Some((outcome, written)) = found {
                decided.push(Decided {
                    file: file.clone(),
                    root: root.clone(),
                    written,
                    outcome,
                });
            }
        }
        decided.sort_by_key(|done| absolute(&done.file));

        // What is said of each file, in its order, once every file is
        // written and renamed: a rename rewrites what names the file, which
        // a file written after it would put back.
        let mut said: Vec<Vec<String>> = Vec::new();
        let mut renamed = Vec::new();
        let (mut lowered, mut kept) = (0, 0);
        for (at, done) in decided.iter().enumerate() {
            let mut lines = Vec::new();
            let file = &done.file;
            match &done.outcome {
                Outcome::Unchanged => {
                    if rename::ljos_syntax(&done.written) {
                        renamed.push(at);
                    }
                }
                Outcome::Kept(why) => {
                    kept += 1;
                    let (line, column) = line_column(&done.written, why.at);
                    lines.push(format!("kept {}:{line}:{column}: {why}", file.display()));
                }
                Outcome::Lowered(lowering) => {
                    let dir = file.parent().unwrap_or(Path::new("."));
                    let modules: Vec<(PathBuf, &String)> = (lowering.modules.iter())
                        .map(|(name, text)| (dir.join(name), text))
                        .collect();
                    // Only a module that is not there is free to write: one
                    // that cannot be read is someone's too.
                    if let Some((path, _)) =
                        modules
                            .iter()
                            .find(|(path, text)| match std::fs::read(path) {
                                Ok(there) => there != text.as_bytes(),
                                Err(e) => e.kind() != std::io::ErrorKind::NotFound,
                            })
                    {
                        let _ = writeln!(
                            err,
                            "{}: is there already, and is not the module {} would import; neither is written",
                            path.display(),
                            file.display()
                        );
                        failed = true;
                        said.push(lines);
                        continue;
                    }
                    // One there already is the module to the byte: it stays.
                    let modules: Vec<(PathBuf, &String)> = modules
                        .into_iter()
                        .filter(|(path, _)| !path.exists())
                        .collect();
                    let edits = lowering.changes.len();
                    let migrated = qml_compat::migrated(&done.written, &lowering.text, false);
                    if self.write {
                        // The modules first: one that fails to be written
                        // leaves the file as it was, never a file that
                        // imports a module that is not there.
                        let mut wrote = Vec::new();
                        for (path, text) in &modules {
                            if let Err(e) = std::fs::write(path, text) {
                                let _ = writeln!(err, "{}: {e}", path.display());
                                failed = true;
                                break;
                            }
                            wrote.push(path);
                        }
                        if wrote.len() < modules.len() {
                            said.push(lines);
                            continue;
                        }
                        if let Err(e) = std::fs::write(file, &migrated) {
                            let _ = writeln!(err, "{}: {e}", file.display());
                            failed = true;
                            said.push(lines);
                            continue;
                        }
                        lowered += 1;
                        lines.push(format!("lowered {} ({edits} edits)", file.display()));
                        lines.extend(wrote.iter().map(|path| format!("wrote {}", path.display())));
                    } else {
                        lowered += 1;
                        lines.push(format!("would lower {} ({edits} edits)", file.display()));
                        lines.extend(
                            (modules.iter())
                                .map(|(path, _)| format!("would write {}", path.display())),
                        );
                    }
                    renamed.push(at);
                }
            }
            said.push(lines);
        }
        let here = std::env::current_dir().ok().map(|dir| absolute(&dir));
        for at in renamed {
            let done = &decided[at];
            match rename::rename_ljos(&done.root, here.as_deref(), &done.file, self.write, err) {
                Ok(line) => said[at].extend(line),
                Err(()) => failed = true,
            }
        }
        for line in said.into_iter().flatten() {
            let _ = writeln!(out, "{line}");
        }
        let _ = writeln!(out, "{} files, {lowered} lowered, {kept} kept", seen.len());
        if failed { 2 } else { 0 }
    }
}

/// The project `dir`'s files are of: the directory a module in `dir` is
/// imported from, when its `qmldir` names one whose parts are the
/// directories it is in (`lib/Ui/Gauges` holding `module Ui.Gauges` is
/// imported from `lib`, with the files that import it), and `dir` itself
/// otherwise.
fn root_of(dir: &Path) -> PathBuf {
    let import_root = || {
        let text = std::fs::read_to_string(dir.join("qmldir")).ok()?;
        let uri = crate::discover::qmldir(&text)?.uri;
        let mut root = dir;
        for part in uri.rsplit('.') {
            if root.file_name()? != part {
                return None;
            }
            root = root.parent()?;
        }
        Some(root)
    };
    import_root().unwrap_or(dir).to_owned()
}

/// The 1-based line and column (in characters) of byte `at` of `text`.
fn line_column(text: &str, at: usize) -> (usize, usize) {
    let before = &text[..at.min(text.len())];
    let line = before.matches('\n').count() + 1;
    let start = before.rfind('\n').map_or(0, |i| i + 1);
    (line, before[start..].chars().count() + 1)
}

/// A file of Qt's QML: a `.qml` one.
fn is_qt_file(path: &Path) -> bool {
    path.extension().is_some_and(|e| e == "qml")
}

/// A file of Ljós's API, which is migrated already.
fn is_ljos_file(path: &Path) -> bool {
    path.extension().is_some_and(|e| e == "ljos")
}
