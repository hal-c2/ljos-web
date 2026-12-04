//! `--compat lower` (docs/LJOS_WEB.md A35): a project's Qt QML lowered to
//! Ljós's API by `qml_compat`'s pass before it compiles, as `ljos run
//! --compat lower` lowers it, each file with the files it names or none of
//! them. Whether the lowered page then runs the same as the kept one is
//! `site-tests/compat.spec.js`'s to show, in a browser on both kernels.

use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    process::Command,
};

use ljos_web::{
    compat::{self, Compat},
    files::{Load, Memory},
    given::{Request, compile},
};

const MAIN: &str = r#"import QtQuick

Rectangle {
    width: 200
    height: 120
    color: "steelblue"
    Card { anchors.centerIn: parent; label: "lowered" }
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

/// A page the pass cannot lower: it names a module of the project under a
/// name, whose types the pass would have to follow through it.
const NAMED_MAIN: &str = r#"import QtQuick
import Parts as P

Rectangle {
    width: 200
    height: 120
    color: "steelblue"
    P.Card { anchors.centerIn: parent; label: "kept" }
}
"#;

const PARTS: &str = "module Parts\nCard 1.0 Card.qml\n";

/// A page of Qt's controls: what `import QtQuick.Controls` is depends on
/// the style the program starts with, which the pass is told (`--style`).
const CONTROLS_MAIN: &str = r#"import QtQuick
import QtQuick.Controls

Column {
    id: page
    property int taps: 0
    spacing: 12
    Button { text: "Tap"; onClicked: page.taps += 1 }
    CheckBox { text: "Check" }
    Label { text: "taps " + page.taps }
}
"#;

fn project(files: &[(&str, &str)]) -> BTreeMap<String, String> {
    files
        .iter()
        .map(|(path, text)| (path.to_string(), text.to_string()))
        .collect()
}

fn lowered(files: &BTreeMap<String, String>, entry: &str) -> compat::Lowered {
    lowered_styled(files, entry, None)
}

fn page(files: &BTreeMap<String, String>, entry: &str, compat: Compat) -> Vec<(String, String)> {
    let compiled = compile(&Request {
        files: files.clone(),
        entry: entry.to_string(),
        compat,
        ..Request::default()
    })
    .unwrap_or_else(|diagnostics| panic!("the page compiles: {diagnostics:?}"));
    compiled
        .modules
        .into_iter()
        .map(|module| (module.file, module.code))
        .collect()
}

#[test]
fn a_qt_file_under_compat_lower_is_lowered_with_the_files_it_names() {
    let files = project(&[("Main.qml", MAIN), ("Card.qml", CARD)]);
    let done = lowered(&files, "Main.qml");
    assert!(done.kept.is_empty(), "nothing kept: {:?}", done.kept);
    for file in ["/Main.qml", "/Card.qml"] {
        let text = &done.texts[Path::new(file)];
        assert!(
            text.contains("import Ljos.Ui"),
            "{file} is in Ljós's API:\n{text}"
        );
        assert!(
            text.contains("pragma Scripts: JavaScript"),
            "{file} keeps its scripts JavaScript:\n{text}"
        );
        assert!(!text.contains("import QtQuick"), "{file}:\n{text}");
    }
}

#[test]
fn a_lowered_page_compiles_from_the_lowered_texts() {
    let files = project(&[("Main.qml", MAIN), ("Card.qml", CARD)]);
    let kept = page(&files, "Main.qml", Compat::Keep);
    let lower = page(&files, "Main.qml", Compat::Lower);
    let names = |modules: &[(String, String)]| -> Vec<String> {
        modules.iter().map(|(file, _)| file.clone()).collect()
    };
    assert_eq!(names(&kept), names(&lower), "the same files make the page");
    assert_ne!(
        kept, lower,
        "the lowered page is compiled from the lowered texts"
    );
}

fn lowered_styled(
    files: &BTreeMap<String, String>,
    entry: &str,
    style: Option<&str>,
) -> compat::Lowered {
    let memory = Memory::new(files.iter().map(|(p, t)| (p.as_str(), t.as_str())));
    let load = Load {
        root: Some(PathBuf::from("/")),
        ..Load::new(&memory)
    };
    compat::lower(&load, &Path::new("/").join(entry), &[], style)
}

fn styled_page(
    files: &BTreeMap<String, String>,
    compat: Compat,
    style: Option<&str>,
) -> Vec<(String, String)> {
    let compiled = compile(&Request {
        files: files.clone(),
        entry: "Main.qml".to_string(),
        compat,
        style: style.map(str::to_owned),
        ..Request::default()
    })
    .unwrap_or_else(|diagnostics| panic!("the page compiles: {diagnostics:?}"));
    compiled
        .modules
        .into_iter()
        .map(|module| (module.file, module.code))
        .collect()
}

#[test]
fn a_page_of_qt_controls_is_lowered_to_ljos_basic_controls_where_the_style_is_basic() {
    let files = project(&[("Main.qml", CONTROLS_MAIN)]);
    // No style named is Qt's default, Basic, as it is where none is set.
    for style in [None, Some("Basic")] {
        let done = lowered_styled(&files, "Main.qml", style);
        assert!(
            done.kept.is_empty(),
            "{style:?}: nothing kept: {:?}",
            done.kept
        );
        let text = &done.texts[Path::new("/Main.qml")];
        assert!(
            text.contains("import Ljos.Controls.Basic"),
            "{style:?}: the controls are Ljós's Basic ones:\n{text}"
        );
        assert!(
            !text.contains("import QtQuick.Controls"),
            "{style:?}:\n{text}"
        );
        let kept = styled_page(&files, Compat::Keep, style);
        let lower = styled_page(&files, Compat::Lower, style);
        assert_ne!(kept, lower, "{style:?}: compiled from the lowered text");
    }
}

#[test]
fn a_page_of_qt_controls_in_another_style_runs_as_written() {
    let files = project(&[("Main.qml", CONTROLS_MAIN)]);
    let done = lowered_styled(&files, "Main.qml", Some("Material"));
    assert!(
        done.texts.is_empty(),
        "nothing lowered: {:?}",
        done.texts.keys()
    );
    let [(path, why)] = done.kept.as_slice() else {
        panic!("the page is kept: {:?}", done.kept);
    };
    assert_eq!(path, Path::new("/Main.qml"));
    assert!(why.contains("Material style"), "{why}");
    assert_eq!(
        styled_page(&files, Compat::Keep, Some("Material")),
        styled_page(&files, Compat::Lower, Some("Material")),
        "the page is what keep compiles"
    );
}

#[test]
fn qmlc_tells_the_pass_the_style_it_is_given() {
    let dir = scratch("style");
    std::fs::write(dir.join("Main.qml"), CONTROLS_MAIN).expect("writable");
    let keep = qmlc(&dir, &[], "Main.qml");
    let lower = |style: &str| qmlc(&dir, &["--compat", "lower", "--style", style], "Main.qml");
    assert_ne!(keep, lower("Basic"), "Basic's controls are lowered");
    assert_eq!(
        keep,
        lower("Material"),
        "Material's are compiled as written"
    );
    assert_eq!(
        lower("Basic"),
        qmlc(&dir, &["--compat", "lower"], "Main.qml"),
        "Basic is the style where none is named"
    );
}

#[test]
fn a_group_the_pass_cannot_lower_runs_as_written() {
    let files = project(&[
        ("Main.qml", NAMED_MAIN),
        ("Parts/qmldir", PARTS),
        ("Parts/Card.qml", CARD),
    ]);
    let done = lowered(&files, "Main.qml");
    assert!(
        done.texts.is_empty(),
        "nothing lowered: {:?}",
        done.texts.keys()
    );
    let kept: Vec<&Path> = done.kept.iter().map(|(path, _)| path.as_path()).collect();
    assert!(kept.contains(&Path::new("/Main.qml")), "{kept:?}");
    assert!(kept.contains(&Path::new("/Parts/Card.qml")), "{kept:?}");
    assert_eq!(
        page(&files, "Main.qml", Compat::Keep),
        page(&files, "Main.qml", Compat::Lower),
        "the page is what keep compiles"
    );
}

/// A page compiled under lower says which of its files the pass kept and
/// why, by their paths in the project, as `qmlc --compat-report` says it on
/// a disk: a build cannot otherwise tell a lowered page from a kept one.
#[test]
fn a_page_compiled_under_lower_says_which_files_were_kept_and_why() {
    let files = project(&[
        ("Main.qml", NAMED_MAIN),
        ("Parts/qmldir", PARTS),
        ("Parts/Card.qml", CARD),
    ]);
    let request = |compat| Request {
        files: files.clone(),
        entry: "Main.qml".to_string(),
        compat,
        ..Request::default()
    };
    let compiled = compile(&request(Compat::Lower)).expect("the page compiles");
    let kept: Vec<&str> = compiled
        .kept
        .iter()
        .map(|(file, _)| file.as_str())
        .collect();
    assert_eq!(kept, ["Main.qml", "Parts/Card.qml"]);
    let causes = lowered(&files, "Main.qml").kept;
    for ((file, cause), (path, said)) in compiled.kept.iter().zip(&causes) {
        assert_eq!(Path::new("/").join(file), *path);
        assert_eq!(cause, said, "the cause is the pass's own");
    }
    let lowered_whole = project(&[("Main.qml", MAIN), ("Card.qml", CARD)]);
    let compiled = compile(&Request {
        files: lowered_whole,
        ..request(Compat::Lower)
    })
    .expect("the page compiles");
    assert!(compiled.kept.is_empty(), "a lowered group is not reported");
    let compiled = compile(&request(Compat::Keep)).expect("the page compiles");
    assert!(
        compiled.kept.is_empty(),
        "keep lowers nothing, and keeps nothing for a cause"
    );
}

/// An import directory (`-I`) inside the project is where the project keeps
/// its own modules: their files, and an entry there, are the project's to
/// lower. Qt's, a stand-in's or a dump's are read, never lowered.
#[test]
fn a_file_in_an_import_directory_of_the_project_is_lowered() {
    let files = project(&[("src/Main.qml", MAIN), ("src/Card.qml", CARD)]);
    let memory = Memory::new(files.iter().map(|(p, t)| (p.as_str(), t.as_str())));
    let load = Load {
        root: Some(PathBuf::from("/")),
        imports: vec![PathBuf::from("/src")],
        ..Load::new(&memory)
    };
    let done = compat::lower(&load, Path::new("/src/Main.qml"), &[], None);
    assert!(done.kept.is_empty(), "nothing kept: {:?}", done.kept);
    for file in ["/src/Main.qml", "/src/Card.qml"] {
        let text = done
            .texts
            .get(Path::new(file))
            .unwrap_or_else(|| panic!("{file} is lowered: {:?}", done.texts.keys()));
        assert!(text.contains("import Ljos.Ui"), "{file}:\n{text}");
    }
}

#[test]
fn a_ljos_file_is_never_lowered() {
    let dir = scratch("ljos-file");
    std::fs::write(dir.join("Main.ljos"), MAIN).expect("writable");
    std::fs::write(dir.join("Card.qml"), CARD).expect("writable");
    let keep = qmlc(&dir, &[], "Main.ljos");
    let lower = qmlc(&dir, &["--compat", "lower"], "Main.ljos");
    assert_eq!(keep, lower, "a `.ljos` file compiles as it is written");
}

#[test]
fn qmlc_lowers_a_qt_file_under_compat_lower() {
    let dir = scratch("qmlc");
    std::fs::write(dir.join("Main.qml"), MAIN).expect("writable");
    std::fs::write(dir.join("Card.qml"), CARD).expect("writable");
    let keep = qmlc(&dir, &[], "Main.qml");
    let said = qmlc(&dir, &["--compat", "keep"], "Main.qml");
    let lower = qmlc(&dir, &["--compat", "lower"], "Main.qml");
    assert_eq!(keep, said, "keep is the default");
    assert_ne!(keep, lower, "lower compiles the lowered text");
}

#[test]
fn qmlc_lowers_a_file_named_from_where_it_runs() {
    let dir = scratch("relative");
    std::fs::write(dir.join("Main.qml"), MAIN).expect("writable");
    std::fs::write(dir.join("Card.qml"), CARD).expect("writable");
    let run = |compat: &str| {
        let output = Command::new(env!("CARGO_BIN_EXE_qmlc"))
            .current_dir(&dir)
            .args(["--root", ".", "--compat", compat, "Main.qml"])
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
    };
    assert_ne!(
        run("keep"),
        run("lower"),
        "`./Main.qml` is lowered as its full path is"
    );
}

#[test]
fn qmlc_says_which_files_it_kept_and_why() {
    let dir = scratch("report");
    std::fs::create_dir_all(dir.join("Parts")).expect("writable");
    std::fs::write(dir.join("Main.qml"), NAMED_MAIN).expect("writable");
    std::fs::write(dir.join("Parts/qmldir"), PARTS).expect("writable");
    std::fs::write(dir.join("Parts/Card.qml"), CARD).expect("writable");
    let said = report(&dir, "Main.qml");
    let main = dir.canonicalize().expect("there").join("Main.qml");
    assert!(
        said.lines()
            .any(|line| line.starts_with(&format!("kept {}: ", main.display()))),
        "{said}"
    );
    std::fs::write(dir.join("Main.qml"), MAIN).expect("writable");
    std::fs::write(dir.join("Card.qml"), CARD).expect("writable");
    assert!(
        !report(&dir, "Main.qml").contains("kept "),
        "a lowered group is not reported"
    );
}

/// What `qmlc --compat lower --compat-report` says on stderr of `file`.
fn report(dir: &Path, file: &str) -> String {
    let output = Command::new(env!("CARGO_BIN_EXE_qmlc"))
        .arg("--root")
        .arg(dir)
        .args(["--compat", "lower", "--compat-report"])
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
    String::from_utf8(output.stderr).expect("UTF-8 output")
}

#[test]
fn compat_is_keep_or_lower() {
    assert_eq!("keep".parse::<Compat>(), Ok(Compat::Keep));
    assert_eq!("lower".parse::<Compat>(), Ok(Compat::Lower));
    assert!("migrate".parse::<Compat>().is_err());
    assert_eq!(Compat::default(), Compat::Keep);
}

/// A directory of the test's own under the target directory.
fn scratch(name: &str) -> PathBuf {
    let dir = Path::new(env!("CARGO_TARGET_TMPDIR"))
        .join("compat")
        .join(name);
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("scratch directory");
    dir
}

/// What `qmlc --root DIR ARGS FILE` prints, with no Qt installed.
fn qmlc(dir: &Path, args: &[&str], file: &str) -> String {
    let output = Command::new(env!("CARGO_BIN_EXE_qmlc"))
        .arg("--root")
        .arg(dir)
        .args(args)
        .arg(dir.join(file))
        .env_remove("QML_IMPORT_PATH")
        .env("QT_INSTALL_QML", dir.join("no-qt-here"))
        .output()
        .expect("qmlc runs");
    assert!(
        output.status.success(),
        "qmlc {args:?} {file} failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8(output.stdout).expect("UTF-8 output")
}
