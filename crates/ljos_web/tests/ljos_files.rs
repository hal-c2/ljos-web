//! `.ljos` files (ljos-ui's docs/DIALECT.md §4.23): a file of Ljós's API
//! ends in `.ljos`, and everything that finds a project's `.qml` files finds
//! the `.ljos` files beside them. A `.ljos` file's type is its name without
//! the extension; `.qml` and `.ljos` files use each other by name; a
//! `qmldir` entry may name a `.ljos` file; of two files of one name the
//! `.ljos` one is read and the `.qml` one left out, as `ljos run` reads
//! them. Under `--compat lower` a `.ljos` file is read as written and the
//! project's `.qml` files are lowered around it.

use std::{
    collections::{BTreeMap, BTreeSet},
    path::{Path, PathBuf},
    process::Command,
};

use ljos_web::{
    Project,
    compat::{self, Compat},
    files::{Files, Load, Memory},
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

/// A `.ljos` file sees the prelude (ljos-ui's docs/DIALECT.md §4.24):
/// `Column` and `Row` are `Ljos.Layout`'s, which it never imports.
const STACKED: &str = r#"import Ljos.Ui

Item {
    Column {
        Row { Rectangle { width: 10; height: 10 } }
    }
}
"#;

#[test]
fn a_ljos_file_sees_the_prelude_it_does_not_import() {
    let files = project(&[("Main.ljos", STACKED)]);
    compiled(&files, "Main.ljos", Compat::Keep);
}

#[test]
fn a_ljos_file_that_imports_nothing_sees_the_prelude() {
    let bare = STACKED.trim_start_matches("import Ljos.Ui\n");
    let files = project(&[("Main.ljos", bare)]);
    compiled(&files, "Main.ljos", Compat::Keep);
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
fn a_qmldir_entry_naming_a_qml_file_reads_the_ljos_file_of_its_name() {
    let main = r#"import QtQuick
import Controls

Item {
    Tool { id: tool }
    Plain { id: plain }
    property int count: tool.count + plain.count
}
"#;
    let files = project(&[
        ("Main.qml", main),
        (
            "Controls/qmldir",
            "module Controls\nTool 1.0 Badge.qml\nPlain 1.0 Plain.qml\n",
        ),
        ("Controls/Badge.ljos", BADGE),
        (
            "Controls/Badge.qml",
            "import QtQuick\nItem { property int count: 1 }\n",
        ),
        (
            "Controls/Plain.qml",
            "import QtQuick\nItem { property int count: 2 }\n",
        ),
    ]);
    let page = compiled(&files, "Main.qml", Compat::Keep);
    assert!(
        links_to(&page, "Main.qml", "Controls/Badge.ljos"),
        "the type the entry declares is the `.ljos` file's: {:?}",
        names(&page)
    );
    assert!(
        !names(&page).contains(&"Controls/Badge.qml"),
        "{:?}",
        names(&page)
    );
    assert!(
        links_to(&page, "Main.qml", "Controls/Plain.qml"),
        "an entry with no `.ljos` file of its name keeps its `.qml` one: {:?}",
        names(&page)
    );
    assert_eq!(
        said_left_out(&page.warnings, "Controls/Badge.qml", "Badge.ljos").len(),
        1,
        "the `.qml` file left out is said once: {:?}",
        page.warnings
    );
}

/// Files of which some are listed but cannot be read, as one removed
/// after its directory was listed.
struct Unreadable {
    memory: Memory,
    unreadable: BTreeSet<PathBuf>,
}

impl Files for Unreadable {
    fn read(&self, path: &Path) -> Option<String> {
        if self.unreadable.contains(path) {
            return None;
        }
        self.memory.read(path)
    }

    fn entries(&self, directory: &Path) -> Vec<(String, bool)> {
        self.memory.entries(directory)
    }

    fn is_file(&self, path: &Path) -> bool {
        self.memory.is_file(path)
    }

    fn canonicalize(&self, path: &Path) -> Option<PathBuf> {
        self.memory.canonicalize(path)
    }
}

#[test]
fn a_ljos_file_that_cannot_be_read_still_keeps_out_the_qml_file_of_its_name() {
    const QML: &str = "import QtQuick\nItem { property int count: 1 }\n";
    let main = r#"import QtQuick
import Controls

Item {
    Badge { id: badge }
    Tool { id: tool }
    property int count: badge.count + tool.count
}
"#;
    let files = Unreadable {
        memory: Memory::new([
            ("Main.qml", main),
            ("Badge.ljos", BADGE),
            ("Badge.qml", QML),
            // Only the walk of the whole program reaches `Parts`.
            ("Parts/Pill.ljos", BADGE),
            ("Parts/Pill.qml", QML),
            ("Controls/qmldir", "module Controls\nTool 1.0 Tool.qml\n"),
            ("Controls/Tool.ljos", BADGE),
            ("Controls/Tool.qml", QML),
        ]),
        unreadable: ["/Badge.ljos", "/Parts/Pill.ljos", "/Controls/Tool.ljos"]
            .into_iter()
            .map(PathBuf::from)
            .collect(),
    };
    let (project, warnings) = walked_in(&files, "Main.qml");
    for (key, qml, ljos) in [
        ("Badge", "Badge.qml", "Badge.ljos"),
        ("Parts/Pill", "Parts/Pill.qml", "Pill.ljos"),
        ("Controls/Tool", "Controls/Tool.qml", "Tool.ljos"),
    ] {
        assert!(
            !project.has(key),
            "`{ljos}` is the file of its name, so `{qml}` is not read in its place"
        );
        let unread = format!("`{ljos}` is the file of its name, and it cannot be read");
        assert_eq!(
            warnings
                .iter()
                .filter(|warning| warning.contains(qml) && warning.contains(&unread))
                .count(),
            1,
            "the `.qml` file left out is said once, with why: {warnings:?}"
        );
    }
    assert!(
        !warnings
            .iter()
            .any(|warning| warning.contains("is read in its place")),
        "no `.ljos` file was read: {warnings:?}"
    );
}

/// The project `entry` is compiled with, as the files' walks find it, and
/// what they said on the way.
fn walked(files: &[(&str, &str)], entry: &str) -> (Project, Vec<String>) {
    walked_in(&Memory::new(files.iter().copied()), entry)
}

fn walked_in(files: &dyn Files, entry: &str) -> (Project, Vec<String>) {
    let load = Load {
        root: Some(PathBuf::from("/")),
        ..Load::new(files)
    };
    let mut warnings = Vec::new();
    let project = load.project(&Path::new("/").join(entry), &[], &mut warnings);
    (project, warnings)
}

fn said_left_out<'w>(warnings: &'w [String], file: &str, read: &str) -> Vec<&'w String> {
    let in_place = format!("`{read}` is read in its place");
    warnings
        .iter()
        .filter(|warning| warning.contains(file) && warning.contains(&in_place))
        .collect()
}

#[test]
fn a_clash_only_the_walk_of_the_whole_program_finds_is_said() {
    // `Parts` is imported by nothing, so only the walk of the whole program
    // reaches it.
    let (project, warnings) = walked(
        &[
            ("Main.qml", QT_MAIN),
            ("Badge.ljos", BADGE),
            ("Parts/Pill.ljos", BADGE),
            (
                "Parts/Pill.qml",
                "import QtQuick\nItem { property int count: 1 }\n",
            ),
        ],
        "Main.qml",
    );
    assert!(project.has("Parts/Pill"));
    assert_eq!(
        said_left_out(&warnings, "Parts/Pill.qml", "Pill.ljos").len(),
        1,
        "the `.qml` file left out is said once: {warnings:?}"
    );
    assert!(
        !warnings.iter().any(|warning| warning.contains("Badge")),
        "a file with no other of its name is not said: {warnings:?}"
    );
}

#[test]
fn a_ljos_file_that_does_not_parse_still_keeps_out_the_qml_file_of_its_name() {
    const QML: &str = "import QtQuick\nItem { property int count: 1 }\n";
    let (project, warnings) = walked(
        &[
            ("Main.qml", QT_MAIN),
            ("Badge.ljos", "import Ljos.Ui\nItem {\n"),
            ("Badge.qml", QML),
            ("Parts/Pill.ljos", "import Ljos.Ui\nItem {\n"),
            ("Parts/Pill.qml", QML),
        ],
        "Main.qml",
    );
    assert!(
        !project.has("Badge"),
        "the walk by directory chose `Badge.ljos`, and no later walk reads `Badge.qml` instead"
    );
    assert!(
        !project.has("Parts/Pill"),
        "the walk of the whole program chose `Parts/Pill.ljos`"
    );
    assert_eq!(
        said_left_out(&warnings, "Badge.qml", "Badge.ljos").len(),
        1,
        "{warnings:?}"
    );
    assert_eq!(
        said_left_out(&warnings, "Parts/Pill.qml", "Pill.ljos").len(),
        1,
        "{warnings:?}"
    );
}

#[test]
fn a_qml_file_left_out_is_not_said_to_be_broken() {
    // `Badge.ljos` does not parse, so Main.qml's compile fails and the
    // syntax errors of the project's files are said with it: of those the
    // compile reads, so not `Badge.qml`'s, which it never reads.
    let files = project(&[
        ("Main.qml", QT_MAIN),
        ("Badge.ljos", "import Ljos.Ui\nItem {\n"),
        ("Badge.qml", "import QtQuick\nItem {\n"),
    ]);
    let diagnostics = compile(&Request {
        files,
        entry: "Main.qml".to_string(),
        ..Request::default()
    })
    .expect_err("a page whose Badge does not parse does not compile");
    let said = |file: &str| {
        diagnostics
            .iter()
            .any(|diagnostic| diagnostic.file.as_deref() == Some(file))
    };
    assert!(said("Badge.ljos"), "{diagnostics:?}");
    assert!(!said("Badge.qml"), "{diagnostics:?}");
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

/// The import statement of the compiled file that takes from `source`.
fn import_from<'c>(code: &'c str, source: &str) -> &'c str {
    let from = format!("from \"{source}\"");
    code.lines()
        .find(|line| line.starts_with("import ") && line.contains(&from))
        .unwrap_or_else(|| panic!("an import from {source} in\n{code}"))
}

const NAMED_MODULE: &str = r#"export const VERSION: number = 1
export function one(): number { return 1 }
export function greet(): string { return "hi" }
"#;

// #401: a capitalised name a `.ljos` file imports from a script is the
// script's value, not a type the file has to have.
#[test]
fn a_const_a_ljos_file_imports_by_name_from_a_script_is_its_value() {
    let main = r#"import Ljos.Ui
import { VERSION, one } from "./m.lts"

Item {
    property int v: VERSION
    property int w: one()
}
"#;
    let files = project(&[("Main.ljos", main), ("m.lts", NAMED_MODULE)]);
    let compiled = compiled(&files, "Main.ljos", Compat::Keep);
    let import = import_from(code(&compiled, "Main.ljos"), "./m.lts");
    assert!(import.contains("VERSION"), "{import}");
    assert!(import.contains("one"), "{import}");
}

// #403: what a `.ljos` file imports by name from a script is imported by the
// JavaScript too, under the name the file gives it.
#[test]
fn a_ljos_file_imports_what_it_names_from_a_script() {
    let main = r#"import Ljos.Ui
import { greet, one as uno } from "./m.lts"

Item {
    property string s: greet()
    property int n: uno()
}
"#;
    let files = project(&[("Main.ljos", main), ("m.lts", NAMED_MODULE)]);
    let compiled = compiled(&files, "Main.ljos", Compat::Keep);
    let import = import_from(code(&compiled, "Main.ljos"), "./m.lts");
    assert!(import.contains("greet"), "{import}");
    assert!(import.contains("one as uno"), "{import}");
}

#[test]
fn qmlc_imports_what_a_ljos_file_of_a_module_names_from_a_script() {
    let dir = scratch("named-import");
    let module = dir.join("M");
    std::fs::create_dir_all(&module).expect("writable");
    std::fs::write(module.join("m.lts"), NAMED_MODULE).expect("writable");
    std::fs::write(
        module.join("UseNamed.ljos"),
        "import Ljos.Ui\nimport { greet } from \"./m.lts\"\nItem { property string s: greet() }\n",
    )
    .expect("writable");
    std::fs::write(
        module.join("qmldir"),
        "module M\nUseNamed 1.0 UseNamed.ljos\n",
    )
    .expect("writable");
    let code = qmlc(
        &dir,
        &["--import-path", dir.to_str().expect("UTF-8 path")],
        "M/UseNamed.ljos",
    );
    assert!(import_from(&code, "./m.lts").contains("greet"), "{code}");
}

// A name `import type` takes is a type only: read as a value it is not in
// scope, as TypeScript says, and the script is not asked for it when the
// program runs, as it exports no such value.
#[test]
fn a_name_imported_as_a_type_only_is_no_value_of_the_script() {
    let module = "export type Tag = { name: string }\nexport function one(): number { return 1 }\n";
    let main = r#"import Ljos.Ui
import type { Tag } from "./m.lts"
import { one } from "./m.lts"

Item {
    property var t: Tag
    property var u: Tag.name
    property int n: one()
}
"#;
    let diagnostics = compile(&Request {
        files: project(&[("Main.ljos", main), ("m.lts", module)]),
        entry: "Main.ljos".to_string(),
        ..Request::default()
    })
    .expect_err("a type read as a value does not compile");
    let at: Vec<(Option<usize>, &str)> = diagnostics
        .iter()
        .map(|diagnostic| (diagnostic.line, diagnostic.message.as_str()))
        .collect();
    assert_eq!(
        at,
        [
            (Some(6), "`Tag` has no type: it is not in scope"),
            (Some(7), "`Tag` has no type: it is not in scope"),
        ],
        "{diagnostics:?}"
    );
}

// A lowercase name is read by another path than a type's, and a value
// imported only as a type (`import type`, or `type` on the one name) is
// no more a value there: it is an error, not a bare name nothing imports.
#[test]
fn a_lowercase_name_imported_as_a_type_only_is_no_value_of_the_script() {
    let module = "export function one(): number { return 1 }\nexport const two: number = 2\n";
    let main = r#"import Ljos.Ui
import type { one } from "./m.lts"
import { type two } from "./m.lts"

Item {
    property int n: one()
    property int m: two
}
"#;
    let diagnostics = compile(&Request {
        files: project(&[("Main.ljos", main), ("m.lts", module)]),
        entry: "Main.ljos".to_string(),
        ..Request::default()
    })
    .expect_err("a value imported as a type only does not compile");
    let at: Vec<(Option<usize>, &str)> = diagnostics
        .iter()
        .map(|diagnostic| (diagnostic.line, diagnostic.message.as_str()))
        .collect();
    assert_eq!(
        at,
        [
            (Some(6), "`one` has no type: it is not in scope"),
            (Some(7), "`two` has no type: it is not in scope"),
        ],
        "{diagnostics:?}"
    );
}

// The scripts a `.ljos` file imports by name are imported in the order the
// file first imports them, which is the order they are run in: one may set
// up what the next reads. `b.lts` is run first though the names read of it
// are imported last.
#[test]
fn a_ljos_file_imports_its_scripts_in_the_order_it_names_them() {
    let main = r#"import Ljos.Ui
import { early } from "./b.lts"
import { set } from "./z.lts"
import { read } from "./a.lts"
import { again } from "./z.lts"
import { late } from "./b.lts"

Item {
    property int s: set()
    property int r: read()
    property int g: again()
    property int l: late()
}
"#;
    let files = project(&[
        ("Main.ljos", main),
        (
            "z.lts",
            "export function set(): number { return 1 }\nexport function again(): number { return 2 }\n",
        ),
        ("a.lts", "export function read(): number { return 3 }\n"),
        (
            "b.lts",
            "export const early: number = 4\nexport function late(): number { return 5 }\n",
        ),
    ]);
    let compiled = compiled(&files, "Main.ljos", Compat::Keep);
    let code = code(&compiled, "Main.ljos");
    let scripts: Vec<&str> = code
        .lines()
        .filter(|line| line.starts_with("import ") && line.contains(".lts\""))
        .collect();
    assert_eq!(scripts.len(), 3, "one import of each script:\n{code}");
    for (import, (script, names)) in scripts.iter().zip([
        ("./b.lts", &["late"][..]),
        ("./z.lts", &["set", "again"][..]),
        ("./a.lts", &["read"][..]),
    ]) {
        assert!(import.contains(&format!("from \"{script}\"")), "{code}");
        for name in names {
            assert!(import.contains(name), "{name} in {import}");
        }
    }
}

// #404: a parameter that may be left out is one JavaScript has without
// the mark that says so.
#[test]
fn a_ljos_files_optional_parameter_is_plain_javascript() {
    let main = r#"import Ljos.Ui

Item {
    function send(name: string, value?: string): string { return name + (value ?? "") }
    property var sent: (to?: string) => send("a", to)
}
"#;
    let files = project(&[("Main.ljos", main)]);
    let compiled = compiled(&files, "Main.ljos", Compat::Keep);
    let code = code(&compiled, "Main.ljos");
    assert!(code.contains("function send(name, value)"), "{code}");
    assert!(code.contains("(to) =>"), "{code}");
    assert!(
        !code.contains("?:") && !code.contains("value?") && !code.contains("to?"),
        "{code}"
    );
}

// #411: a url literal that climbs out of the file's directory to a file of
// the project is that file, imported, as one beside it is.
#[test]
fn qmlc_imports_a_file_a_literal_names_above_the_files_directory() {
    let dir = scratch("above");
    for directory in ["Shell", "Shells/Focus", "Elsewhere"] {
        std::fs::create_dir_all(dir.join(directory)).expect("writable");
    }
    std::fs::write(
        dir.join("Shell/Main.qml"),
        r#"import QtQuick
Item {
    property bool focused
    property string name
    Loader { source: parent.focused ? "../Shells/Focus/Shell.qml" : "Shell.qml" }
    Loader { source: parent.name + ".qml" }
}
"#,
    )
    .expect("writable");
    for file in [
        "Shell/Shell.qml",
        "Shells/Focus/Shell.qml",
        "Elsewhere/Far.qml",
    ] {
        std::fs::write(dir.join(file), "import QtQuick\nItem {}\n").expect("writable");
    }
    let code = qmlc(&dir, &[], "Shell/Main.qml");
    assert!(
        code.contains(r#"from "../Shells/Focus/Shell.qml"#),
        "{code}"
    );
    assert!(code.contains(r#"from "./Shell.qml"#), "{code}");
    // A path put together as the program runs is looked up among the files
    // of the directory, as before: only a literal reaches above it.
    assert!(!code.contains("Far.qml"), "{code}");
}

// #411: what a compile knows above the directory is the directories its
// literals climb to, not the whole project: the rest is a listing nothing
// in the file can name.
#[test]
fn a_compile_knows_only_the_directories_above_it_its_literals_name() {
    let files = Memory::new([
        (
            "Shell/Main.qml",
            "import QtQuick\nItem {\n    property string name\n    \
             Loader { source: name ? \"../Shells/\" + name + \".qml\" : \"../Shells/Focus/Shell.qml\" }\n}\n",
        ),
        ("Shell/Shell.qml", "import QtQuick\nItem {}\n"),
        ("Shells/Focus/Shell.qml", "import QtQuick\nItem {}\n"),
        ("Shells/Plain.qml", "import QtQuick\nItem {}\n"),
        ("Elsewhere/Far.qml", "import QtQuick\nItem {}\n"),
        ("Elsewhere/Deep/Farther.qml", "import QtQuick\nItem {}\n"),
    ]);
    let load = Load {
        root: Some(PathBuf::from("/")),
        ..Load::new(&files)
    };
    let mut options = ljos_web::Options::default();
    load.compile(Path::new("/Shell/Main.qml"), &mut options, false, false)
        .expect("Main.qml is read");
    assert_eq!(
        options.files.as_deref(),
        Some(
            &[
                "../Shells/Focus/Shell.qml".to_string(),
                "../Shells/Plain.qml".to_string(),
                "Main.qml".to_string(),
                "Shell.qml".to_string(),
            ][..]
        ),
    );
}

// A literal that climbs out of the project names nothing the compile
// lists: the walk stays inside the project and its import paths.
#[test]
fn a_literal_above_the_project_is_not_walked() {
    let files = Memory::new([
        (
            "app/Main.qml",
            "import QtQuick\nItem { Loader { source: \"../outside/Other.qml\" } }\n",
        ),
        ("outside/Other.qml", "import QtQuick\nItem {}\n"),
    ]);
    let load = Load {
        root: Some(PathBuf::from("/app")),
        ..Load::new(&files)
    };
    let mut options = ljos_web::Options::default();
    load.compile(Path::new("/app/Main.qml"), &mut options, false, false)
        .expect("Main.qml is read");
    assert_eq!(
        options.files.as_deref(),
        Some(&["Main.qml".to_string()][..])
    );
}

#[test]
fn qmlc_gives_a_ljos_file_the_prelude() {
    let dir = scratch("prelude");
    std::fs::write(dir.join("Main.ljos"), STACKED).expect("writable");
    qmlc(&dir, &[], "Main.ljos");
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

#[test]
fn an_animation_given_to_a_handler_is_refused_in_a_ljos_file() {
    // Qt runs it in a `.qml` file, and warns: a handler of Ljós's dialect is
    // a script, whatever else is in the project.
    const STARTS: &str = "import Ljos.Ui\n\nItem {\n    signal go\n    onGo: NumberAnimation { id: fade; property: \"x\"; to: 9 }\n}\n";
    let refused = compile(&Request {
        files: project(&[("Main.ljos", STARTS)]),
        entry: "Main.ljos".to_string(),
        ..Request::default()
    })
    .expect_err("refused");
    assert_eq!(refused.len(), 1, "{refused:?}");
    assert_eq!(refused[0].file.as_deref(), Some("Main.ljos"));
    assert_eq!(refused[0].line, Some(5));
    assert_eq!(
        refused[0].message,
        "a handler is a script, not an object: write the NumberAnimation outside `onGo` with an id, and start it here (`onGo: fade.start()`)"
    );
    // The same text in a `.qml` file runs, and is warned of.
    let page = compiled(&project(&[("Main.qml", STARTS)]), "Main.qml", Compat::Keep);
    assert_eq!(page.warnings.len(), 1, "{:?}", page.warnings);
}
