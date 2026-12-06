//! `qmlc --migrate`: writes the files `--compat lower` lowers in Ljós's own
//! API, as ljos-ui's `ljos migrate` does (docs/LJOS_WEB.md A38). The two
//! are one pass (`qml_compat`), so a migrated file draws what the lowered
//! run drew.
//!
//! | To | What |
//! |---|---|
//! | stdout | for each file the pass lowers, `lowered <file> (N edits)` (or `would lower`), then `wrote <module>` (or `would write`) for each rows module beside it the lowered file imports, then `renamed <file> to <Name>.ljos, and what names it in <files>; files outside <directory> were not looked in` (or `would rename`, or `kept <file>: it would be renamed to <Name>.ljos, but <Name>.ljos is in the way`), which is said too of each `.qml` file already in Ljós's API; `kept <file>:<line>:<column>: <why>` for each it cannot lower whole; then `N files, M lowered, K kept` |
//! | stderr | `<file>: <error>` for a file that could not be read or written, or a module that would overwrite another file; then `<file>: not written, as <other> is lowered with it and could not be` for each file decided with it, which is left as it was too |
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
//! file stays Qt's and reads it as Qt's. The files named that a pass
//! decides together are written all or none, each beside itself before any
//! is put in its place: one lowered against another lowered is never left
//! leaning on one that stayed Qt's.
//!
//! Its scripts stay JavaScript (`pragma Scripts: JavaScript`): the web has
//! no checker to say they keep the rules of typed scripts, which is what
//! ljos-ui's migrate asks before it takes the pragma out.

use std::{
    collections::{BTreeMap, BTreeSet},
    io::Write,
    path::{Path, PathBuf},
};

use qml_compat::Outcome;

use ljos_front::project::join;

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
    canonical: PathBuf,
    /// The project root its renames look below.
    root: PathBuf,
    /// The file as it was read, which a group that fails part way through
    /// being written puts back.
    original: String,
    written: String,
    outcome: Outcome,
    /// Each two files of its pass one of which uses the other, by their
    /// canonical paths: what one is lowered to leans on what the other is,
    /// so files tied together are written all or none.
    ties: Vec<(PathBuf, PathBuf)>,
}

/// What a lowered file of a group writes: the modules beside it it imports
/// that are not there yet, then itself.
struct Planned<'d> {
    at: usize,
    modules: Vec<(PathBuf, &'d str)>,
    migrated: String,
    edits: usize,
}

impl Migrate<'_> {
    /// Migrates the files `paths` names (directories for every `.qml` file
    /// below them), saying what it does on `out` and what fails on `err`.
    /// The exit status.
    pub fn run(&self, paths: &[PathBuf], out: &mut dyn Write, err: &mut dyn Write) -> u8 {
        let mut failed = false;
        // Each file with the root of its project: `--root`, else the
        // directory named, or the directory of a file named, or the
        // directory its module is imported from.
        let given_root = self.load.root.as_deref().map(absolute);
        let root_for = |dir: &Path| given_root.clone().unwrap_or_else(|| root_of(dir));
        let mut files: Vec<(PathBuf, PathBuf)> = Vec::new();
        for path in paths {
            if path.is_dir() {
                let root = root_for(&absolute(path));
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
                files.push((path.clone(), root_for(&dir)));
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
                    Some((outcome, written, ties(&pass)))
                });
            // A file the pass does not write (one of a stand-in's, or outside
            // the project) is not migrated, as ljos-ui's skips it.
            if let Some((outcome, written, ties)) = found {
                decided.push(Decided {
                    file: file.clone(),
                    canonical,
                    root: root.clone(),
                    original: text,
                    written,
                    outcome,
                    ties,
                });
            }
        }
        decided.sort_by_key(|done| absolute(&done.file));

        // What is said of each file, in its order, once every file is
        // written and renamed: a rename rewrites what names the file, which
        // a file written after it would put back.
        let mut said: Vec<Vec<String>> = vec![Vec::new(); decided.len()];
        let mut renamed = Vec::new();
        let (mut lowered, mut kept) = (0, 0);
        for members in groups(&decided) {
            let mut plans = Vec::new();
            // The member that could not be written, when one could not: the
            // group is then left as it was.
            let mut cause = None;
            // A module two files of the group import is written once.
            let mut claimed: BTreeMap<PathBuf, &str> = BTreeMap::new();
            for &at in &members {
                let done = &decided[at];
                let file = &done.file;
                match &done.outcome {
                    Outcome::Unchanged => {}
                    Outcome::Kept(why) => {
                        kept += 1;
                        let (line, column) = line_column(&done.written, why.at);
                        said[at].push(format!("kept {}:{line}:{column}: {why}", file.display()));
                    }
                    Outcome::Lowered(_) if cause.is_some() => {}
                    Outcome::Lowered(lowering) => {
                        let dir = file.parent().unwrap_or(Path::new("."));
                        // Claimed by the real directory, which two files
                        // may name two ways.
                        let real = done.canonical.parent().unwrap_or(Path::new("."));
                        let mut modules = Vec::new();
                        for (name, text) in &lowering.modules {
                            let path = dir.join(name);
                            let key = real.join(name);
                            // Only a module that is not there is free to
                            // write: one that cannot be read is someone's
                            // too, a link that leads nowhere among them. One
                            // there already to the byte stays.
                            let clash = match claimed.get(&key) {
                                Some(there) => *there != text.as_str(),
                                None => match std::fs::read(&path) {
                                    Ok(there) => there != text.as_bytes(),
                                    Err(e) => {
                                        e.kind() != std::io::ErrorKind::NotFound
                                            || std::fs::symlink_metadata(&path).is_ok()
                                    }
                                },
                            };
                            if clash {
                                let _ = writeln!(
                                    err,
                                    "{}: is there already, and is not the module {} would import; neither is written",
                                    path.display(),
                                    file.display()
                                );
                                cause = Some(at);
                                break;
                            }
                            if !claimed.contains_key(&key) && !path.exists() {
                                claimed.insert(key, text.as_str());
                                modules.push((path, text.as_str()));
                            }
                        }
                        plans.push(Planned {
                            at,
                            modules,
                            migrated: qml_compat::migrated(&done.written, &lowering.text, false),
                            edits: lowering.changes.len(),
                        });
                    }
                }
            }
            if cause.is_none() && self.write {
                cause = write_all(&decided, &plans, err);
            }
            if let Some(cause) = cause {
                failed = true;
                for plan in plans.iter().filter(|plan| plan.at != cause) {
                    let _ = writeln!(
                        err,
                        "{}: not written, as {} is lowered with it and could not be",
                        decided[plan.at].file.display(),
                        decided[cause].file.display()
                    );
                }
                continue;
            }
            for plan in &plans {
                let file = decided[plan.at].file.display();
                let (lower, write) = if self.write {
                    ("lowered", "wrote")
                } else {
                    ("would lower", "would write")
                };
                lowered += 1;
                let lines = &mut said[plan.at];
                lines.push(format!("{lower} {file} ({} edits)", plan.edits));
                lines.extend(
                    (plan.modules.iter()).map(|(path, _)| format!("{write} {}", path.display())),
                );
                renamed.push(plan.at);
            }
            renamed.extend(members.iter().copied().filter(|&at| {
                matches!(decided[at].outcome, Outcome::Unchanged)
                    && rename::ljos_syntax(&decided[at].written)
            }));
        }
        renamed.sort_unstable();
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

/// The files of `decided` (by their place in it) that are written all or
/// none, each group in the order of its first file: those a pass ties
/// together, through files not named too.
fn groups(decided: &[Decided]) -> Vec<Vec<usize>> {
    fn find(parent: &mut [usize], mut at: usize) -> usize {
        while parent[at] != at {
            parent[at] = parent[parent[at]];
            at = parent[at];
        }
        at
    }
    // A file's node, a new one for a file not decided.
    fn id<'d>(
        node: &mut BTreeMap<&'d Path, usize>,
        parent: &mut Vec<usize>,
        path: &'d Path,
    ) -> usize {
        *node.entry(path).or_insert_with(|| {
            parent.push(parent.len());
            parent.len() - 1
        })
    }
    let mut node: BTreeMap<&Path, usize> = (decided.iter().enumerate())
        .map(|(at, done)| (done.canonical.as_path(), at))
        .collect();
    let mut parent: Vec<usize> = (0..decided.len()).collect();
    for (a, b) in decided.iter().flat_map(|done| &done.ties) {
        let (a, b) = (id(&mut node, &mut parent, a), id(&mut node, &mut parent, b));
        let (a, b) = (find(&mut parent, a), find(&mut parent, b));
        parent[a.max(b)] = a.min(b);
    }
    let mut groups: BTreeMap<usize, Vec<usize>> = BTreeMap::new();
    for at in 0..decided.len() {
        let first = find(&mut parent, at);
        groups.entry(first).or_default().push(at);
    }
    groups.into_values().collect()
}

/// Each two Qt files of `pass` one of which uses the other, by their canonical
/// paths, as `qml_compat` ties the files it lowers into groups: a type named
/// as a file beside it, a `.qml` address, a directory imported by path, and
/// the files of a module imported by name.
fn ties(pass: &compat::Pass) -> Vec<(PathBuf, PathBuf)> {
    let mut ties = Vec::new();
    // A `.ljos` file takes no part in settling, and is not written: the
    // Qt files it uses are not tied through it.
    let mut tie = |a: &str, b: &str| {
        if let (Some(a), Some(b)) = (pass.paths.get(a), pass.paths.get(b))
            && a != b
            && !is_ljos_file(a)
            && !is_ljos_file(b)
        {
            ties.push((a.clone(), b.clone()));
        }
    };
    for (user, used) in pass.lowering.uses() {
        tie(user, used);
    }
    for (key, source) in &pass.sources {
        let dir = key.rsplit_once('/').map_or("", |(dir, _)| dir);
        let references = qml_compat::references(source);
        for name in &references.types {
            tie(key, &join(dir, name));
        }
        for address in &references.files {
            tie(
                key,
                &join(dir, address.strip_suffix(".qml").unwrap_or(address)),
            );
        }
        for imported in &references.dirs {
            let prefix = format!("{}/", join(dir, imported.trim_end_matches('/')));
            for other in pass.paths.keys() {
                if other
                    .strip_prefix(&prefix)
                    .is_some_and(|rest| !rest.contains('/'))
                {
                    tie(key, other);
                }
            }
        }
    }
    ties
}

/// Writes what `plans` say, all or none: each text is written beside its
/// file first, and only once all are is any put in its place. Where one
/// cannot be put in its place, those put already get their old text back
/// (a module written new is taken away). The plan's file that failed, said
/// on `err`.
fn write_all(decided: &[Decided], plans: &[Planned], err: &mut dyn Write) -> Option<usize> {
    // Each staged text, the file whose plan it is of, and what was there.
    let mut staged = Vec::new();
    let mut cause = None;
    'stage: for plan in plans {
        let done = &decided[plan.at];
        let texts = (plan.modules.iter())
            .map(|(path, text)| (path.as_path(), *text, None))
            .chain([(
                done.file.as_path(),
                plan.migrated.as_str(),
                Some(done.original.as_str()),
            )]);
        for (path, text, was) in texts {
            match rename::Staged::new(path, text) {
                Ok(text) => staged.push((text, plan.at, was)),
                Err(e) => {
                    let _ = writeln!(err, "{}: {e}", path.display());
                    cause = Some(plan.at);
                    break 'stage;
                }
            }
        }
    }
    if cause.is_some() {
        for (text, _, _) in staged {
            text.discard();
        }
        return cause;
    }
    let mut placed: Vec<(PathBuf, Option<&str>)> = Vec::new();
    let mut staged = staged.into_iter();
    while let Some((text, at, was)) = staged.next() {
        let path = text.path().to_owned();
        if let Err(e) = text.commit() {
            let _ = writeln!(err, "{}: {e}", path.display());
            for (text, _, _) in staged {
                text.discard();
            }
            for (path, was) in placed.into_iter().rev() {
                let undone = match was {
                    Some(was) => rename::replace(&path, was),
                    None => std::fs::remove_file(&path),
                };
                if let Err(e) = undone {
                    let _ = writeln!(err, "{}: could not be put back: {e}", path.display());
                }
            }
            return Some(at);
        }
        placed.push((path, was));
    }
    None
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
