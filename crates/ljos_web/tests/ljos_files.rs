//! `.ljos` files (ljos-ui's docs/DIALECT.md §4.23): a file of Ljós's API
//! ends in `.ljos`, and everything that finds a project's `.qml` files finds
//! the `.ljos` files beside them. A `.ljos` file's type is its name without
//! the extension; `.qml` and `.ljos` files use each other by name; a
//! `qmldir` entry may name a `.ljos` file; of two files of one name the
//! `.ljos` one is read and the `.qml` one left out, as `ljos run` reads
//! them. Under `--compat lower` a `.ljos` file is read as written and the
//! project's `.qml` files are lowered around it.

use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    process::Command,
};

use ljos_web::{
    compat::{self, Compat},
    files::{Load, Memory},
    given::{Compiled, Request, Target, compile},
};

const BADGE: &str = r#"import Ljos.Ui

Item {
    property int count: 7
}
"#;

const QT_MAIN: &str = r#"import QtQuick

Item {
    width: 200
    height: 120
    Badge { id: badge }
    property int count: badge.count
}
"#;

const LJOS_MAIN: &str = r#"import Ljos.Ui

Item {
    width: 200
    height: 120
    Card { label: "kept" }
}
"#;

const CARD: &str = r#"import QtQuick

Rectangle {
    property string label
    width: 120
    height: 40
    radius: 6
    Text { anchors.centerIn: parent; text: parent.label }
}
"#;

fn project(files: &[(&str, &str)]) -> BTreeMap<String, String> {
    files
        .iter()
        .map(|(path, text)| (path.to_string(), text.to_string()))
        .collect()
}

fn compiled(files: &BTreeMap<String, String>, entry: &str, compat: Compat) -> Compiled {
    compile(&Request {
        files: files.clone(),
        entry: entry.to_string(),
        compat,
        ..Request::default()
    })
    .unwrap_or_else(|diagnostics| panic!("the page compiles: {diagnostics:?}"))
}

fn names(compiled: &Compiled) -> Vec<&str> {
    compiled
        .modules
        .iter()
        .map(|module| module.file.as_str())
        .collect()
}

fn code<'c>(compiled: &'c Compiled, file: &str) -> &'c str {
    &compiled
        .modules
        .iter()
        .find(|module| module.file == file)
        .unwrap_or_else(|| panic!("{file} is compiled: {:?}", names(compiled)))
        .code
}

fn links_to(compiled: &Compiled, from: &str, to: &str) -> bool {
    compiled
        .modules
        .iter()
        .filter(|module| module.file == from)
        .flat_map(|module| &module.links)
        .any(|link| link.target == Target::File(to.to_string()))
}

#[test]
fn a_ljos_file_is_a_type_of_its_directory() {
    let files = project(&[("Main.qml", QT_MAIN), ("Badge.ljos", BADGE)]);
    let page = compiled(&files, "Main.qml", Compat::Keep);
    assert_eq!(names(&page), ["Main.qml", "Badge.ljos"]);
    assert!(
        code(&page, "Main.qml").contains("\"./Badge.ljos\""),
        "the `.qml` file imports the `.ljos` one by its file:\n{}",
        code(&page, "Main.qml")
    );
}

#[test]
fn a_ljos_file_uses_a_qml_file_by_name() {
    let files = project(&[("Main.ljos", LJOS_MAIN), ("Card.qml", CARD)]);
    let page = compiled(&files, "Main.ljos", Compat::Keep);
    assert_eq!(names(&page), ["Main.ljos", "Card.qml"]);
    assert!(links_to(&page, "Main.ljos", "Card.qml"));
}

#[test]
fn a_directory_imported_by_path_gives_its_ljos_files() {
    let main = r#"import Ljos.Ui
import "parts"

Item {
    Badge { id: badge }
    property int count: badge.count
}
"#;
    let files = project(&[("Main.ljos", main), ("parts/Badge.ljos", BADGE)]);
    let page = compiled(&files, "Main.ljos", Compat::Keep);
    assert!(
        links_to(&page, "Main.ljos", "parts/Badge.ljos"),
        "{:?}",
        names(&page)
    );
}

#[test]
fn a_qmldir_entry_names_a_ljos_file() {
    let main = r#"import QtQuick
import Controls

Item {
    ToolButton { id: tool }
    property int count: tool.count
}
"#;
    let files = project(&[
        ("Main.qml", main),
        (
            "Controls/qmldir",
            "module Controls\nToolButton 1.0 ToolButton.ljos\n",
        ),
        ("Controls/ToolButton.ljos", BADGE),
    ]);
    let page = compiled(&files, "Main.qml", Compat::Keep);
    assert!(
        links_to(&page, "Main.qml", "Controls/ToolButton.ljos"),
        "{:?}",
        names(&page)
    );
}

#[test]
fn a_ljos_file_is_read_in_place_of_the_qml_file_of_its_name() {
    let files = project(&[
        ("Main.qml", QT_MAIN),
        ("Badge.ljos", BADGE),
        (
            "Badge.qml",
            "import QtQuick\nItem { property int count: 1 }\n",
        ),
    ]);
    let page = compiled(&files, "Main.qml", Compat::Keep);
    assert_eq!(names(&page), ["Main.qml", "Badge.ljos"]);
    assert!(
        page.warnings
            .iter()
            .any(|warning| warning.contains("Badge.qml")
                && warning.contains("`Badge.ljos` is read in its place")),
        "the `.qml` file left out is said: {:?}",
        page.warnings
    );
}

#[test]
fn a_mixed_project_is_lowered_with_its_ljos_files_read_as_written() {
    let files = project(&[
        ("Main.qml", QT_MAIN),
        ("Badge.ljos", BADGE),
        ("Card.qml", CARD),
    ]);
    let memory = Memory::new(files.iter().map(|(p, t)| (p.as_str(), t.as_str())));
    let load = Load {
        root: Some(PathBuf::from("/")),
        ..Load::new(&memory)
    };
    let done = compat::lower(&load, Path::new("/Main.qml"), &[], None);
    assert!(done.kept.is_empty(), "nothing kept: {:?}", done.kept);
    assert!(
        done.texts[Path::new("/Main.qml")].contains("import Ljos.Ui"),
        "the `.qml` file is lowered"
    );
    assert!(
        !done.texts.contains_key(Path::new("/Badge.ljos")),
        "a `.ljos` file is never written"
    );

    let kept = compiled(&files, "Main.qml", Compat::Keep);
    let lowered = compiled(&files, "Main.qml", Compat::Lower);
    assert_eq!(
        names(&kept),
        names(&lowered),
        "the same files make the page"
    );
    assert_eq!(
        code(&kept, "Badge.ljos"),
        code(&lowered, "Badge.ljos"),
        "the `.ljos` file compiles as it is written"
    );
    assert_ne!(code(&kept, "Main.qml"), code(&lowered, "Main.qml"));
}

#[test]
fn a_ljos_root_under_compat_lower_is_read_as_written_and_its_qml_lowered() {
    let files = project(&[("Main.ljos", LJOS_MAIN), ("Card.qml", CARD)]);
    let kept = compiled(&files, "Main.ljos", Compat::Keep);
    let lowered = compiled(&files, "Main.ljos", Compat::Lower);
    assert_eq!(names(&kept), names(&lowered));
    assert_eq!(code(&kept, "Main.ljos"), code(&lowered, "Main.ljos"));
    assert_ne!(
        code(&kept, "Card.qml"),
        code(&lowered, "Card.qml"),
        "the `.qml` file the root names is lowered"
    );
}

#[test]
fn a_module_of_ljos_files_is_the_projects_own_and_what_imports_it_is_lowered() {
    let main = r#"import QtQuick
import Parts

Item {
    Tool { id: tool }
    property int count: tool.count
}
"#;
    let files = project(&[
        ("Main.qml", main),
        ("Parts/qmldir", "module Parts\nTool 1.0 Tool.ljos\n"),
        ("Parts/Tool.ljos", BADGE),
    ]);
    let memory = Memory::new(files.iter().map(|(p, t)| (p.as_str(), t.as_str())));
    let load = Load {
        root: Some(PathBuf::from("/")),
        ..Load::new(&memory)
    };
    let done = compat::lower(&load, Path::new("/Main.qml"), &[], None);
    assert!(
        done.kept.is_empty(),
        "a module whose files are all `.ljos` is lowered already: {:?}",
        done.kept
    );
    assert!(done.texts[Path::new("/Main.qml")].contains("import Ljos.Ui"));
}

#[test]
fn qmlc_writes_a_ljos_file_beside_the_qml_ones_and_imports_it_by_its_name() {
    let dir = scratch("out-dir");
    std::fs::write(dir.join("Main.qml"), QT_MAIN).expect("writable");
    std::fs::write(dir.join("Badge.ljos"), BADGE).expect("writable");
    let out = dir.join("out");
    for file in ["Main.qml", "Badge.ljos"] {
        qmlc(
            &dir,
            &[
                "--out-dir",
                out.to_str().expect("UTF-8 path"),
                "--component-extension",
                ".qml.js",
            ],
            file,
        );
    }
    let main = std::fs::read_to_string(out.join("Main.qml.js")).expect("Main.qml.js written");
    assert!(
        main.contains("\"./Badge.ljos.js\""),
        "a `.ljos` file's output is named as its file is:\n{main}"
    );
    assert!(out.join("Badge.ljos.js").is_file(), "Badge.ljos.js written");
}

#[test]
fn qmlc_under_compat_lower_lowers_a_mixed_project_and_keeps_its_ljos_files() {
    let dir = scratch("mixed");
    std::fs::write(dir.join("Main.qml"), QT_MAIN).expect("writable");
    std::fs::write(dir.join("Badge.ljos"), BADGE).expect("writable");
    let keep = qmlc(&dir, &[], "Badge.ljos");
    let lower = qmlc(&dir, &["--compat", "lower"], "Badge.ljos");
    assert_eq!(keep, lower, "a `.ljos` file compiles as it is written");
    assert_ne!(
        qmlc(&dir, &[], "Main.qml"),
        qmlc(&dir, &["--compat", "lower"], "Main.qml"),
        "the `.qml` file beside it is lowered"
    );
}

fn scratch(name: &str) -> PathBuf {
    let dir = Path::new(env!("CARGO_TARGET_TMPDIR"))
        .join("ljos-files")
        .join(name);
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("scratch directory");
    dir
}

fn qmlc(dir: &Path, args: &[&str], file: &str) -> String {
    let output = Command::new(env!("CARGO_BIN_EXE_qmlc"))
        .args(["--root", dir.to_str().expect("UTF-8 path")])
        .args(args)
        .arg(dir.join(file))
        .env_remove("QML_IMPORT_PATH")
        .env("QT_INSTALL_QML", dir.join("no-qt-here"))
        .output()
        .expect("qmlc runs");
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8(output.stdout).expect("UTF-8 output")
}
