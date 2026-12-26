//! A project given as texts, as a page that compiles QML has it: each file
//! compiles to what `qmlc --root DIR` prints for it from the directory, and
//! what was wrong is said of the file it was given as.

use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    process::{Command, Output},
};

use ljos_web::given::{Alias, Diagnostic, Request, Target, compile};

fn fixtures() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/modules")
}

/// Every file under `dir`, by its path from it.
fn read(dir: &Path) -> BTreeMap<String, String> {
    fn walk(dir: &Path, from: &Path, files: &mut BTreeMap<String, String>) {
        for entry in std::fs::read_dir(dir).expect("fixture directory") {
            let path = entry.expect("entry").path();
            if path.is_dir() {
                walk(&path, from, files);
            } else {
                let name = path
                    .strip_prefix(from)
                    .expect("under it")
                    .to_string_lossy()
                    .replace('\\', "/");
                files.insert(name, std::fs::read_to_string(&path).expect("fixture text"));
            }
        }
    }
    let mut files = BTreeMap::new();
    walk(dir, dir, &mut files);
    files
}

/// What `qmlc --root DIR` prints for `file`, with no Qt installed.
fn qmlc(dir: &Path, args: &[&str], file: &str) -> String {
    let output = run_qmlc(dir, args, file);
    // It prints the module with a line of its own after it.
    let printed = String::from_utf8(output.stdout).expect("UTF-8 output");
    printed.strip_suffix('\n').unwrap_or(&printed).to_string()
}

/// `qmlc --root DIR` on `file`, which compiles, and what it said of it.
fn run_qmlc(dir: &Path, args: &[&str], file: &str) -> Output {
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
        "qmlc failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    output
}

fn request(files: BTreeMap<String, String>, entry: &str) -> Request {
    Request {
        files,
        entry: entry.into(),
        ..Request::default()
    }
}

#[test]
fn a_project_given_as_texts_compiles_as_qmlc_compiles_it_from_its_directory() {
    for (fixture, args, imports) in [
        ("twice", &[][..], vec![]),
        ("twice", &["-I", "stubs"][..], vec!["stubs".to_string()]),
        ("blocks", &[][..], vec![]),
    ] {
        let dir = fixtures().join(fixture);
        // qmlc's `-I` is from where it runs; the page's from the project.
        let args: Vec<String> = args
            .iter()
            .map(|arg| {
                if arg.starts_with('-') {
                    arg.to_string()
                } else {
                    dir.join(arg).display().to_string()
                }
            })
            .collect();
        let args: Vec<&str> = args.iter().map(String::as_str).collect();
        let compiled = compile(&Request {
            imports,
            ..request(read(&dir), "Main.qml")
        })
        .expect("compiles");
        assert_eq!(compiled.modules[0].file, "Main.qml");
        assert!(
            compiled.modules.len() > 1,
            "{fixture}: the files Main.qml imports are compiled with it"
        );
        for module in &compiled.modules {
            assert_eq!(
                module.code,
                qmlc(&dir, &args, &module.file),
                "{fixture} {args:?}: {}",
                module.file
            );
        }
    }
}

/// Inspected, each object says where it is written, as `qmlc --inspect`
/// says it: what tells of a fault in a shell compiled in the page names
/// the line.
#[test]
fn an_inspected_project_says_where_each_object_is_as_qmlc_inspect_does() {
    let dir = fixtures().join("twice");
    let compiled = compile(&Request {
        inspect: true,
        ..request(read(&dir), "Main.qml")
    })
    .expect("compiles");
    for module in &compiled.modules {
        assert!(module.code.contains("$at"), "{}: no places", module.file);
        assert_eq!(
            module.code,
            qmlc(&dir, &["--inspect", &module.file], &module.file),
            "{}",
            module.file
        );
    }
}

#[test]
fn a_module_nobody_has_is_an_error_at_its_import() {
    let files = read(&fixtures().join("unknown"));
    let diagnostics = compile(&request(files, "Main.qml")).expect_err("refused");
    assert_eq!(
        diagnostics,
        [Diagnostic {
            file: Some("Main.qml".into()),
            line: Some(2),
            column: Some(1),
            end_line: Some(2),
            end_column: Some(22),
            message: "module \"No.Such.Module\" is not installed".into(),
            code: None,
        }]
    );
}

#[test]
fn a_syntax_error_is_said_of_its_file_line_and_column() {
    let files = BTreeMap::from([
        (
            "Main.qml".to_string(),
            "import QtQuick\nItem { Panel { } }\n".to_string(),
        ),
        (
            "Panel.qml".to_string(),
            "import QtQuick\nRectangle {\n    width: 10 +\n}\n".to_string(),
        ),
    ]);
    let diagnostics = compile(&request(files, "Main.qml")).expect_err("refused");
    // The first is why Main.qml does not know Panel.
    let diagnostic = &diagnostics[0];
    assert_eq!(diagnostic.file.as_deref(), Some("Panel.qml"));
    assert_eq!(diagnostic.line, Some(4), "{diagnostic:?}");
    assert!(diagnostic.column.is_some());
}

#[test]
fn an_aliased_module_is_the_directory_it_names() {
    let files = BTreeMap::from([
        (
            "Main.qml".to_string(),
            "import QtQuick\nimport App.Media\nItem { Player { } }\n".to_string(),
        ),
        (
            "src/media/qmldir".to_string(),
            "module App.Media\nPlayer 1.0 Player.qml\n".to_string(),
        ),
        (
            "src/media/Player.qml".to_string(),
            "import QtQuick\nRectangle { color: \"red\" }\n".to_string(),
        ),
    ]);
    let aliases = vec![Alias {
        module: "App.Media".into(),
        dir: "src/media".into(),
    }];
    let compiled = compile(&Request {
        aliases,
        ..request(files, "Main.qml")
    })
    .expect("compiles");
    let main = &compiled.modules[0];
    assert!(
        main.code.contains(r#"from "./App/Media/Player.qml""#),
        "{}",
        main.code
    );
    assert!(
        main.links
            .iter()
            .any(|link| link.target == Target::File("App/Media/Player.qml".into()))
    );
    assert_eq!(compiled.modules[1].file, "App/Media/Player.qml");
}

#[test]
fn an_error_in_an_aliased_file_names_the_file_as_it_was_given() {
    let files = BTreeMap::from([
        (
            "Main.qml".to_string(),
            "import QtQuick\nimport App.Media\nItem { Player { } }\n".to_string(),
        ),
        (
            "src/media/qmldir".to_string(),
            "module App.Media\nPlayer 1.0 Player.qml\n".to_string(),
        ),
        (
            "src/media/Player.qml".to_string(),
            "import QtQuick\nRectangle { color: }\n".to_string(),
        ),
    ]);
    let aliases = vec![Alias {
        module: "App.Media".into(),
        dir: "src/media".into(),
    }];
    let diagnostics = compile(&Request {
        aliases,
        ..request(files, "Main.qml")
    })
    .expect_err("refused");
    assert_eq!(
        diagnostics[0].file.as_deref(),
        Some("src/media/Player.qml"),
        "{diagnostics:?}"
    );
}

#[test]
fn a_module_the_page_does_not_have_is_an_error_naming_what_it_would_take() {
    let files = BTreeMap::from([(
        "Main.qml".to_string(),
        "import QtQuick\nimport QtQuick.Controls\nItem { Button { } }\n".to_string(),
    )]);
    let modules = ["solid-js", "ljos-web/object", "ljos-web/QtQuick"]
        .map(String::from)
        .into();
    let diagnostics = compile(&Request {
        modules: Some(modules),
        ..request(files.clone(), "Main.qml")
    })
    .expect_err("refused");
    assert_eq!(diagnostics.len(), 1, "{diagnostics:?}");
    assert_eq!(
        (diagnostics[0].line, diagnostics[0].column),
        (Some(2), Some(1)),
        "{diagnostics:?}"
    );
    assert!(
        diagnostics[0].message.contains("requests 13 and 36"),
        "{}",
        diagnostics[0].message
    );
    // A page built with the controls gives them to what it compiles.
    let modules = [
        "solid-js",
        "ljos-web/object",
        "ljos-web/QtQuick",
        "ljos-web/QtQuick/Controls",
    ]
    .map(String::from)
    .into();
    compile(&Request {
        modules: Some(modules),
        ..request(files, "Main.qml")
    })
    .expect("compiles");
}

#[test]
fn links_are_where_the_specifiers_are_in_utf16_units() {
    let files = BTreeMap::from([
        (
            "Main.qml".to_string(),
            "import QtQuick\nItem { property string s: \"ð é ✓\"; Panel { } }\n".to_string(),
        ),
        (
            "Panel.qml".to_string(),
            "import QtQuick\nImage { source: \"logo.png\" }\n".to_string(),
        ),
    ]);
    let compiled = compile(&request(files, "Main.qml")).expect("compiles");
    for module in &compiled.modules {
        let units: Vec<u16> = module.code.encode_utf16().collect();
        let at = |start: u32, end: u32| {
            String::from_utf16(&units[start as usize..end as usize]).expect("text")
        };
        for link in &module.links {
            let quoted = at(link.start, link.end);
            let name = match &link.target {
                Target::File(file) => Path::new(file)
                    .file_name()
                    .unwrap()
                    .to_string_lossy()
                    .to_string(),
                Target::Module(module) => module.clone(),
            };
            assert!(
                quoted.starts_with('"') && quoted.contains(&name),
                "{quoted} for {name}"
            );
        }
        for (start, end) in &module.metas {
            assert_eq!(at(*start, *end), "import.meta");
        }
        assert!(module.exports.contains("default"), "{}", module.file);
    }
}

#[test]
fn an_import_of_ljos_models_is_the_runtime_module() {
    let files = BTreeMap::from([(
        "Main.qml".to_string(),
        "import QtQuick\nimport Ljos.Models\nItem { JsonListModel { source: \"rows.json\" } }\n"
            .to_string(),
    )]);
    let compiled = compile(&request(files, "Main.qml")).expect("compiles");
    assert!(
        compiled.modules[0]
            .code
            .contains(r#"from "ljos-web/Ljos/Models""#),
        "{}",
        compiled.modules[0].code
    );
}

#[test]
fn a_type_ljos_models_lacks_is_not_a_type_of_anything_the_file_imports() {
    let files = BTreeMap::from([(
        "Main.qml".to_string(),
        "import QtQuick\nimport Ljos.Models\nItem { JsonTableModel { } }\n".to_string(),
    )]);
    let diagnostics = compile(&request(files, "Main.qml")).expect_err("refused");
    assert!(
        diagnostics
            .iter()
            .any(|d| d.message == "`JsonTableModel` is not a type of anything the file imports"),
        "{diagnostics:?}"
    );
}

#[test]
fn an_import_of_ljos_observer_is_not_refused() {
    // The page answers the Observer's tools of its own objects, so the
    // window `ljos observe` opens runs here too. Its types are QML of the
    // runtime's (`controls/Ljos/Observer`), which a page built with them
    // has, as it has Ljós's controls.
    let files = BTreeMap::from([(
        "Main.qml".to_string(),
        "import QtQuick\nimport Ljos.Observer\nItem { }\n".to_string(),
    )]);
    compile(&request(files, "Main.qml")).expect("compiles");
}

#[test]
fn files_imported_before_a_module_whose_types_are_not_known_under_one_name_are_warned_of() {
    // Qt takes the type imported last. The compiler can say so of a module
    // whose types it knows; of one the page has installed but neither Qt's
    // table nor the project describes, a file of `parts` named as one of
    // its types would be taken instead: it warns.
    let compiled_given = |imports: &str, modules: &[(&str, &str)]| {
        let mut files = BTreeMap::from([
            (
                "Main.qml".to_string(),
                format!("import QtQuick\n{imports}\nItem {{ P.Panel {{ }} }}\n"),
            ),
            (
                "parts/Panel.qml".to_string(),
                "import QtQuick\nItem { }\n".to_string(),
            ),
        ]);
        let mut aliases = Vec::new();
        // Each a module the project describes, by its directory.
        for (module, dir) in modules {
            files.insert(
                format!("{dir}/qmldir"),
                format!("module {module}\nPanel 1.0 Panel.qml\n"),
            );
            files.insert(
                format!("{dir}/Panel.qml"),
                "import QtQuick\nItem { }\n".to_string(),
            );
            aliases.push(Alias {
                module: (*module).into(),
                dir: (*dir).into(),
            });
        }
        let request = Request {
            installed: vec!["Acme.Widgets".to_string()],
            aliases,
            ..request(files, "Main.qml")
        };
        compile(&request).expect("compiles")
    };
    let compiled_with = |imports: &str| compiled_given(imports, &[]);

    let unsure = compiled_with("import \"parts\" as P\nimport Acme.Widgets as P");
    assert_eq!(unsure.warnings.len(), 1, "{:?}", unsure.warnings);
    assert!(
        unsure.warnings[0].contains("`import Acme.Widgets as P` comes after files imported as P"),
        "{:?}",
        unsure.warnings
    );

    // The module first: the files are taken over it, as Qt takes them.
    let first = compiled_with("import Acme.Widgets as P\nimport \"parts\" as P");
    assert_eq!(first.warnings, Vec::<String>::new());
    // A module of Qt's table, whose types are known, after them.
    let known = compiled_with("import \"parts\" as P\nimport QtQuick.Controls as P");
    assert_eq!(known.warnings, Vec::<String>::new());

    // The project's own module in place of the directory is files too.
    let own = compiled_given(
        "import App.Parts as P\nimport Acme.Widgets as P",
        &[("App.Parts", "src/parts")],
    );
    assert_eq!(own.warnings.len(), 1, "{:?}", own.warnings);
    // A module the page has installed and the project describes as well:
    // its types are known, so the files it has are not taken over it.
    let described = compiled_given(
        "import \"parts\" as P\nimport Acme.Widgets as P",
        &[("Acme.Widgets", "src/acme")],
    );
    assert_eq!(described.warnings, Vec::<String>::new());
}

#[test]
fn a_name_is_warned_of_exactly_where_knowing_the_module_would_change_what_it_resolves_to() {
    // The warning and the table a name resolves to are two readings of the
    // same imports. Compiled once with `Acme.Widgets` installed and not
    // described, and once with the project describing it as having every
    // type the files have, a file the first takes and the second leaves to
    // the module is one the compiler took on a guess: the warning is to be
    // given there, and nowhere else.
    const SOURCES: [&str; 4] = [
        "import \"parts\" as P",
        "import App.Parts as P",
        "import QtQuick.Controls as P",
        "import Acme.Widgets as P",
    ];
    // What of the files Main imports: `parts` has Panel, App.Parts has
    // `member`, a Card or a Panel of its own.
    let taken = |code: &str, member: &str| {
        (
            code.contains("/parts/Panel.qml\""),
            code.contains(&format!("/App/Parts/{member}.qml\"")),
        )
    };
    let compiled = |imports: &str, own: &str, described: bool| {
        let item = "import QtQuick\nItem { }\n".to_string();
        // Only what a file has is named: a type that nothing known has
        // does not compile.
        let mut named = String::new();
        for (source, member) in [(SOURCES[0], "Panel"), (SOURCES[1], own)] {
            if imports.contains(source) {
                named += &format!("P.{member} {{ }} ");
            }
        }
        let mut files = BTreeMap::from([
            (
                "Main.qml".to_string(),
                format!("import QtQuick\n{imports}\nItem {{ {named}}}\n"),
            ),
            ("parts/Panel.qml".to_string(), item.clone()),
            (
                "src/parts/qmldir".to_string(),
                format!("module App.Parts\n{own} 1.0 {own}.qml\n"),
            ),
            (format!("src/parts/{own}.qml"), item.clone()),
        ]);
        let mut aliases = vec![Alias {
            module: "App.Parts".into(),
            dir: "src/parts".into(),
        }];
        if described {
            files.insert(
                "src/acme/qmldir".to_string(),
                "module Acme.Widgets\nPanel 1.0 Panel.qml\nCard 1.0 Card.qml\n".to_string(),
            );
            files.insert("src/acme/Panel.qml".to_string(), item.clone());
            files.insert("src/acme/Card.qml".to_string(), item);
            aliases.push(Alias {
                module: "Acme.Widgets".into(),
                dir: "src/acme".into(),
            });
        }
        let request = Request {
            installed: vec!["Acme.Widgets".to_string()],
            aliases,
            ..request(files, "Main.qml")
        };
        compile(&request).unwrap_or_else(|errors| panic!("{imports}: {errors:?}"))
    };

    // Every order of two and of three of them that has the module.
    let mut orders: Vec<Vec<&str>> = Vec::new();
    for a in SOURCES {
        for b in SOURCES.into_iter().filter(|b| *b != a) {
            orders.push(vec![a, b]);
            for c in SOURCES.into_iter().filter(|c| *c != a && *c != b) {
                orders.push(vec![a, b, c]);
            }
        }
    }
    orders.retain(|order| order.contains(&SOURCES[3]));
    let mut warned_somewhere = false;
    for own in ["Card", "Panel"] {
        for order in &orders {
            let imports = order.join("\n");
            let unknown = compiled(&imports, own, false);
            let known = compiled(&imports, own, true);
            let guessed =
                taken(&unknown.modules[0].code, own) != taken(&known.modules[0].code, own);
            let warned = unknown
                .warnings
                .iter()
                .any(|warning| warning.contains("`import Acme.Widgets as P` comes after files"));
            assert_eq!(
                warned, guessed,
                "App.Parts has {own}\n{imports}\nwarnings: {:?}\nunknown:\n{}\nknown:\n{}",
                unknown.warnings, unknown.modules[0].code, known.modules[0].code
            );
            // Described, its types are known: nothing is guessed.
            assert_eq!(known.warnings, Vec::<String>::new(), "{imports}");
            warned_somewhere |= warned;
        }
    }
    assert!(warned_somewhere, "no order was warned of");
}

/// `imports` compiled in a Main with `parts` beside it, an `App.Parts` of the
/// project's own with a Panel, and two modules installed and not described.
fn warnings_of(imports: &str, parts: &[&str]) -> Vec<String> {
    let item = "import QtQuick\nItem { }\n";
    let mut files = BTreeMap::from([
        (
            "Main.qml".to_string(),
            format!("import QtQuick\n{imports}\nItem {{ }}\n"),
        ),
        (
            "src/parts/qmldir".to_string(),
            "module App.Parts\nPanel 1.0 Panel.qml\n".to_string(),
        ),
        ("src/parts/Panel.qml".to_string(), item.to_string()),
    ]);
    for part in parts {
        files.insert(format!("parts/{part}.qml"), item.to_string());
    }
    let request = Request {
        installed: vec!["Acme.Widgets".to_string(), "Acme.More".to_string()],
        aliases: vec![Alias {
            module: "App.Parts".into(),
            dir: "src/parts".into(),
        }],
        ..request(files, "Main.qml")
    };
    compile(&request)
        .unwrap_or_else(|errors| panic!("{imports}: {errors:?}"))
        .warnings
}

#[test]
fn a_guess_is_warned_of_only_while_a_file_it_was_made_of_is_taken() {
    const UNSURE: &str = "import \"parts\" as P\nimport Acme.Widgets as P";
    // The one file it may have the type of, replaced by a file imported later.
    let replaced = warnings_of(&format!("{UNSURE}\nimport App.Parts as P"), &["Panel"]);
    assert_eq!(replaced, Vec::<String>::new());
    // And left out for a module imported later whose types are known.
    let left = warnings_of(
        &format!("{UNSURE}\nimport QtQuick.Controls as P"),
        &["Button"],
    );
    assert_eq!(left, Vec::<String>::new());
    // One of two is still taken.
    for (later, parts) in [
        ("App.Parts", ["Card", "Panel"]),
        ("QtQuick.Controls", ["Button", "Panel"]),
    ] {
        let warnings = warnings_of(&format!("{UNSURE}\nimport {later} as P"), &parts);
        assert_eq!(warnings.len(), 1, "{later}: {warnings:?}");
    }
    // The first module's guess replaced, the second's not: that one is named.
    let second = warnings_of(
        &format!("{UNSURE}\nimport App.Parts as P\nimport Acme.More as P"),
        &["Panel"],
    );
    assert_eq!(second.len(), 1, "{second:?}");
    assert!(second[0].contains("`import Acme.More as P`"), "{second:?}");
}

#[test]
fn each_name_is_warned_of_once_by_the_first_module_guessed_at() {
    // Counted in what qmlc prints: `compile` keeps one of each warning it is
    // given, so a name warned of three times would count once there.
    let place = Path::new(env!("CARGO_TARGET_TMPDIR")).join("warned-of-once");
    let _ = std::fs::remove_dir_all(&place);
    let write = |path: &str, text: &str| {
        let path = place.join(path);
        std::fs::create_dir_all(path.parent().expect("a directory")).expect("directory");
        std::fs::write(path, text).expect("fixture text");
    };
    let main = "import QtQuick\n\
         import \"parts\" as P\nimport Acme.Widgets as P\nimport Acme.More as P\n\
         import \"parts\" as Q\nimport Acme.More as Q\nimport Acme.Widgets as Q\n\
         Item { }\n";
    write("project/Main.qml", main);
    write("project/parts/Panel.qml", "import QtQuick\nItem { }\n");
    // Installed, as each has a `qmldir`, and of types not known, as it names
    // no module.
    for module in ["Widgets", "More"] {
        write(&format!("qt/Acme/{module}/qmldir"), "");
    }
    let qt = place.join("qt");
    let args = ["--qt", qt.to_str().expect("UTF-8 path")];
    let output = run_qmlc(&place.join("project"), &args, "Main.qml");
    let said = String::from_utf8_lossy(&output.stderr);
    let warnings: Vec<&str> = said
        .lines()
        .filter(|line| line.starts_with("warning: "))
        .collect();
    assert_eq!(warnings.len(), 2, "{said}");
    let firsts = ["`import Acme.Widgets as P`", "`import Acme.More as Q`"];
    for (warning, first) in warnings.iter().zip(firsts) {
        assert!(warning.contains(first), "{first}: {said}");
    }
}

#[test]
fn a_script_shares_its_name_with_no_other_import() {
    // Qt 6.12: "Script import qualifiers must be unique.", at the name of
    // each import that shares with a script, and of a script that shares.
    let refused = |imports: &str, described: bool| {
        let mut files = BTreeMap::from([
            (
                "Main.qml".to_string(),
                format!("import QtQuick\n{imports}\nItem {{ P.Panel {{ special: 3 }} }}\n"),
            ),
            (
                "parts/Panel.qml".to_string(),
                "import QtQuick\nItem { property int special }\n".to_string(),
            ),
            (
                "logic.js".to_string(),
                "function f() { return 1 }\n".to_string(),
            ),
            (
                "other.js".to_string(),
                "function g() { return 2 }\n".to_string(),
            ),
        ]);
        for name in ["logic.mjs", "logic.ts", "logic.lts"] {
            files.insert(
                name.to_string(),
                "export function f() { return 1 }\n".to_string(),
            );
        }
        let mut aliases = Vec::new();
        if described {
            files.insert(
                "src/acme/qmldir".to_string(),
                "module Acme.Widgets\nPanel 1.0 Panel.qml\n".to_string(),
            );
            files.insert(
                "src/acme/Panel.qml".to_string(),
                "import QtQuick\nItem { }\n".to_string(),
            );
            aliases.push(Alias {
                module: "Acme.Widgets".into(),
                dir: "src/acme".into(),
            });
        }
        let request = Request {
            installed: vec!["Acme.Widgets".to_string()],
            aliases,
            ..request(files, "Main.qml")
        };
        compile(&request)
            .expect_err(imports)
            .into_iter()
            .map(|error| (error.line, error.column, error.message))
            .collect::<Vec<_>>()
    };
    let at = |line: usize, column: usize| {
        (
            Some(line),
            Some(column),
            "Script import qualifiers must be unique.".to_string(),
        )
    };
    let files = "import \"parts\" as P";
    let script = "import \"logic.js\" as P";
    let module = "import Acme.Widgets as P";
    let other = "import \"other.js\" as P";
    for (imports, errors) in [
        (vec![script, files, module], vec![at(3, 19), at(4, 24)]),
        (vec![files, script, module], vec![at(3, 22)]),
        (vec![files, module, script], vec![at(4, 22)]),
        (vec![script, files], vec![at(3, 19)]),
        (vec![files, script], vec![at(3, 22)]),
        (vec![script, module], vec![at(3, 24)]),
        (vec![module, script], vec![at(3, 22)]),
        (vec![script, other], vec![at(3, 22)]),
    ] {
        let imports = imports.join("\n");
        // Whether or not the module's types are known.
        assert_eq!(refused(&imports, false), errors, "{imports}");
        assert_eq!(refused(&imports, true), errors, "described: {imports}");
    }
    // .mjs as Qt 6.12 has it. .ts and .lts by Ljós's rule, not Qt's: qml6
    // loads neither, so there is nothing of Qt's to measure.
    for (name, column) in [("logic.mjs", 23), ("logic.ts", 22), ("logic.lts", 23)] {
        let own = format!("import \"{name}\" as P");
        let own = own.as_str();
        for (imports, errors) in [
            (vec![own, files], vec![at(3, 19)]),
            (vec![files, own], vec![at(3, column)]),
            (vec![own, module], vec![at(3, 24)]),
            (vec![module, own], vec![at(3, column)]),
            (vec![own, script], vec![at(3, 22)]),
            (vec![script, own], vec![at(3, column)]),
        ] {
            let imports = imports.join("\n");
            assert_eq!(refused(&imports, false), errors, "{imports}");
            assert_eq!(refused(&imports, true), errors, "described: {imports}");
        }
    }
}

#[test]
fn an_animation_given_to_a_handler_is_warned_of_at_its_place() {
    let files = BTreeMap::from([
        (
            "Main.qml".to_string(),
            "import QtQuick\nItem {\n    Panel { }\n    Panel { }\n}\n".to_string(),
        ),
        (
            "Panel.qml".to_string(),
            "import QtQuick\nItem {\n    signal go\n    onGo: PauseAnimation { }\n}\n".to_string(),
        ),
    ]);
    const SAID: &str = "4:11: an object given to a signal handler is deprecated: write the PauseAnimation outside `onGo` with an id, and start it here (`onGo: animation.start()`)";
    // Once, however many use the file.
    let compiled = compile(&request(files.clone(), "Main.qml")).expect("compiles");
    assert_eq!(compiled.warnings, [format!("Panel.qml:{SAID}")]);

    // And `qmlc` says it of the file it compiles, not of one that uses it.
    let dir = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join("given-handler");
    std::fs::create_dir_all(&dir).expect("scratch directory");
    for (name, text) in &files {
        std::fs::write(dir.join(name), text).expect("writable");
    }
    let said = |args: &[&str], file: &str| {
        let stderr = run_qmlc(&dir, args, file).stderr;
        String::from_utf8(stderr).expect("UTF-8 output")
    };
    let panel = dir.join("Panel.qml");
    // Whether it is asked for the module or for what it lowers the file to.
    let module: &[&str] = &[];
    for args in [module, &["--emit", "lowered"]] {
        assert_eq!(
            said(args, "Panel.qml"),
            format!("warning: {}:{SAID}\n", panel.display())
        );
        assert_eq!(said(args, "Main.qml"), "");
    }
}
