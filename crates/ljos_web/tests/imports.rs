//! What a file imports as `qmlc --imports` says it: every specifier the
//! compiler hands on as written, so whoever holds a project to a list (the
//! site preflight) sees each file, package and URL the bundler would read.
//! An `import("…")` is one of them wherever a script holds it: the bundler
//! reads a literal specifier when it builds, not when the program runs.

#[test]
fn a_document_lists_what_each_of_its_scripts_imports_later() {
    let source = r#"import QtQuick
import "parts"

Item {
    property var page: import("./Page.qml")
    width: { import("../binding.js"); return 1 }
    onWidthChanged: import("https://example.com/handler.js")
    function later() { return import(`../template.ts`) }
    component Card: Rectangle { property var card: () => import("../inline.lts") }
    Text { text: import("../nested.js") ? "" : "" }
    data: [ Item { property var listed: import("../listed.js") } ]
    states: State { property var one: import("lodash") }
    property var twice: import("./Page.qml")
    property var asked: import(name)
    property var built: import("./" + name)
    property var formed: import(`./${name}.js`)
    property var controls: import("ljos-web/QtQuick/Controls")
    property var compiler: import("ljos-web/compiler")
}
"#;
    let found = ljos_web::imports(source).expect("it parses");
    assert_eq!(found.modules, ["QtQuick", "QtQuick.Controls"]);
    assert_eq!(
        found.paths,
        [
            "parts",
            "./Page.qml",
            "../binding.js",
            "https://example.com/handler.js",
            "../template.ts",
            "../inline.lts",
            "../nested.js",
            "../listed.js",
            "lodash",
            "ljos-web/compiler",
        ]
    );
}

#[test]
fn a_ljos_document_lists_what_its_scripts_import_later() {
    let source = "import Ljos.Controls\n\nColumn {\n    function later() { return import(\"../../secret.js\") }\n}\n";
    let found = ljos_web::imports(source).expect("it parses");
    assert_eq!(found.modules, ["Ljos.Controls"]);
    assert_eq!(found.paths, ["../../secret.js"]);
}

#[test]
fn a_script_lists_what_its_functions_import_later() {
    let found = ljos_web::script_imports(
        ".pragma library\n.import \"more.js\" as More\nfunction later() { return import(\"../../secret.js\"); }\nvar page = () => import('./Page.qml');\nfunction asked(name) { return import(name); }\nfunction controls() { return import(\"ljos-web/QtQuick/Controls\"); }\nfunction again() { return import(\"more.js\"); }\n",
    )
    .expect("it reads");
    assert_eq!(found.modules, ["QtQuick.Controls"]);
    assert_eq!(found.paths, ["more.js", "../../secret.js", "./Page.qml"]);
}

#[test]
fn a_script_that_does_not_parse_says_where() {
    let errors =
        ljos_web::script_imports(".pragma library\nfunction later( { return import(\"x.js\"); }\n")
            .expect_err("it does not parse");
    assert!(!errors.is_empty());
}

#[test]
fn a_module_lists_what_it_imports_later() {
    let source = "import { twice } from \"./twice.ts\";\nexport async function later(name: string): Promise<unknown> {\n  const secret = await import(\"../secret.ts\");\n  const url = await import(`https://example.com/m.js`);\n  await import(name);\n  await import(\"./twice.ts\");\n  return import(\"ljos-web/QtQuick/Controls\");\n}\n";
    for name in ["later.ts", "later.lts"] {
        let found = ljos_web::module_imports(source, name).expect("it parses");
        assert_eq!(found.modules, ["QtQuick.Controls"], "{name}");
        assert_eq!(
            found.paths,
            ["./twice.ts", "../secret.ts", "https://example.com/m.js"],
            "{name}"
        );
    }
}

// `ljos-web/QtQuick/Controls` is what the compiler writes for
// `import QtQuick.Controls`: the QML module, which a project's list says it
// imports. What else of ljos-web a file names is a file of its package,
// said as written; so is a path that only starts the same way.
#[test]
fn ljos_web_s_qml_modules_are_modules_and_the_rest_of_it_paths() {
    let source = "import * as Controls from \"ljos-web/QtQuick/Controls\";\nexport * from \"ljos-web/Ljos/Design\";\nexport function later() {\n  return [import(\"ljos-web/compiler\"), import(\"ljos-web/QtQuick/../../secret\"), import(\"ljos-web/\"), import(\"ljos-web\"), import(\"ljos-webby/QtQuick\")];\n}\n";
    let found = ljos_web::module_imports(source, "later.ts").expect("it parses");
    assert_eq!(found.modules, ["QtQuick.Controls", "Ljos.Design"]);
    assert_eq!(
        found.paths,
        [
            "ljos-web/compiler",
            "ljos-web/QtQuick/../../secret",
            "ljos-web/",
            "ljos-web",
            "ljos-webby/QtQuick",
        ]
    );
}
