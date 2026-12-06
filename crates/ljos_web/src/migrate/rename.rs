//! A `.qml` file of Ljós's API renamed to `.ljos`, with what names it by
//! its file name saying the new name: ljos-ui's `ljos migrate` rename
//! (its `ljos_compiler::rename`, at the commit this crate pins), which the
//! web cannot link, as it does not depend on ljos-ui's compiler. A file
//! names a component file by its file name in three ways, each read as
//! what it is rather than searched for as text: a `qmldir` entry, a
//! `QML_FILES` entry of a `CMakeLists.txt`, and a string of a component
//! file, script or module that is the whole path.

use std::path::{Component, Path, PathBuf};

use ljos_front::project::{directory, join};
use ljos_syntax::ast::LjosImportSource;
use oxc_allocator::Allocator;

/// The module whose import makes a file one of Ljós's API.
const LJOS_UI: &str = "Ljos.Ui";

/// `path` from the root of the file system, with `.` and `..` taken out
/// by its words alone, as the path a person wrote names it.
pub(super) fn absolute(path: &Path) -> PathBuf {
    let path = std::path::absolute(path).unwrap_or_else(|_| path.to_owned());
    let mut out = PathBuf::new();
    for part in path.components() {
        match part {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            part => out.push(part),
        }
    }
    out
}

/// Directories a walk of a project does not enter: what tools keep for
/// themselves (a name that starts with a dot) and build output, which holds
/// copies of the sources. ljos-ui's walks skip the same.
fn skipped_dir(name: &str) -> bool {
    name.starts_with('.')
        || matches!(name, "target" | "node_modules" | "build")
        || name.starts_with("build-")
        || name.starts_with("cmake-build")
}

/// Every file below `dir` that `wanted` takes, in the order of their names,
/// outside the directories a walk skips. Links to directories are not
/// entered: they can loop.
///
/// # Errors
/// A directory below `dir`, or `dir`, cannot be read, with its path.
pub(super) fn files_below(
    dir: &Path,
    wanted: fn(&Path) -> bool,
    out: &mut Vec<PathBuf>,
) -> Result<(), (PathBuf, std::io::Error)> {
    let at = |path: &Path| {
        let path = path.to_owned();
        move |e| (path, e)
    };
    let mut entries: Vec<_> = std::fs::read_dir(dir)
        .and_then(|read| read.collect::<Result<_, _>>())
        .map_err(at(dir))?;
    entries.sort_by_key(std::fs::DirEntry::file_name);
    for entry in entries {
        let path = entry.path();
        let kind = entry.file_type().map_err(at(&path))?;
        if kind.is_dir() {
            if !skipped_dir(&entry.file_name().to_string_lossy()) {
                files_below(&path, wanted, out)?;
            }
        } else if wanted(&path) && path.is_file() {
            out.push(path);
        }
    }
    Ok(())
}

/// Whether `text`, a `.qml` file's, is written in Ljós's API: it imports
/// `Ljos.Ui`, or uses `match` or `is`. ljos-ui renames such a file to
/// `.ljos` (its docs/DIALECT.md §4.23).
pub(super) fn ljos_syntax(text: &str) -> bool {
    let allocator = Allocator::default();
    let lowered = ljos_syntax::parse_lowered(&allocator, text);
    !lowered.uses.is_empty()
        || lowered.parsed.document.imports.iter().any(|import| {
            matches!(&import.source, LjosImportSource::Module(name) if name.to_string() == LJOS_UI)
        })
}

/// A file's rename to `.ljos`, with the files that name it.
#[derive(Debug)]
pub(super) struct Rename {
    pub file: PathBuf,
    /// The file's new path, beside it.
    pub target: PathBuf,
    /// The file's key below the directory what names it was looked for in,
    /// and its new one.
    pub from: String,
    pub to: String,
    /// In the order of their keys.
    pub importers: Vec<Importer>,
}

/// A file that names the file being renamed.
#[derive(Debug)]
pub(super) struct Importer {
    /// Its key below the directory looked in, and its path once the file is
    /// renamed: a file that names itself is its own importer, at its new
    /// name.
    pub key: String,
    pub path: PathBuf,
    /// Its text now, and with the new name.
    pub text: String,
    pub renamed: String,
}

/// What renaming a `.qml` file to `.ljos` would do.
#[derive(Debug)]
pub(super) enum Plan {
    /// The file is not a `.qml` file.
    NotQml,
    /// The file is not below the directory what names it is looked for in.
    Outside,
    /// A file already has the new name, `to`.
    InTheWay {
        to: String,
    },
    Rename(Rename),
}

/// Something below the directory looked in that cannot be read: whether it
/// names the file is not known, so there is no plan, rather than one that
/// leaves it naming the old path.
#[derive(Debug)]
pub(super) struct Unreadable {
    pub path: PathBuf,
    pub error: std::io::Error,
}

impl std::fmt::Display for Unreadable {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.path.display(), self.error)
    }
}

/// The name the file at `key`, a `.qml` one, is renamed to: `Gauge.qml` →
/// `Gauge.ljos`.
fn ljos_key(key: &str) -> String {
    let stem = key.strip_suffix(".qml").unwrap_or(key);
    format!("{stem}.ljos")
}

/// The plan for the component file `file`, with what names it looked for
/// below `base`.
pub(super) fn plan(base: &Path, file: &Path) -> Result<Plan, Unreadable> {
    if file.extension().is_none_or(|e| e != "qml") {
        return Ok(Plan::NotQml);
    }
    // A root and a file named through different links are compared by where
    // they are: the key is the same either way.
    let real = |path: &Path| std::fs::canonicalize(path).unwrap_or_else(|_| absolute(path));
    let Some(from) = key_below(base, file).or_else(|| key_below(&real(base), &real(file))) else {
        return Ok(Plan::Outside);
    };
    let to = ljos_key(&from);
    let target = file.with_extension("ljos");
    if target.exists() {
        return Ok(Plan::InTheWay {
            to: to.rsplit('/').next().unwrap_or(&to).to_owned(),
        });
    }
    let mut below = Vec::new();
    files_below(base, names_components, &mut below)
        .map_err(|(path, error)| Unreadable { path, error })?;
    let mut importers = Vec::new();
    for path in below {
        // A link is not an importer, as the rename would write through it
        // to wherever it points, perhaps outside the project.
        if path
            .symlink_metadata()
            .is_ok_and(|m| m.file_type().is_symlink())
        {
            continue;
        }
        let Some(key) = key_below(base, &path) else {
            continue;
        };
        let text = std::fs::read_to_string(&path).map_err(|error| Unreadable {
            path: path.clone(),
            error,
        })?;
        if let Some(renamed) = references(&key, &text, &from, &to) {
            let (key, path) = if key == from {
                (to.clone(), target.clone())
            } else {
                (key, path)
            };
            importers.push(Importer {
                key,
                path,
                text,
                renamed,
            });
        }
    }
    importers.sort_by(|a, b| a.key.cmp(&b.key));
    Ok(Plan::Rename(Rename {
        file: file.to_owned(),
        target,
        from,
        to,
        importers,
    }))
}

/// A file that may name a component file by its file name: a component
/// file, a script, a module, a `qmldir` or a `CMakeLists.txt`.
fn names_components(path: &Path) -> bool {
    path.file_name()
        .is_some_and(|name| name == "qmldir" || name == "CMakeLists.txt")
        || path.extension().is_some_and(|e| {
            ["qml", "ljos", "js", "mjs", "ts", "lts"]
                .iter()
                .any(|x| e == *x)
        })
}

/// A written path in a file's text, as byte offsets.
type Span = (usize, usize);

fn span_of(at: usize, path: &str) -> Span {
    (at, at + path.len())
}

/// `text`, the file at `file` (a key from the directory looked in, as
/// `from` and `to` are), with each place that names the file `from` by its
/// file name naming `to`. `None` where it names no such file.
pub(super) fn references(file: &str, text: &str, from: &str, to: &str) -> Option<String> {
    let name = |key: &str| key.rsplit('/').next().unwrap_or(key).to_string();
    let (old, new) = (name(from), name(to));
    let named = |path: &str| path.ends_with(&old) && join(directory(file), path) == from;
    let spans: Vec<Span> = if file == "qmldir" || file.ends_with("/qmldir") {
        qmldir(text, &named)
    } else if file == "CMakeLists.txt" || file.ends_with("/CMakeLists.txt") {
        cmake_words(text, &named)
    } else {
        strings(text, &named)
    };
    put(text, spans, &old, &new)
}

/// `text` with the name `old` at the end of each of `spans` written `new`.
fn put(text: &str, mut spans: Vec<Span>, old: &str, new: &str) -> Option<String> {
    if spans.is_empty() {
        return None;
    }
    spans.sort_by_key(|span| span.0);
    let mut out = String::with_capacity(text.len() + spans.len());
    let mut at = 0;
    for (start, end) in spans {
        // Each span is the written path, whose last part is the name.
        let path = &text[start..end];
        out.push_str(&text[at..start]);
        out.push_str(&path[..path.len() - old.len()]);
        out.push_str(new);
        at = end;
    }
    out.push_str(&text[at..]);
    Some(out)
}

/// The written path of each `qmldir` line whose file is the one renamed:
/// its last word (`Gauge 1.0 Gauge.qml`), or, on a `# block` line (ljos-ui
/// ADR 0003: `# block Basket 1.0 Basket.qml Shop "What it holds"`), the
/// word after the block's name and version, which is how the web's build
/// finds the block a file is. Any other comment is left alone.
fn qmldir(text: &str, named: &dyn Fn(&str) -> bool) -> Vec<Span> {
    let mut spans = Vec::new();
    let mut start = 0;
    for line in text.split_inclusive('\n') {
        let words: Vec<&str> = line.split_whitespace().collect();
        if let Some(rest) = line.trim_start().strip_prefix('#') {
            if let Some(at) = block_file(rest)
                && named(at.1)
            {
                spans.push(span_of(start + (line.len() - rest.len()) + at.0, at.1));
            }
        } else if words.len() >= 2
            && let Some(last) = words.last()
            && named(last)
            && let Some(at) = line.rfind(last)
        {
            spans.push(span_of(start + at, last));
        }
        start += line.len();
    }
    spans
}

/// The file word of a `# block` line after its `#`, with where it starts
/// in `rest`: the third word after `block`, as the web's build reads it
/// (`#block` and `# block` alike).
fn block_file(rest: &str) -> Option<(usize, &str)> {
    let after = rest.trim_start().strip_prefix("block")?;
    if !after.starts_with(char::is_whitespace) {
        return None;
    }
    let mut words = after
        .split_whitespace()
        .map(|word| (word.as_ptr() as usize - rest.as_ptr() as usize, word));
    words.nth(2)
}

/// Each word of a `CMakeLists.txt` that `named` takes: a `QML_FILES`
/// entry, quoted or not. A comment's words are left alone.
fn cmake_words(text: &str, named: &dyn Fn(&str) -> bool) -> Vec<Span> {
    let mut spans = Vec::new();
    let mut start = 0;
    for line in text.split_inclusive('\n') {
        let code = line.find('#').map_or(line, |hash| &line[..hash]);
        let mut at = 0;
        for word in code.split(|c: char| c.is_whitespace() || "()\"".contains(c)) {
            if !word.is_empty() && named(word) {
                spans.push(span_of(start + at, word));
            }
            at += word.len() + 1;
        }
        start += line.len();
    }
    spans
}

/// Each string of a QML file, script or module that `named` takes whole,
/// inside its quotes. A comment's text is left alone, and so is a string
/// with an escape in it, which no path needs.
fn strings(text: &str, named: &dyn Fn(&str) -> bool) -> Vec<Span> {
    let bytes = text.as_bytes();
    let mut spans = Vec::new();
    // Each `(` open, by the word before it, and where the last `)` that
    // closed a statement's head is: counted as the text is read, so a
    // bracket in a string, a comment or a regular expression is none.
    let mut brackets: Vec<&[u8]> = Vec::new();
    let mut head_closed = None;
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'/' if bytes.get(i + 1) == Some(&b'/') => {
                while i < bytes.len() && bytes[i] != b'\n' {
                    i += 1;
                }
            }
            b'/' if bytes.get(i + 1) == Some(&b'*') => {
                i = text[i + 2..]
                    .find("*/")
                    .map_or(bytes.len(), |end| i + 2 + end + 2);
            }
            // A regular expression's quotes open no string (`/"/`).
            b'/' if regex_may_start(
                &bytes[..i],
                head_closed,
                brackets.last() == Some(&&b"for"[..]),
            ) =>
            {
                i = regex_end(bytes, i);
            }
            b'(' => {
                brackets.push(last_word(&bytes[..i]));
                i += 1;
            }
            b')' => {
                if brackets
                    .pop()
                    .is_some_and(|word| matches!(word, b"if" | b"while" | b"for" | b"with"))
                {
                    head_closed = Some(i);
                }
                i += 1;
            }
            quote @ (b'"' | b'\'' | b'`') => {
                let open = i + 1;
                let mut escaped = false;
                i = open;
                while i < bytes.len() && bytes[i] != quote {
                    if bytes[i] == b'\\' {
                        escaped = true;
                        i += 1;
                    }
                    if quote != b'`' && bytes[i.min(bytes.len() - 1)] == b'\n' {
                        break;
                    }
                    i += 1;
                }
                let close = i.min(bytes.len());
                let path = &text[open..close];
                if !escaped && !(quote == b'`' && path.contains("${")) && named(path) {
                    spans.push(span_of(open, path));
                }
                i += 1;
            }
            _ => i += 1,
        }
    }
    spans
}

/// Whether a `/` after `before` starts a regular expression rather than
/// dividing: it does where no value ends before it (an operator, an opening
/// bracket, a `:` or `,`, a keyword such as `return`, or nothing at all).
/// `head_closed` is where the last `)` that closed the head of an `if`,
/// `while`, `for` or `with` is, and `in_for` whether a `for` head is open.
fn regex_may_start(before: &[u8], head_closed: Option<usize>, in_for: bool) -> bool {
    let before = before.trim_ascii_end();
    let Some(&last) = before.last() else {
        return true;
    };
    let word = last_word(before);
    if !word.is_empty() {
        return match word {
            b"return" | b"typeof" | b"instanceof" | b"in" | b"new" | b"delete" | b"void"
            | b"throw" | b"case" | b"do" | b"else" | b"yield" | b"await" => true,
            // `of` is a word of its own only in a `for (… of …)` head;
            // elsewhere it can name a value (`of / 2`).
            b"of" => in_for,
            _ => false,
        };
    }
    // The `)` of a statement's head ends no value: a statement starts after
    // it (`if (ready) /"/.test(s)`).
    if last == b')' {
        return head_closed == Some(before.len() - 1);
    }
    // A value ends with a closing bracket, a quote, or `++`/`--`.
    !matches!(last, b']' | b'"' | b'\'' | b'`')
        && !before.ends_with(b"++")
        && !before.ends_with(b"--")
}

/// The word (an identifier or a keyword) `before` ends with, after any
/// space; empty where it ends with none.
fn last_word(before: &[u8]) -> &[u8] {
    let before = before.trim_ascii_end();
    let start = before
        .iter()
        .rposition(|b| !(b.is_ascii_alphanumeric() || matches!(b, b'_' | b'$')))
        .map_or(0, |at| at + 1);
    &before[start..]
}

/// Where the regular expression whose `/` is at `open` ends: past its
/// closing `/`, which an escape or a `[...]` class does not close, or at the
/// end of its line.
fn regex_end(bytes: &[u8], open: usize) -> usize {
    let mut i = open + 1;
    let mut class = false;
    while i < bytes.len() && bytes[i] != b'\n' {
        match bytes[i] {
            b'\\' => i += 1,
            b'[' => class = true,
            b']' => class = false,
            b'/' if !class => return i + 1,
            _ => {}
        }
        i += 1;
    }
    i
}

/// The key of `file` below `root`, `/`-separated; both are made absolute.
fn key_below(root: &Path, file: &Path) -> Option<String> {
    let root = absolute(root);
    let file = absolute(file);
    let rest = file.strip_prefix(&root).ok()?;
    Some(
        rest.components()
            .map(|c| c.as_os_str().to_string_lossy())
            .collect::<Vec<_>>()
            .join("/"),
    )
}

impl Rename {
    /// The file's new name, without its directory.
    pub fn to_name(&self) -> &str {
        self.to.rsplit('/').next().unwrap_or(&self.to)
    }

    /// Where a failure to write `importer` leaves it: the file that names
    /// itself is put back at its old name.
    fn left_at<'a>(&'a self, importer: &'a Importer) -> &'a Path {
        if importer.path == self.target {
            &self.file
        } else {
            &importer.path
        }
    }

    /// Renames the file, then writes what names it in the order of their
    /// keys. When one cannot be written, those written get their text back
    /// and the file its name, so a failure leaves the files as they were.
    ///
    /// # Errors
    /// Each file that could not be renamed or written, with why; the first
    /// is what failed, the rest what could not be put back.
    pub fn apply(&self) -> Result<(), Vec<(PathBuf, std::io::Error)>> {
        std::fs::rename(&self.file, &self.target).map_err(|e| vec![(self.file.clone(), e)])?;
        for (at, importer) in self.importers.iter().enumerate() {
            if let Err(e) = replace(&importer.path, &importer.renamed) {
                let mut failed = vec![(self.left_at(importer).to_owned(), e)];
                // The one that failed was not touched.
                for importer in &self.importers[..at] {
                    if let Err(e) = replace(&importer.path, &importer.text) {
                        failed.push((self.left_at(importer).to_owned(), e));
                    }
                }
                if let Err(e) = std::fs::rename(&self.target, &self.file) {
                    failed.push((self.target.clone(), e));
                }
                return Err(failed);
            }
        }
        Ok(())
    }
}

/// Puts `text` in the file at `path` by writing it to a new file beside it,
/// with its permissions, and renaming that over it: the file holds its old
/// text or the new, never part of one, even when the disk fills part way.
/// A file that is not writable is refused, as a write in place would refuse
/// it, rather than replaced.
pub(super) fn replace(path: &Path, text: &str) -> std::io::Result<()> {
    Staged::new(path, text)?.commit()
}

/// A file's new text written beside it and not yet put in its place, so
/// that several files can be written all or none.
pub(super) struct Staged {
    staged: PathBuf,
    path: PathBuf,
}

impl Staged {
    /// Writes `text` beside `path`. A file at `path` lends it its
    /// permissions, and one this process may not write is refused, as a
    /// write in place would refuse it (its mode bits are not enough: another
    /// user's file is not ours to replace); where there is none the text is
    /// a new file.
    ///
    /// # Errors
    /// What failed; nothing is left behind.
    pub(super) fn new(path: &Path, text: &str) -> std::io::Result<Staged> {
        let permissions = match std::fs::metadata(path) {
            Ok(there) if there.permissions().readonly() => {
                return Err(std::io::Error::new(
                    std::io::ErrorKind::PermissionDenied,
                    "the file is read-only",
                ));
            }
            Ok(there) => {
                // Opened to write, not truncated: it is left as it is.
                std::fs::OpenOptions::new().write(true).open(path)?;
                Some(there.permissions())
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
            Err(e) => return Err(e),
        };
        let name = path.file_name().unwrap_or_default().to_string_lossy();
        let staged = path.with_file_name(format!(".{name}.{}.ljos-rename", std::process::id()));
        let done = (|| {
            let mut file = std::fs::File::create(&staged)?;
            std::io::Write::write_all(&mut file, text.as_bytes())?;
            file.sync_all()
        })()
        .and_then(|()| match permissions {
            Some(permissions) => std::fs::set_permissions(&staged, permissions),
            None => Ok(()),
        });
        match done {
            Ok(()) => Ok(Staged {
                staged,
                path: path.to_owned(),
            }),
            Err(e) => {
                // A staged file left behind would be found by the next walk.
                let _ = std::fs::remove_file(&staged);
                Err(e)
            }
        }
    }

    /// Where the text goes.
    pub(super) fn path(&self) -> &Path {
        &self.path
    }

    /// Puts the text in its place.
    ///
    /// # Errors
    /// What failed; the file at the path is as it was.
    pub(super) fn commit(self) -> std::io::Result<()> {
        let done = std::fs::rename(&self.staged, &self.path);
        if done.is_err() {
            let _ = std::fs::remove_file(&self.staged);
        }
        done
    }

    /// Takes the text back: the file at the path is as it was.
    pub(super) fn discard(self) {
        let _ = std::fs::remove_file(&self.staged);
    }
}

/// What `ljos migrate` says of renaming `file`, a `.qml` file of Ljós's
/// API, to `.ljos`, with what names it looked for below `root` (or below
/// the directory the command runs in, `here`, where that holds `root`), and
/// does it when `write`. `Err` where it failed, with each failure said on
/// `err`.
pub(super) fn rename_ljos(
    root: &Path,
    here: Option<&Path>,
    file: &Path,
    write: bool,
    err: &mut dyn std::io::Write,
) -> Result<Option<String>, ()> {
    let base = here.filter(|here| root.starts_with(here)).unwrap_or(root);
    let plan = match plan(base, file) {
        Ok(Plan::Rename(plan)) => plan,
        Ok(Plan::NotQml | Plan::Outside) => return Ok(None),
        Ok(Plan::InTheWay { to }) => {
            return Ok(Some(format!(
                "kept {}: it would be renamed to {to}, but {to} is in the way",
                file.display()
            )));
        }
        Err(e) => {
            let _ = writeln!(
                err,
                "{e}; {} is not renamed, as what cannot be read may name it",
                file.display()
            );
            return Err(());
        }
    };
    if write && let Err(failed) = plan.apply() {
        for (path, e) in failed {
            let _ = writeln!(err, "{}: {e}", path.display());
        }
        return Err(());
    }
    let verb = if write { "renamed" } else { "would rename" };
    // Each file that names it, and where they were looked for, is shown as
    // the file is, from the directory the command was given.
    let written = file.display().to_string();
    let given = written.strip_suffix(plan.from.as_str());
    let shown: Vec<String> = plan
        .importers
        .iter()
        .map(|importer| match given {
            Some(given) => format!("{given}{}", importer.key),
            None => importer.path.display().to_string(),
        })
        .collect();
    let looked = match given.map(|given| given.trim_end_matches('/')) {
        Some("") => ".".to_string(),
        Some(given) => given.to_string(),
        None => base.display().to_string(),
    };
    let importers = if shown.is_empty() {
        String::new()
    } else {
        format!(", and what names it in {}", shown.join(", "))
    };
    Ok(Some(format!(
        "{verb} {} to {}{importers}; files outside {looked} were not looked in",
        file.display(),
        plan.to_name()
    )))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// ljos-ui's own cases for its `references`, as the pinned commit has
    /// them: what is renamed and what is left alone.
    #[test]
    fn a_component_file_is_named_anew_where_its_file_name_is_written() {
        let qmldir = "module Gauges\nGauge 1.0 Gauge.qml\n# Gauge 1.0 Gauge.qml\n";
        assert_eq!(
            references("qmldir", qmldir, "Gauge.qml", "Gauge.ljos").as_deref(),
            Some("module Gauges\nGauge 1.0 Gauge.ljos\n# Gauge 1.0 Gauge.qml\n")
        );
        let cmake =
            "qt_add_qml_module(app\n  QML_FILES Main.qml \"parts/Gauge.qml\" # Gauge.qml\n)\n";
        assert_eq!(
            references(
                "CMakeLists.txt",
                cmake,
                "parts/Gauge.qml",
                "parts/Gauge.ljos"
            )
            .as_deref(),
            Some(
                "qt_add_qml_module(app\n  QML_FILES Main.qml \"parts/Gauge.ljos\" # Gauge.qml\n)\n"
            )
        );
        let qml = "Item {\n  // \"parts/Gauge.qml\"\n  Loader { source: \"parts/Gauge.qml\" }\n  \
                   Text { text: \"see parts/Gauge.qml\" }\n  property url u: Qt.resolvedUrl('parts/Gauge.qml')\n}\n";
        assert_eq!(
            references("Main.qml", qml, "parts/Gauge.qml", "parts/Gauge.ljos").as_deref(),
            Some(
                "Item {\n  // \"parts/Gauge.qml\"\n  Loader { source: \"parts/Gauge.ljos\" }\n  \
                 Text { text: \"see parts/Gauge.qml\" }\n  property url u: Qt.resolvedUrl('parts/Gauge.ljos')\n}\n"
            )
        );
        assert_eq!(
            references(
                "parts/Dial.ljos",
                "Loader { source: \"Gauge.qml\" }",
                "parts/Gauge.qml",
                "parts/Gauge.ljos"
            )
            .as_deref(),
            Some("Loader { source: \"Gauge.ljos\" }")
        );
        assert_eq!(
            references(
                "Main.qml",
                "Loader { source: \"Gauge.qml\" }",
                "parts/Gauge.qml",
                "parts/Gauge.ljos"
            ),
            None
        );
    }

    /// A `# block` line names its file by the word after the block's name
    /// and version, before the summary, which is how the web's build finds
    /// the block a file is; any other comment is left alone.
    #[test]
    fn a_block_line_names_its_file_anew() {
        let qmldir = "module Shop\nBasket 1.0 Basket.qml\n\
                      # block Basket 1.0 Basket.qml Shop \"Holds Basket.qml's goods\"\n\
                      #block Basket 1.0 Basket.qml\n# Basket.qml is the basket\n";
        assert_eq!(
            references("qmldir", qmldir, "Basket.qml", "Basket.ljos").as_deref(),
            Some(
                "module Shop\nBasket 1.0 Basket.ljos\n\
                 # block Basket 1.0 Basket.ljos Shop \"Holds Basket.qml's goods\"\n\
                 #block Basket 1.0 Basket.ljos\n# Basket.qml is the basket\n"
            )
        );
        // A block named as the file is, or a `# blocks` comment, is not it.
        let other = "# block Basket.qml 1.0 Cart.qml\n# blocks Basket 1.0 Basket.qml\n";
        assert_eq!(
            references("qmldir", other, "Basket.qml", "Basket.ljos"),
            None
        );
    }

    /// A quote in a regular expression opens no string, so the path after
    /// it is still read as one; a `/` that divides starts none.
    #[test]
    fn a_regular_expression_hides_no_path() {
        let script = "const quote = /\"/; const page = \"Card.qml\";\n\
                      const half = width / 2; const other = 'Card.qml';\n\
                      if (/[/\"]x\\//.test(s)) load(\"Card.qml\")\n\
                      if (ready) /\"/.test(value); const next = \"Card.qml\";\n\
                      const third = f(a) / g(b); const last = \"Card.qml\";\n\
                      const of = 4; const half = of / 2; const fifth = \"Card.qml\";\n\
                      for (const m of /\"/.exec(s)) load(\"Card.qml\")\n\
                      if (s === \"(\") /\"/.test(value); const sixth = \"Card.qml\";\n";
        assert_eq!(
            references("main.js", script, "Card.qml", "Card.ljos").as_deref(),
            Some(
                "const quote = /\"/; const page = \"Card.ljos\";\n\
                 const half = width / 2; const other = 'Card.ljos';\n\
                 if (/[/\"]x\\//.test(s)) load(\"Card.ljos\")\n\
                 if (ready) /\"/.test(value); const next = \"Card.ljos\";\n\
                 const third = f(a) / g(b); const last = \"Card.ljos\";\n\
                 const of = 4; const half = of / 2; const fifth = \"Card.ljos\";\n\
                 for (const m of /\"/.exec(s)) load(\"Card.ljos\")\n\
                 if (s === \"(\") /\"/.test(value); const sixth = \"Card.ljos\";\n"
            )
        );
    }

    #[test]
    fn a_file_is_of_ljos_api_by_its_import_or_its_syntax() {
        assert!(ljos_syntax("import Ljos.Ui\nRow {}\n"));
        assert!(!ljos_syntax("import QtQuick\nItem {}\n"));
    }
}
