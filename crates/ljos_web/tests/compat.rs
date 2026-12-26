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
/// name, whose types the pass would have to follow through it. It binds
/// `color`, which Ljós's `Rectangle` names `fill`, on that module's `Card`,
/// so the pass keeps the card with it: a kept file keeps only the files it
/// binds a renamed name on (ljos-ui's qml_compat).
const NAMED_MAIN: &str = r#"import QtQuick
import Parts as P

Rectangle {
    width: 200
    height: 120
    color: "steelblue"
    P.Card { anchors.centerIn: parent; label: "kept"; color: "white" }
}
"#;

/// [`NAMED_MAIN`] binding nothing on its card that Ljós renames.
const NAMED_PLAIN_MAIN: &str = r#"import QtQuick
import Parts as P

Rectangle {
    width: 200
    height: 120
    color: "steelblue"
    P.Card { anchors.centerIn: parent; label: "lowered" }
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

/// Qt's styles by name are lowered to Ljós's look of the same name.
#[test]
fn a_page_of_qt_controls_in_the_material_style_is_lowered_to_ljos_material() {
    let files = project(&[("Main.qml", CONTROLS_MAIN)]);
    let done = lowered_styled(&files, "Main.qml", Some("Material"));
    assert!(done.kept.is_empty(), "nothing kept: {:?}", done.kept);
    let text = &done.texts[Path::new("/Main.qml")];
    assert!(text.contains("import Ljos.Controls.Material"), "{text}");
    assert!(!text.contains("import QtQuick.Controls"), "{text}");
    assert_ne!(
        styled_page(&files, Compat::Keep, Some("Material")),
        styled_page(&files, Compat::Lower, Some("Material")),
        "compiled from the lowered text"
    );
}

/// A style Ljós has no look of keeps the file.
#[test]
fn a_page_of_qt_controls_in_another_style_runs_as_written() {
    let files = project(&[("Main.qml", CONTROLS_MAIN)]);
    let done = lowered_styled(&files, "Main.qml", Some("Imagine"));
    assert!(
        done.texts.is_empty(),
        "nothing lowered: {:?}",
        done.texts.keys()
    );
    let [(path, why)] = done.kept.as_slice() else {
        panic!("the page is kept: {:?}", done.kept);
    };
    assert_eq!(path, Path::new("/Main.qml"));
    assert!(why.contains("Imagine style"), "{why}");
    assert_eq!(
        styled_page(&files, Compat::Keep, Some("Imagine")),
        styled_page(&files, Compat::Lower, Some("Imagine")),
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
    assert_ne!(keep, lower("Material"), "Material's are lowered");
    assert!(
        lower("Material").contains("ljos-web/Ljos/Controls/Material"),
        "to Ljós's Material look"
    );
    assert_eq!(keep, lower("Imagine"), "Imagine's are compiled as written");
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

/// A kept page that binds nothing Ljós renames on the module it names under
/// a name keeps that module's files lowered, as `ljos migrate` writes them.
#[test]
fn a_group_a_kept_page_binds_nothing_renamed_on_is_lowered() {
    let files = project(&[
        ("Main.qml", NAMED_PLAIN_MAIN),
        ("Parts/qmldir", PARTS),
        ("Parts/Card.qml", CARD),
    ]);
    let done = lowered(&files, "Main.qml");
    let kept: Vec<&Path> = done.kept.iter().map(|(path, _)| path.as_path()).collect();
    assert_eq!(kept, [Path::new("/Main.qml")]);
    assert!(
        done.texts.contains_key(Path::new("/Parts/Card.qml")),
        "{:?}",
        done.texts.keys()
    );
    let compiled = compile(&Request {
        files,
        entry: "Main.qml".to_string(),
        compat: Compat::Lower,
        ..Request::default()
    })
    .expect("the page compiles");
    let kept: Vec<&str> = compiled
        .kept
        .iter()
        .map(|(file, _)| file.as_str())
        .collect();
    assert_eq!(kept, ["Main.qml"]);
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

/// A page whose entry is Ljós's API, of Qt QML files: a badge the pass
/// lowers alone, and a panel that names a module of the project under a
/// name, which the pass keeps with that module.
const LJOS_MAIN: &str = r#"import QtQuick

Rectangle {
    width: 200
    height: 120
    Column {
        Badge { label: "lowered" }
        Panel { }
    }
}
"#;

const PANEL: &str = r#"import QtQuick
import Parts as P

Rectangle {
    width: 120
    height: 40
    P.Card { label: "kept"; color: "white" }
}
"#;

fn ljos_entry_project() -> BTreeMap<String, String> {
    project(&[
        ("Main.ljos", LJOS_MAIN),
        ("Badge.qml", CARD),
        ("Panel.qml", PANEL),
        ("Parts/qmldir", PARTS),
        ("Parts/Card.qml", CARD),
    ])
}

/// A `.ljos` entry is compiled as it is written, but the `.qml` files of
/// its project are lowered around it, and what the pass kept of them is
/// said, on a page as `qmlc` says it on a disk.
#[test]
fn a_ljos_entry_has_its_qt_files_lowered_and_says_which_were_kept() {
    let files = ljos_entry_project();
    let request = |compat| Request {
        files: files.clone(),
        entry: "Main.ljos".to_string(),
        compat,
        ..Request::default()
    };
    let lower = compile(&request(Compat::Lower)).expect("the page compiles");
    let kept: Vec<&str> = lower.kept.iter().map(|(file, _)| file.as_str()).collect();
    assert_eq!(kept, ["Panel.qml", "Parts/Card.qml"]);
    assert!(lower.kept.iter().all(|(_, cause)| !cause.is_empty()));
    assert!(
        lower.kept.iter().all(|(_, cause)| !cause.contains("Main")),
        "the entry is no file of Qt's that keeps what it uses: {:?}",
        lower.kept
    );
    let keep = compile(&request(Compat::Keep)).expect("the page compiles");
    assert!(keep.kept.is_empty(), "keep keeps nothing for a cause");
    let code = |compiled: &ljos_web::given::Compiled, file: &str| {
        compiled
            .modules
            .iter()
            .find(|module| module.file == file)
            .unwrap_or_else(|| panic!("{file} is a module of the page"))
            .code
            .clone()
    };
    assert_eq!(
        code(&keep, "Main.ljos"),
        code(&lower, "Main.ljos"),
        "the `.ljos` entry is compiled as it is written"
    );
    assert_ne!(
        code(&keep, "Badge.qml"),
        code(&lower, "Badge.qml"),
        "the badge it names is lowered"
    );
    assert_eq!(
        code(&keep, "Panel.qml"),
        code(&lower, "Panel.qml"),
        "the panel is kept as it is written"
    );

    let dir = scratch("ljos-entry");
    for (path, text) in &files {
        let path = dir.join(path);
        std::fs::create_dir_all(path.parent().expect("in the project")).expect("writable");
        std::fs::write(path, text).expect("writable");
    }
    let said = report(&dir, "Main.ljos");
    let home = dir.canonicalize().expect("there");
    let reported: Vec<&str> = said
        .lines()
        .filter(|line| line.starts_with("kept "))
        .collect();
    assert_eq!(reported.len(), 2, "{said}");
    for file in ["Panel.qml", "Parts/Card.qml"] {
        let line = format!("kept {}: ", home.join(file).display());
        assert!(
            reported.iter().any(|said| said.starts_with(&line)),
            "{said}"
        );
    }
}

/// What the pass kept, for a program to read: one JSON object a line, so a
/// path with `: ` in it is read whole, as the human line could not be.
#[test]
fn qmlc_reports_what_it_kept_as_json_for_a_program() {
    let dir = scratch("demo: old");
    std::fs::create_dir_all(dir.join("Parts")).expect("writable");
    std::fs::write(dir.join("Main.qml"), NAMED_MAIN).expect("writable");
    std::fs::write(dir.join("Parts/qmldir"), PARTS).expect("writable");
    std::fs::write(dir.join("Parts/Card.qml"), CARD).expect("writable");
    let output = Command::new(env!("CARGO_BIN_EXE_qmlc"))
        .arg("--root")
        .arg(&dir)
        .args(["--compat", "lower", "--compat-report-json"])
        .arg(dir.join("Main.qml"))
        .env_remove("QML_IMPORT_PATH")
        .env("QT_INSTALL_QML", dir.join("no-qt-here"))
        .output()
        .expect("qmlc runs");
    let said = String::from_utf8_lossy(&output.stderr);
    assert!(output.status.success(), "{said}");
    let records: Vec<serde_json::Value> = said
        .lines()
        .filter(|line| line.starts_with('{'))
        .map(|line| serde_json::from_str(line).unwrap_or_else(|e| panic!("{line}: {e}")))
        .collect();
    let home = dir.canonicalize().expect("there");
    let files: Vec<&str> = records
        .iter()
        .map(|record| record["kept"].as_str().expect("a path"))
        .collect();
    let expected: Vec<String> = ["Main.qml", "Parts/Card.qml"]
        .iter()
        .map(|file| home.join(file).display().to_string())
        .collect();
    assert_eq!(files, expected, "{said}");
    assert!(
        records
            .iter()
            .all(|record| !record["cause"].as_str().expect("a cause").is_empty())
    );
    assert!(
        !said.lines().any(|line| line.starts_with("kept ")),
        "the human line is for a person, asked with --compat-report:\n{said}"
    );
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

#[test]
fn an_animation_given_to_a_handler_runs_under_lower_as_under_keep() {
    // A lowered file is still the Qt file it was: its animation has another
    // class there (`Ljos.Ui`'s), and starts all the same.
    let files = project(&[(
        "Main.qml",
        "import QtQuick\n\nItem {\n    id: root\n    signal go\n    onGo: NumberAnimation { target: root; property: \"x\"; to: 9 }\n}\n",
    )]);
    let done = lowered(&files, "Main.qml");
    assert!(done.kept.is_empty(), "nothing kept: {:?}", done.kept);
    for compat in [Compat::Keep, Compat::Lower] {
        let modules = page(&files, "Main.qml", compat);
        assert!(modules[0].1.contains("$starts("), "{}", modules[0].1);
    }
}

/// A page whose handler is given `object`, on a line the pass shortens
/// before it (`qsTr("one")`) and writes lines above.
fn given_in_a_handler(object: &str) -> String {
    format!(
        "import QtQuick 2.15\n\nItem {{\n    id: panel\n    Item {{ property string text: qsTr(\"one\"); signal go; onGo: {object} }}\n}}\n"
    )
}

/// Where `what` starts in `text`: its line and column, from one.
fn at(text: &str, what: &str) -> (usize, usize) {
    let start = text.find(what).expect("in the text");
    let before = &text[..start];
    let line = before.matches('\n').count() + 1;
    let column = before.chars().rev().take_while(|c| *c != '\n').count() + 1;
    (line, column)
}

/// What is said of a file is said of the one a person has open, not of the
/// text the pass made of it, which is on no disk.
#[test]
fn what_is_wrong_in_a_lowered_file_is_said_where_it_is_written() {
    let warned =
        given_in_a_handler("NumberAnimation { id: slide; target: panel; property: \"x\"; to: 9 }");
    let failing = given_in_a_handler("Item { }");
    for text in [&warned, &failing] {
        let done = lowered(&project(&[("Main.qml", text)]), "Main.qml");
        let made = &done.texts[Path::new("/Main.qml")];
        assert!(!made.contains("qsTr("), "the line is another:\n{made}");
    }

    let compiled = |text: &str, compat| {
        compile(&Request {
            files: project(&[("Main.qml", text)]),
            entry: "Main.qml".to_string(),
            compat,
            ..Request::default()
        })
    };
    let (line, column) = at(&warned, "NumberAnimation");
    let keep = compiled(&warned, Compat::Keep).expect("the page compiles");
    let lower = compiled(&warned, Compat::Lower).expect("the page compiles");
    assert_eq!(lower.warnings, keep.warnings);
    let [said] = lower.warnings.as_slice() else {
        panic!("one warning: {:?}", lower.warnings);
    };
    assert!(
        said.starts_with(&format!("Main.qml:{line}:{column}: ")),
        "{said}"
    );

    let (line, column) = at(&failing, "onGo");
    let keep = compiled(&failing, Compat::Keep).expect_err("it does not compile");
    let lower = compiled(&failing, Compat::Lower).expect_err("it does not compile");
    assert_eq!(lower, keep, "from its start to its end");
    assert_eq!(
        (lower[0].line, lower[0].column),
        (Some(line), Some(column)),
        "{lower:?}"
    );

    let dir = scratch("places");
    std::fs::write(dir.join("Warned.qml"), &warned).expect("writable");
    std::fs::write(dir.join("Failing.qml"), &failing).expect("writable");
    for file in ["Warned.qml", "Failing.qml"] {
        let said = |compat: &str| {
            let output = Command::new(env!("CARGO_BIN_EXE_qmlc"))
                .current_dir(&dir)
                .args(["--root", ".", "--compat", compat, file])
                .env_remove("QML_IMPORT_PATH")
                .env("QT_INSTALL_QML", dir.join("no-qt-here"))
                .output()
                .expect("qmlc runs");
            String::from_utf8(output.stderr).expect("UTF-8 output")
        };
        assert!(said("keep").contains(&format!("{file}:5:")), "{file}");
        assert_eq!(said("lower"), said("keep"), "{file}");
    }
}

/// A place the pass wrote itself is said where what it wrote it for is: an
/// import of a module the page has not, at the import Qt's file has.
#[test]
fn a_module_a_lowered_page_is_not_given_is_said_at_the_import_it_came_of() {
    let text = "// a card\nimport QtQuick 2.15\n\nRectangle { color: \"red\" }\n";
    let missing = compile(&Request {
        files: project(&[("Main.qml", text)]),
        entry: "Main.qml".to_string(),
        compat: Compat::Lower,
        modules: Some(
            ["solid-js", "ljos-web/object"]
                .map(str::to_string)
                .into_iter()
                .collect(),
        ),
        ..Request::default()
    })
    .expect_err("the page has no Ljos.Ui");
    let ui = missing
        .iter()
        .find(|diagnostic| diagnostic.message.contains("\"Ljos.Ui\""))
        .unwrap_or_else(|| panic!("{missing:?}"));
    let import = "import QtQuick 2.15";
    assert_eq!((ui.line, ui.column), (Some(2), Some(1)), "{ui:?}");
    assert_eq!(
        (ui.end_line, ui.end_column),
        (Some(2), Some(import.len() + 1)),
        "{ui:?}"
    );
}
