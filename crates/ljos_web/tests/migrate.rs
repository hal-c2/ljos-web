//! `qmlc --migrate` (docs/LJOS_WEB.md A38): what it says, what it writes,
//! and that what it writes compiles, as ljos-ui's `ljos migrate` does
//! (its `crates/ljos_cli/tests/migrate.rs`, whose cases these follow).
//! Whether a migrated page draws what the lowered one drew is
//! `site-tests/compat.spec.js`'s to show, in a browser on both kernels.

use std::{
    path::{Path, PathBuf},
    process::Command,
};

/// What `qmlc --migrate ARGS` says, run in `dir` with no Qt installed:
/// status, stdout, stderr.
fn migrate(dir: &Path, args: &[&str]) -> (i32, String, String) {
    run(dir, &[&["--migrate"], args].concat())
}

fn run(dir: &Path, args: &[&str]) -> (i32, String, String) {
    let output = Command::new(env!("CARGO_BIN_EXE_qmlc"))
        .current_dir(dir)
        .args(args)
        .env_remove("QML_IMPORT_PATH")
        .env("QT_INSTALL_QML", dir.join("no-qt-here"))
        .output()
        .expect("qmlc runs");
    (
        output.status.code().expect("qmlc exits"),
        String::from_utf8_lossy(&output.stdout).into_owned(),
        String::from_utf8_lossy(&output.stderr).into_owned(),
    )
}

/// A directory of the test's own under the target directory, one for each
/// run of the tests (two runs at once each have their own), taken away when
/// the test is done with it.
struct Scratch(PathBuf);

impl std::ops::Deref for Scratch {
    type Target = Path;
    fn deref(&self) -> &Path {
        &self.0
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn scratch(name: &str) -> Scratch {
    let dir = Path::new(env!("CARGO_TARGET_TMPDIR"))
        .join("migrate")
        .join(format!("{name}-{}", std::process::id()));
    // What a run that ended before it could clean up left, under a number
    // it no longer has.
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("scratch directory");
    Scratch(dir)
}

fn write(dir: &Path, name: &str, source: &str) {
    let path = dir.join(name);
    std::fs::create_dir_all(path.parent().expect("in a directory")).expect("writable");
    std::fs::write(path, source).expect("writable");
}

fn read(dir: &Path, name: &str) -> String {
    std::fs::read_to_string(dir.join(name)).expect("there")
}

// Qt's JavaScript the checker of Ljós's API refuses (`==`, `var`, `null`):
// the web has no checker, so its scripts stay JavaScript.
const SWATCH: &str = "import QtQuick
Rectangle {
    property real level: 0
    color: level == 0 ? \"red\" : \"green\"
    function clear() { var was = level; if (level) { level = null } }
}
";

// `WorkerScript` has no name in Ljós's API, so this file is kept, and so is
// the `Button` it binds `color` on, which Ljós's `Rectangle` calls `fill`.
const MAIN: &str = "import QtQuick
Item {
    Button { color: \"blue\" }
    WorkerScript { }
}
";

const BUTTON: &str = "import QtQuick\nRectangle { color: \"red\" }\n";

const TABLE: &str = "import QtQuick\nItem {\n    ListModel { id: zones; ListElement { city: \"Oslo\"; shift: 1 } }\n    Repeater { model: zones; Text { text: model.city } }\n}\n";

#[test]
fn a_dry_run_says_what_it_would_do_and_writes_nothing() {
    let dir = scratch("dry");
    write(&dir, "app/Swatch.qml", SWATCH);
    let (status, out, err) = migrate(&dir, &["app"]);
    assert_eq!(status, 0, "{err}");
    assert_eq!(
        out,
        "would lower app/Swatch.qml (2 edits)\n\
         would rename app/Swatch.qml to Swatch.ljos; files outside . were not looked in\n\
         1 files, 1 lowered, 0 kept\n"
    );
    assert_eq!(read(&dir, "app/Swatch.qml"), SWATCH);
    assert!(!dir.join("app/Swatch.ljos").exists());
}

#[test]
fn a_migrated_file_is_written_in_ljos_api_and_compiles() {
    let dir = scratch("write");
    write(&dir, "app/Swatch.qml", SWATCH);
    let (status, out, err) = migrate(&dir, &["--write", "app"]);
    assert_eq!(status, 0, "{err}");
    assert_eq!(
        out,
        "lowered app/Swatch.qml (2 edits)\n\
         renamed app/Swatch.qml to Swatch.ljos; files outside . were not looked in\n\
         1 files, 1 lowered, 0 kept\n"
    );
    assert!(!dir.join("app/Swatch.qml").exists());
    let written = read(&dir, "app/Swatch.ljos");
    // Its scripts stay JavaScript: the pragma takes a line of its own.
    assert_eq!(written.lines().count(), SWATCH.lines().count() + 1);
    assert!(
        written.starts_with("pragma Scripts: JavaScript\nimport Ljos.Ui\n"),
        "{written}"
    );
    assert!(written.contains("    fill: level == 0"), "{written}");
    let (status, _, err) = run(&dir, &["--root", "app", "app/Swatch.ljos"]);
    assert_eq!(status, 0, "{err}");
}

#[test]
fn a_file_in_ljos_api_is_left_as_it_is() {
    let dir = scratch("ljos");
    let ljos_api = "import Ljos.Ui\nimport Ljos.Layout\nRectangle { fill: \"red\"; Column { } }\n";
    write(&dir, "app/Main.ljos", ljos_api);
    let (status, out, err) = migrate(&dir, &["--write", "app", "app/Main.ljos"]);
    assert_eq!(status, 0, "{err}");
    assert_eq!(out, "0 files, 0 lowered, 0 kept\n");
    assert_eq!(read(&dir, "app/Main.ljos"), ljos_api);
}

#[test]
fn a_kept_file_keeps_the_files_it_names_and_says_where() {
    let dir = scratch("kept");
    write(&dir, "app/Main.qml", MAIN);
    write(&dir, "app/Button.qml", BUTTON);
    write(&dir, "other/Lone.qml", BUTTON);
    let (status, out, err) = migrate(&dir, &["--write", "app", "other"]);
    assert_eq!(status, 0, "{err}");
    let lines: Vec<&str> = out.lines().collect();
    assert!(
        lines.contains(
            &"kept app/Button.qml:1:1: `Main.qml` is left as it is and binds `color` on it, which Ljós's `Rectangle` calls `fill`: rename it there as this file is lowered"
        ),
        "{out}"
    );
    assert!(
        lines.iter().any(|line| line.starts_with(
            "kept app/Main.qml:4:5: `WorkerScript` has no name in Ljós's API: a `Worker` takes its place"
        )),
        "{out}"
    );
    assert!(lines.contains(&"lowered other/Lone.qml (2 edits)"), "{out}");
    assert_eq!(lines.last(), Some(&"3 files, 1 lowered, 2 kept"));
    assert_eq!(read(&dir, "app/Main.qml"), MAIN);
    assert_eq!(read(&dir, "app/Button.qml"), BUTTON);
    assert!(dir.join("other/Lone.ljos").exists());
}

/// A file named while a file that uses it was not is kept, saying which
/// to name too: the one not named stays Qt's and reads it as Qt's. A file
/// named that uses one not named is lowered against it as it is, as
/// ljos-ui's `ljos migrate` does.
#[test]
fn a_file_used_by_one_not_named_is_kept() {
    let dir = scratch("alone");
    let main = "import QtQuick\nItem {\n    Button { color: \"blue\" }\n}\n";
    write(&dir, "app/Main.qml", main);
    write(&dir, "app/Button.qml", BUTTON);
    let (status, out, err) = migrate(&dir, &["--write", "app/Button.qml"]);
    assert_eq!(status, 0, "{err}");
    assert_eq!(
        out,
        "kept app/Button.qml:1:1: it is used by `Main.qml`, which is kept: it is not named: name it too\n\
         1 files, 0 lowered, 1 kept\n"
    );
    assert_eq!(read(&dir, "app/Button.qml"), BUTTON);
    assert_eq!(read(&dir, "app/Main.qml"), main);

    // The user named alone reads `Button` as Qt's `Rectangle`, whose
    // `color` it keeps.
    let (status, out, err) = migrate(&dir, &["app/Main.qml"]);
    assert_eq!(status, 0, "{err}");
    assert!(
        out.starts_with("would lower app/Main.qml (1 edits)\n"),
        "{out}"
    );

    // Named with it, both are lowered, and `Button`'s root is a
    // Rectangle: its `color` is the API's `fill`.
    let (status, out, err) = migrate(&dir, &["--write", "app/Main.qml", "app/Button.qml"]);
    assert_eq!(status, 0, "{out}{err}");
    assert!(out.ends_with("2 files, 2 lowered, 0 kept\n"), "{out}");
    assert!(
        read(&dir, "app/Main.ljos").contains("Button { fill: \"blue\" }"),
        "{}",
        read(&dir, "app/Main.ljos")
    );
    let (status, _, err) = run(&dir, &["--root", "app", "app/Main.ljos"]);
    assert_eq!(status, 0, "{err}");
}

/// A file named twice, by its directory and by itself, is migrated and
/// counted once: the total is of the files done, so it is what the lines
/// above it add up to.
#[test]
fn a_file_named_twice_is_counted_once() {
    let dir = scratch("twice");
    let main = "import QtQuick\nItem {\n    Button { }\n}\n";
    write(&dir, "app/Main.qml", main);
    write(&dir, "app/Button.qml", BUTTON);
    let (status, out, err) = migrate(&dir, &["app", "app/Button.qml"]);
    assert_eq!(status, 0, "{out}{err}");
    assert_eq!(
        out.matches("would lower app/Button.qml").count(),
        1,
        "{out}"
    );
    let tally: Vec<usize> = (out.lines().last().expect("a tally").split(", "))
        .filter_map(|part| part.split_once(' ')?.0.parse().ok())
        .collect();
    assert_eq!(tally[0], tally[1] + tally[2], "{out}");
    assert!(out.ends_with("2 files, 2 lowered, 0 kept\n"), "{out}");
}

/// A migration done a file at a time: a `.ljos` file is Ljós's API by its
/// name, which the pass never reads as a file that stays Qt's, so the
/// file it uses is lowered when it is named next, not kept to match it.
/// That holds for one written by hand that still imports QtQuick, as one
/// migrated before does.
#[test]
fn a_file_used_by_a_ljos_file_is_lowered() {
    let dir = scratch("stepwise");
    let main = "import QtQuick\nItem {\n    Button { }\n}\n";
    write(&dir, "app/Main.qml", main);
    write(&dir, "app/Button.qml", BUTTON);
    let (status, out, err) = migrate(&dir, &["--write", "app/Main.qml"]);
    assert_eq!(status, 0, "{out}{err}");
    assert!(out.ends_with("1 files, 1 lowered, 0 kept\n"), "{out}");
    assert!(dir.join("app/Main.ljos").exists(), "{out}");
    write(&dir, "app/Panel.ljos", main);

    let (status, out, err) = migrate(&dir, &["--write", "app/Button.qml"]);
    assert_eq!(status, 0, "{out}{err}");
    assert_eq!(
        out,
        "lowered app/Button.qml (2 edits)\n\
         renamed app/Button.qml to Button.ljos; files outside . were not looked in\n\
         1 files, 1 lowered, 0 kept\n"
    );
    assert!(
        read(&dir, "app/Button.ljos").contains("fill: \"red\""),
        "{}",
        read(&dir, "app/Button.ljos")
    );
    for file in ["app/Main.ljos", "app/Panel.ljos"] {
        let (status, _, err) = run(&dir, &["--root", "app", file]);
        assert_eq!(status, 0, "{file}: {err}");
    }
}

/// What `--migrate` keeps is what `--compat lower --compat-report-json`
/// says the lowered build kept, file for file and cause for cause: the
/// two are one pass, so a file reported kept is one migrate leaves as it
/// is, and one migrate writes is one the build lowered.
#[test]
fn what_migrate_keeps_is_what_the_lowered_build_reports_kept() {
    let dir = scratch("kept-report");
    write(&dir, "app/Main.qml", MAIN);
    write(&dir, "app/Button.qml", BUTTON);
    write(&dir, "app/Lone.qml", BUTTON);
    let (status, out, err) = migrate(&dir, &["app"]);
    assert_eq!(status, 0, "{out}{err}");
    let mut migrated: Vec<(String, String)> = out
        .lines()
        .filter_map(|line| {
            let (file, rest) = line.strip_prefix("kept ")?.split_once(':')?;
            // `<line>:<column>: <why>`
            let (_, why) = rest.split_once(": ")?;
            Some((file.trim_start_matches("app/").to_owned(), why.to_owned()))
        })
        .collect();
    migrated.sort();

    let mut reported: Vec<(String, String)> = Vec::new();
    for file in ["app/Main.qml", "app/Button.qml", "app/Lone.qml"] {
        let (status, _, said) = run(
            &dir,
            &[
                "--root",
                "app",
                "--compat",
                "lower",
                "--compat-report-json",
                file,
            ],
        );
        assert_eq!(status, 0, "{said}");
        let home = dir.join("app").canonicalize().expect("there");
        for line in said.lines().filter(|line| line.starts_with('{')) {
            let record: serde_json::Value =
                serde_json::from_str(line).unwrap_or_else(|e| panic!("{line}: {e}"));
            let path = Path::new(record["kept"].as_str().expect("a path"));
            let file = path.strip_prefix(&home).expect("in the project");
            let kept = (
                file.display().to_string(),
                record["cause"].as_str().expect("a cause").to_owned(),
            );
            if !reported.contains(&kept) {
                reported.push(kept);
            }
        }
    }
    reported.sort();
    assert_eq!(migrated.len(), 2, "{out}");
    assert_eq!(migrated, reported, "{out}");
    assert!(out.contains("would lower app/Lone.qml"), "{out}");
}

/// The rows of a constant `ListModel` are written as the module beside the
/// file the lowered text imports; one there already with other bytes is
/// never overwritten.
#[test]
fn a_rows_module_is_written_beside_the_file() {
    let dir = scratch("rows");
    write(&dir, "app/Main.qml", TABLE);
    let (status, out, err) = migrate(&dir, &["--write", "app"]);
    assert_eq!(status, 0, "{out}{err}");
    assert!(out.contains("wrote app/Main.rows.ts\n"), "{out}");
    let main = read(&dir, "app/Main.ljos");
    assert!(main.contains("Main.rows.ts"), "{main}");
    let (status, _, err) = run(&dir, &["--root", "app", "app/Main.ljos"]);
    assert_eq!(status, 0, "{err}");

    // Put back as it was: the module, the one it would write, stays and is
    // not written again.
    let rows = read(&dir, "app/Main.rows.ts");
    std::fs::remove_file(dir.join("app/Main.ljos")).expect("there");
    write(&dir, "app/Main.qml", TABLE);
    let (status, again, err) = migrate(&dir, &["--write", "app"]);
    assert_eq!(status, 0, "{again}{err}");
    assert_eq!(again, out.replace("wrote app/Main.rows.ts\n", ""));
    assert_eq!(read(&dir, "app/Main.ljos"), main);
    assert_eq!(read(&dir, "app/Main.rows.ts"), rows);
}

#[cfg(unix)]
#[test]
fn a_rows_module_it_cannot_read_is_not_overwritten() {
    let dir = scratch("rows-there");
    write(&dir, "app/Main.qml", TABLE);
    let not_text: &[u8] = &[0xff, 0xfe, 0x00, b'x'];
    std::fs::write(dir.join("app/Main.rows.ts"), not_text).expect("writable");
    let (status, out, err) = migrate(&dir, &["--write", "app"]);
    assert_eq!(status, 2, "{out}{err}");
    assert!(err.contains("app/Main.rows.ts: is there already"), "{err}");
    assert_eq!(
        std::fs::read(dir.join("app/Main.rows.ts")).expect("there"),
        not_text
    );
    assert_eq!(read(&dir, "app/Main.qml"), TABLE);
}

/// A module's file renamed `.ljos` is renamed in its `qmldir` too, and the
/// project that imports it still compiles.
#[test]
fn a_module_file_renamed_is_renamed_in_its_qmldir() {
    let dir = scratch("qmldir");
    write(
        &dir,
        "Main.qml",
        "import QtQuick\nimport Parts\nItem {\n    Card { color: \"blue\" }\n}\n",
    );
    write(&dir, "Parts/qmldir", "module Parts\nCard 1.0 Card.qml\n");
    write(&dir, "Parts/Card.qml", BUTTON);
    let (status, out, err) = migrate(&dir, &["--root", ".", "--write", "."]);
    assert_eq!(status, 0, "{out}{err}");
    assert!(out.ends_with("2 files, 2 lowered, 0 kept\n"), "{out}");
    assert_eq!(
        read(&dir, "Parts/qmldir"),
        "module Parts\nCard 1.0 Card.ljos\n"
    );
    assert!(dir.join("Parts/Card.ljos").exists());
    let (status, _, err) = run(&dir, &["--root", ".", "Main.ljos"]);
    assert_eq!(status, 0, "{err}");
}

#[cfg(unix)]
#[test]
fn a_file_it_cannot_write_is_status_2_and_the_rest_are_still_done() {
    use std::os::unix::fs::PermissionsExt;
    let dir = scratch("locked");
    write(&dir, "app/Swatch.qml", SWATCH);
    write(&dir, "locked/Lone.qml", BUTTON);
    let locked = dir.join("locked");
    std::fs::set_permissions(&locked, std::fs::Permissions::from_mode(0o555)).expect("chmod");
    std::fs::set_permissions(
        locked.join("Lone.qml"),
        std::fs::Permissions::from_mode(0o444),
    )
    .expect("chmod");
    let (status, out, err) = migrate(&dir, &["--write", "app", "locked"]);
    std::fs::set_permissions(&locked, std::fs::Permissions::from_mode(0o755)).expect("chmod");
    assert_eq!(status, 2, "{out}{err}");
    assert!(err.contains("locked/Lone.qml"), "{err}");
    assert!(dir.join("app/Swatch.ljos").exists(), "{out}{err}");
    assert_eq!(read(&dir, "locked/Lone.qml"), BUTTON);
    // The tally is of what was done: the file left as it was is not lowered.
    assert!(out.contains("lowered app/Swatch.qml"), "{out}");
    assert!(!out.contains("lowered locked/Lone.qml"), "{out}");
    assert!(out.ends_with("2 files, 1 lowered, 0 kept\n"), "{out}");
}

/// Files a pass decides together are written all or none: `Main` is lowered
/// against `Button` lowered (its `color` is `fill`), so where `Button`
/// cannot be written `Main` is left as it was too, rather than written to a
/// `Button` that stays Qt's.
#[cfg(unix)]
#[test]
fn files_decided_together_are_written_all_or_none() {
    use std::os::unix::fs::PermissionsExt;
    let dir = scratch("together");
    let main = "import QtQuick\nItem {\n    Button { color: \"blue\" }\n}\n";
    write(&dir, "app/Main.qml", main);
    write(&dir, "app/Button.qml", BUTTON);
    write(&dir, "app/Swatch.qml", SWATCH);
    let button = dir.join("app/Button.qml");
    std::fs::set_permissions(&button, std::fs::Permissions::from_mode(0o444)).expect("chmod");
    let (status, out, err) = migrate(&dir, &["--write", "app"]);
    assert_eq!(status, 2, "{out}{err}");
    assert!(
        err.contains("app/Button.qml: the file is read-only"),
        "{err}"
    );
    assert!(
        err.contains("app/Main.qml: not written, as app/Button.qml is lowered with it"),
        "{err}"
    );
    assert_eq!(read(&dir, "app/Button.qml"), BUTTON);
    assert_eq!(read(&dir, "app/Main.qml"), main);
    assert!(!dir.join("app/Main.ljos").exists(), "{out}");
    // A file decided alone is still written, and nothing staged is left.
    assert!(dir.join("app/Swatch.ljos").exists(), "{out}{err}");
    assert!(out.ends_with("3 files, 1 lowered, 0 kept\n"), "{out}");
    let left: Vec<_> = std::fs::read_dir(dir.join("app"))
        .expect("there")
        .filter_map(|entry| entry.ok()?.file_name().into_string().ok())
        .filter(|name| name.starts_with('.'))
        .collect();
    assert!(left.is_empty(), "{left:?}");
}

/// `--root` is where a rename looks for what names a file, as it is where
/// the pass looks for the project: a `CMakeLists.txt` above the directory
/// named still says the file's new name.
#[test]
fn a_rename_looks_below_the_root_given() {
    let dir = scratch("root");
    write(&dir, "app/Swatch.qml", SWATCH);
    let cmake = "qt_add_qml_module(app\n  QML_FILES app/Swatch.qml\n)\n";
    write(&dir, "CMakeLists.txt", cmake);
    let (status, out, err) = migrate(&dir.join("app"), &["--write", "--root", "..", "Swatch.qml"]);
    assert_eq!(status, 0, "{out}{err}");
    assert!(dir.join("app/Swatch.ljos").exists(), "{out}");
    assert_eq!(
        read(&dir, "CMakeLists.txt"),
        "qt_add_qml_module(app\n  QML_FILES app/Swatch.ljos\n)\n"
    );
}

/// A link where the rows module would go that leads nowhere is someone's
/// too: it is a clash, and is left a link.
#[cfg(unix)]
#[test]
fn a_rows_module_link_that_leads_nowhere_is_not_replaced() {
    let dir = scratch("rows-link");
    write(&dir, "app/Main.qml", TABLE);
    let link = dir.join("app/Main.rows.ts");
    std::os::unix::fs::symlink("nowhere.ts", &link).expect("linked");
    let (status, out, err) = migrate(&dir, &["--write", "app"]);
    assert_eq!(status, 2, "{out}{err}");
    assert!(err.contains("app/Main.rows.ts: is there already"), "{err}");
    assert!(
        link.symlink_metadata()
            .expect("there")
            .file_type()
            .is_symlink(),
        "{out}"
    );
    assert_eq!(read(&dir, "app/Main.qml"), TABLE);
}

/// A `.ljos` file is not written, so the Qt files it uses are not tied
/// through it: one that cannot be written keeps no other from being.
#[cfg(unix)]
#[test]
fn files_a_ljos_file_uses_are_not_written_together() {
    use std::os::unix::fs::PermissionsExt;
    let dir = scratch("through-ljos");
    write(
        &dir,
        "app/Main.ljos",
        "import QtQuick\nItem {\n    Button { }\n    Swatch { }\n}\n",
    );
    write(&dir, "app/Button.qml", BUTTON);
    write(&dir, "app/Swatch.qml", SWATCH);
    let button = dir.join("app/Button.qml");
    std::fs::set_permissions(&button, std::fs::Permissions::from_mode(0o444)).expect("chmod");
    let (status, out, err) = migrate(&dir, &["--write", "app"]);
    assert_eq!(status, 2, "{out}{err}");
    assert!(
        err.contains("app/Button.qml: the file is read-only"),
        "{err}"
    );
    assert!(!err.contains("not written"), "{err}");
    assert!(dir.join("app/Swatch.ljos").exists(), "{out}{err}");
    assert_eq!(read(&dir, "app/Button.qml"), BUTTON);
}

/// A root given through a link holds the files below where it leads: the
/// rename still finds what names the file there.
#[cfg(unix)]
#[test]
fn a_root_given_through_a_link_holds_the_files_below_it() {
    let dir = scratch("root-link");
    write(&dir, "real/app/Swatch.qml", SWATCH);
    let cmake = "qt_add_qml_module(app\n  QML_FILES app/Swatch.qml\n)\n";
    write(&dir, "real/CMakeLists.txt", cmake);
    let link = dir.join("link");
    std::os::unix::fs::symlink(dir.join("real"), &link).expect("linked");
    let root = link.to_str().expect("a path in UTF-8");
    let (status, out, err) = migrate(
        &dir.join("real/app"),
        &["--write", "--root", root, "Swatch.qml"],
    );
    assert_eq!(status, 0, "{out}{err}");
    assert!(dir.join("real/app/Swatch.ljos").exists(), "{out}{err}");
    assert_eq!(
        read(&dir, "real/CMakeLists.txt"),
        "qt_add_qml_module(app\n  QML_FILES app/Swatch.ljos\n)\n"
    );
}
