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
        ]
    );
    assert_eq!(found.packages, ["lodash"]);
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
    // `.import` reads a path beside the script; `import()` hands the
    // bundler a bare name, which it looks for among packages.
    assert_eq!(found.packages, ["more.js"]);
}

#[test]
fn a_script_that_does_not_parse_says_where() {
    let errors =
        ljos_web::script_imports(".pragma library\nfunction later( { return import(\"x.js\"); }\n")
            .expect_err("it does not parse");
    assert!(!errors.is_empty());
}

// A `.js` file that is an ES module (a wasm-bindgen glue file, say) is what
// the bundler bundles as one: its static imports and its `import()`s are
// listed, and its `import.meta` and top-level `await` are no parse error.
#[test]
fn a_script_that_is_a_module_lists_what_it_imports() {
    let found = ljos_web::script_imports(
        "import init from \"../glue.js\";\nimport { visual } from \"ljos-web/web/visual\";\nexport { face } from \"./face.js\";\nexport * from \"ljos-web/QtQuick/Controls\";\nawait init(new URL(\"glue_bg.wasm\", import.meta.url));\nexport function later() { return import(\"./later.js\"); }\n",
    )
    .expect("it reads as a module");
    assert_eq!(found.modules, ["QtQuick.Controls"]);
    assert_eq!(
        found.paths,
        ["../glue.js", "./face.js", "glue_bg.wasm", "./later.js"]
    );
    assert!(found.packages.is_empty(), "{:?}", found.packages);
}

// ljos-web #487: a `.js` file whose only module syntax is `import.meta` or
// a top-level `await` is read as the module it is, as the compiler reads
// it, so the preflight lists what it imports rather than refusing it.
#[test]
fn a_script_with_only_import_meta_or_a_top_level_await_lists_what_it_imports() {
    let found = ljos_web::script_imports(
        "const parts = import.meta.glob(\"./parts/*.js\");\nconst later = () => import(\"./later.js\");\n",
    )
    .expect("a `.js` file with `import.meta` is read as a module");
    assert_eq!(found.globs, ["./parts/*.js"]);
    assert_eq!(found.paths, ["./later.js"]);
    let found = ljos_web::script_imports(
        "const glue = await import(\"../glue.js\");\nawait glue.default();\n",
    )
    .expect("a `.js` file that awaits at its top level is read as a module");
    assert_eq!(found.paths, ["../glue.js"]);
}

#[test]
fn a_module_that_does_not_parse_says_where() {
    let errors = ljos_web::script_imports("import init from \"../glue.js\";\nawait init(;\n")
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
// imports. The runtime's API (`ljos-web/compiler`) is ljos-web's, and the
// bundler reaches no more of the package than it exports. Any other bare
// name is a package's, whichever import names it: one with a file's name
// (`sql.js`), one that only starts the same way, and `@ljos/core`, which the
// compiler writes to the runtime only where an `import` statement names it.
#[test]
fn ljos_web_s_qml_modules_are_modules_and_other_bare_names_packages() {
    let source = "import * as Controls from \"ljos-web/QtQuick/Controls\";\nimport { signal } from \"@ljos/core\";\nexport * from \"ljos-web/Ljos/Design\";\nexport function later() {\n  return [import(\"ljos-web/compiler\"), import(\"ljos-web/\"), import(\"ljos-web\"), import(\"ljos-webby/QtQuick\"), import(\"sql.js\"), import(\"@ljos/core\")];\n}\n";
    let found = ljos_web::module_imports(source, "later.ts").expect("it parses");
    assert_eq!(found.modules, ["QtQuick.Controls", "Ljos.Design"]);
    assert!(found.paths.is_empty(), "{:?}", found.paths);
    assert_eq!(
        found.packages,
        ["ljos-web", "ljos-webby/QtQuick", "sql.js", "@ljos/core"]
    );
}

// Vite reads some specifiers that are not written out when it builds, not
// when the program runs: an `import()` of a template, a sum or a
// `.concat()` becomes a glob of the files it may name, and so does
// `import.meta.glob`. A `new URL(…, import.meta.url)` is an asset it copies.
// Each can reach past the bundle, so each is listed: a glob as the bundler
// forms it, `*` for what only the running program knows.
#[test]
fn what_the_bundler_expands_when_it_builds_is_listed_as_a_glob() {
    let source = "export async function later(x: string, y: string): Promise<unknown> {\n  await import(`../../secret/${x}.js`);\n  await import(\"../../secret/\" + x + \".js\");\n  await import(\"../../secret/\".concat(x, \".js\"));\n  await import(`./parts/${x}/${y}.js`);\n  await import(`./deep/${x + y}/**.js`);\n  await import(\"./\" + \"whole.js\");\n  await import(x);\n  await import(`${x}/later.js`);\n  await import(`../../secret/${x}.js`);\n  return import.meta.glob(\"../../secret/*.js\");\n}\nexport const many = import.meta.glob([\"./pages/*.ts\", \"!./pages/skip.ts\", \"../../other/**/*.ts\"], { eager: true });\nexport const based = import.meta.glob(\"./*.svg\", { base: \"../../icons\" });\nexport const asset = new URL(\"../../secret/file.txt\", import.meta.url);\nexport const assets = new URL(`../../secret/${kind}.txt`, import.meta.url);\nexport const remote = new URL(\"https://example.com/x.txt\", import.meta.url);\nexport const plain = new URL(\"../../not-an-asset.txt\", \"https://example.com/\");\n";
    for name in ["later.ts", "later.lts"] {
        let found = ljos_web::module_imports(source, name).expect("it parses");
        assert_eq!(
            found.paths,
            ["./whole.js", "../../secret/file.txt"],
            "{name}"
        );
        assert_eq!(
            found.globs,
            [
                "../../secret/*.js",
                "./parts/*/*.js",
                "./deep/*/*.js",
                "./pages/*.ts",
                "../../other/**/*.ts",
                "../../icons/*.svg",
                "../../secret/*.txt",
            ],
            "{name}"
        );
    }
}

// Of two `base`s, which the bundler takes is its own to say, so a glob is
// listed from each; and a pattern from the root is below none of them.
#[test]
fn an_import_meta_glob_is_listed_from_each_base_and_from_the_root_as_written() {
    let source = "export const twice = import.meta.glob(\"./*.js\", { base: \"./\", base: \"../../secret\" });\nexport const rooted = import.meta.glob([\"/*.ts\", \"./*.ts\"], { base: \"./parts\" });\n";
    let found = ljos_web::plain_module_imports(source, "later.mjs").expect("it parses");
    assert_eq!(
        found.globs,
        ["./*.js", "../../secret/*.js", "/*.ts", "./parts/*.ts"]
    );
}

#[test]
fn a_document_and_a_script_list_what_the_bundler_expands() {
    let found = ljos_web::imports(
        "import QtQuick\n\nItem {\n    function later(x) { return import(`../../secret/${x}.js`) }\n}\n",
    )
    .expect("it parses");
    assert_eq!(found.globs, ["../../secret/*.js"]);
    let found = ljos_web::script_imports(
        ".pragma library\nfunction later(x) { return import(\"../../secret/\" + x + \".js\"); }\n",
    )
    .expect("it reads");
    assert_eq!(found.globs, ["../../secret/*.js"]);
}

// Vite bundles each kind of module it resolves, not only those the
// compiler compiles: what each imports is read as the bundler reads it.
#[test]
fn every_module_the_bundler_reads_lists_what_it_imports() {
    let modules = [
        (
            "helper.mjs",
            "import a from \"../../secret/a.js\";\nexport * from \"./b.mjs\";\nexport { c } from \"./c.js\";\nexport const later = (x) => import(`../../secret/${x}.js`);\n",
        ),
        (
            "helper.mts",
            "import type { T } from \"./types.ts\";\nimport a from \"../../secret/a.js\";\nexport * from \"./b.mjs\";\nexport { c } from \"./c.js\";\nexport type { D } from \"./d.ts\";\nexport const later = (x: string) => import(`../../secret/${x}.js`);\n",
        ),
        (
            "helper.jsx",
            "import a from \"../../secret/a.js\";\nexport * from \"./b.mjs\";\nexport { c } from \"./c.js\";\nexport const later = (x) => import(`../../secret/${x}.js`);\nexport const view = <div>{a}</div>;\n",
        ),
        (
            "helper.tsx",
            "import type { T } from \"./types.ts\";\nimport a from \"../../secret/a.js\";\nexport * from \"./b.mjs\";\nexport { c } from \"./c.js\";\nexport const later = (x: string) => import(`../../secret/${x}.js`);\nexport const view = <div>{a as T}</div>;\n",
        ),
        (
            "helper.cjs",
            "const a = require(\"../../secret/a.js\");\nmodule.exports = { b: require(\"./b.mjs\"), c: require(\"./c.js\"), asked: (x) => require(x) };\nexports.later = (x) => import(`../../secret/${x}.js`);\n",
        ),
        (
            "helper.cts",
            "import a = require(\"../../secret/a.js\");\nconst b: unknown = require(\"./b.mjs\");\nconst c = require(\"./c.js\") as unknown;\nexport const later = (x: string) => import(`../../secret/${x}.js`);\n",
        ),
    ];
    for (name, source) in modules {
        assert!(ljos_web::is_plain_module(name), "{name}");
        let found = ljos_web::plain_module_imports(source, name).expect("it parses");
        assert_eq!(
            found.paths,
            ["../../secret/a.js", "./b.mjs", "./c.js"],
            "{name}"
        );
        assert_eq!(found.globs, ["../../secret/*.js"], "{name}");
        assert!(found.modules.is_empty(), "{name}");
    }
    for name in [
        "later.js",
        "later.ts",
        "later.lts",
        "Page.qml",
        "types.d.mts",
        "types.d.cts",
        "data.json",
    ] {
        assert!(!ljos_web::is_plain_module(name), "{name}");
    }
}

#[test]
fn a_module_the_bundler_reads_that_does_not_parse_says_where() {
    let errors = ljos_web::plain_module_imports("export const = 1;\n", "broken.mjs")
        .expect_err("it does not parse");
    assert!(!errors.is_empty());
}

// What only names a type is erased before the bundler reads anything, in a
// TypeScript module as in a plain one, so it is not listed.
#[test]
fn a_module_s_type_only_imports_are_not_listed() {
    let source = "import type { T } from \"../../secret/types.ts\";\nexport type { U } from \"../../secret/u.ts\";\nimport { a } from \"./a.ts\";\nexport const b: T = a;\n";
    let found = ljos_web::module_imports(source, "later.ts").expect("it parses");
    assert_eq!(found.paths, ["./a.ts"]);
}
