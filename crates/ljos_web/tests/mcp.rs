//! The schemas of an application's own MCP tools (`McpTool`, `Ljos.Mcp`):
//! what a tool of a `.ljos` file takes and gives is the types of its
//! `call`, written on the tool as ljos-ui's compiler writes them natively
//! (its `features/tooling/mcp/app-tools.feature`).
#![cfg(feature = "schemas")]

use std::{
    path::{Path, PathBuf},
    process::{Command, Output},
};

use ljos_web::given::{Request, compile};

/// What `file` compiles to, with the project's other files beside it.
fn code(files: &[(&str, &str)], file: &str) -> String {
    let page = compile(&Request {
        files: files
            .iter()
            .map(|(path, text)| (path.to_string(), text.to_string()))
            .collect(),
        entry: file.to_string(),
        ..Request::default()
    })
    .unwrap_or_else(|diagnostics| panic!("the page compiles: {diagnostics:?}"));
    page.modules
        .iter()
        .find(|module| module.file == file)
        .expect("the entry is compiled")
        .code
        .clone()
}

/// The schemas `code` has under `property`, in the order written.
fn schemas(code: &str, property: &str) -> Vec<serde_json::Value> {
    texts(code, property)
        .iter()
        .map(|text| serde_json::from_str(text).unwrap_or_else(|e| panic!("{text}: {e}")))
        .collect()
}

/// The text of each `property: "…"` in `code`.
fn texts(code: &str, property: &str) -> Vec<String> {
    let named = format!("{property}: ");
    code.match_indices(&named)
        .map(|(at, _)| {
            let literal = &code[at + named.len()..];
            let quote = literal.chars().next().expect("a value");
            assert!(matches!(quote, '"' | '\'' | '`'), "a text: {literal}");
            let mut text = String::new();
            let mut rest = literal[1..].chars();
            while let Some(character) = rest.next() {
                match character {
                    '\\' => text.extend(rest.next()),
                    end if end == quote => break,
                    other => text.push(other),
                }
            }
            text
        })
        .collect()
}

const RENAME: &str = r#"import Ljos.Mcp
import Ljos.Ui

Item {
    id: root
    property string title: "Untitled"
    McpTool {
        name: "rename"
        description: "Gives the document a new title."
        call: (args: { title: string; note?: string }): { title: string; length: number } => {
            root.title = args.title
            return { title: root.title, length: root.title.length }
        }
    }
}
"#;

#[test]
fn a_tools_schemas_are_the_types_of_its_call() {
    let code = code(&[("Main.ljos", RENAME)], "Main.ljos");
    // In the order the types have them, as natively: a person reads them.
    assert_eq!(
        texts(&code, "inputSchema"),
        [
            r#"{"type":"object","properties":{"title":{"type":"string"},"note":{"type":"string"}},"required":["title"],"additionalProperties":false}"#
        ],
        "{code}"
    );
    assert_eq!(
        texts(&code, "outputSchema"),
        [
            r#"{"type":"object","properties":{"title":{"type":"string"},"length":{"type":"number"}},"required":["title","length"]}"#
        ],
        "{code}"
    );
}

#[test]
fn a_call_that_gives_nothing_has_no_output_schema_and_one_that_promises_has_what_it_promises() {
    let code = code(
        &[(
            "Main.ljos",
            r#"import Ljos.Mcp
import Ljos.Ui

Item {
    McpTool { name: "clear"; description: "Clears."; call: (args: {}): void => {} }
    McpTool { name: "close"; description: "Closes."; call: async (args: {}): Promise<boolean> => true }
}
"#,
        )],
        "Main.ljos",
    );
    assert_eq!(schemas(&code, "inputSchema").len(), 2, "{code}");
    assert_eq!(
        schemas(&code, "outputSchema"),
        [serde_json::json!({ "type": "boolean" })],
        "{code}"
    );
}

#[test]
fn a_schema_written_by_hand_stays() {
    let code = code(
        &[(
            "Main.ljos",
            r#"import Ljos.Mcp
import Ljos.Ui

Item {
    McpTool {
        name: "any"; description: "Takes any object."
        inputSchema: '{"type": "object"}'
        call: (args: { title: string }): string => args.title
    }
}
"#,
        )],
        "Main.ljos",
    );
    assert_eq!(
        texts(&code, "inputSchema"),
        [r#"{"type": "object"}"#],
        "{code}"
    );
    assert_eq!(texts(&code, "outputSchema"), [r#"{"type":"string"}"#]);
}

/// `Filter` is `filter.lts`'s, whose `Kind` is `kind.ts`'s, and the page
/// imports nothing of either.
const TYPED: [(&str, &str); 3] = [
    (
        "Main.ljos",
        r#"import Ljos.Mcp
import Ljos.Ui
import type * as Types from "./types/filter.lts"

Item {
    McpTool { name: "find"; description: "Finds."; call: (args: Types.Filter): void => {} }
}
"#,
    ),
    (
        "types/filter.lts",
        r#"import type { Kind } from "./kind.ts"
export type Filter = { kind: Kind }
"#,
    ),
    ("types/kind.ts", "export type Kind = \"dot\" | \"dash\";\n"),
];

#[test]
fn a_type_of_a_module_is_read_there() {
    let code = code(&TYPED, "Main.ljos");
    assert_eq!(
        schemas(&code, "inputSchema"),
        [serde_json::json!({
            "type": "object",
            "properties": { "kind": { "type": "string", "enum": ["dot", "dash"] } },
            "required": ["kind"],
            "additionalProperties": false,
        })],
        "{code}"
    );
}

/// A component of the project's own that is a tool: the schemas are on the
/// object that has the `call`, wherever it is written.
#[test]
fn a_component_built_on_a_tool_has_the_schemas_where_its_call_is() {
    let tool = r#"import Ljos.Mcp

McpTool { description: "Of the project." }
"#;
    let main = r#"import Ljos.Ui

Item {
    ProjectTool { name: "go"; call: (args: { row: number }): void => {} }
}
"#;
    let code = code(
        &[("Main.ljos", main), ("ProjectTool.ljos", tool)],
        "Main.ljos",
    );
    assert_eq!(
        schemas(&code, "inputSchema"),
        [serde_json::json!({
            "type": "object",
            "properties": { "row": { "type": "number" } },
            "required": ["row"],
            "additionalProperties": false,
        })],
        "{code}"
    );
}

/// A `.qml` file has no types on its functions: its tools take any object
/// unless their schemas are written by hand, as natively.
#[test]
fn a_qml_files_tool_has_only_the_schemas_written_on_it() {
    let code = code(
        &[(
            "Main.qml",
            r#"import QtQuick
import Ljos.Mcp

Item {
    McpTool { name: "any"; description: "Takes any object."; call: (args) => args }
}
"#,
        )],
        "Main.qml",
    );
    assert!(!code.contains("Schema"), "{code}");
}

/// `Main.ljos` of a project of `files`, compiled by `qmlc` with `args`.
fn qmlc(name: &str, files: &[(&str, &str)], args: &[&str]) -> (PathBuf, Output) {
    let dir = Path::new(env!("CARGO_TARGET_TMPDIR"))
        .join("mcp")
        .join(name);
    let _ = std::fs::remove_dir_all(&dir);
    for (path, text) in files {
        let path = dir.join(path);
        std::fs::create_dir_all(path.parent().expect("in the project")).expect("writable");
        std::fs::write(path, text).expect("writable");
    }
    let output = Command::new(env!("CARGO_BIN_EXE_qmlc"))
        .arg("--root")
        .arg(&dir)
        .args(args)
        .arg(dir.join("Main.ljos"))
        .env_remove("QML_IMPORT_PATH")
        .env("QT_INSTALL_QML", dir.join("no-qt-here"))
        .output()
        .expect("qmlc runs");
    (dir.canonicalize().expect("there"), output)
}

fn records(output: &Output) -> Vec<serde_json::Value> {
    String::from_utf8_lossy(&output.stderr)
        .lines()
        .filter(|line| line.starts_with('{'))
        .map(|line| serde_json::from_str(line).unwrap_or_else(|e| panic!("{line}: {e}")))
        .collect()
}

/// The files the one record of `output` says the schemas in `dir` come from,
/// by their paths there, in order.
fn read_from(dir: &Path, output: &Output) -> Vec<String> {
    assert!(output.status.success(), "{output:?}");
    let records = records(output);
    assert_eq!(records.len(), 1, "{output:?}");
    assert!(records[0].get("failed").is_none(), "{output:?}");
    let mut read: Vec<String> = records[0]["read"]
        .as_array()
        .expect("a list")
        .iter()
        .map(|file| Path::new(file.as_str().expect("a path")))
        .map(|file| file.strip_prefix(dir).expect("in the project"))
        .map(|file| file.display().to_string())
        .collect();
    read.sort_unstable();
    read
}

/// What a build watches: the schemas are others when one of these changes,
/// and the compiled module names none of them. The project has no
/// `context.d.ts`, which made would be read.
#[test]
fn qmlc_says_which_files_the_schemas_come_from() {
    let (dir, output) = qmlc("read", &TYPED, &["--schemas-json"]);
    assert_eq!(
        read_from(&dir, &output),
        ["context.d.ts", "types/filter.lts", "types/kind.ts"]
    );
    // Asked of nothing, it says nothing.
    let (_, quiet) = qmlc("quiet", &TYPED, &[]);
    assert!(quiet.stderr.is_empty(), "{quiet:?}");
}

/// Each kind of file the types are read from, some with one a selector puts
/// in its place: the file named is the one read, and one that a selector
/// would have in its place is named too, as it is read once it is made.
#[test]
fn qmlc_names_the_file_a_selector_chose_and_those_it_would_choose() {
    let files = [
        (
            "Main.ljos",
            r#"import Ljos.Mcp
import Ljos.Ui
import type * as Types from "./types/filter.lts"
import * as Shapes from "./shapes.js"

Item {
    property int count: Shapes.count()
    McpTool { name: "find"; description: "Finds."; call: (args: Types.Filter): void => {} }
}
"#,
        ),
        ("+web/context.d.ts", "declare const appName: string;\n"),
        (
            "types/filter.lts",
            "export type Filter = { all: boolean }\n",
        ),
        ("types/+web/filter.lts", TYPED[1].1),
        TYPED[2],
        ("shapes.js", "export function count() { return 2 }\n"),
        (
            "+web/shapes.d.ts",
            "export declare function count(): number;\n",
        ),
    ];
    let (dir, output) = qmlc("selected", &files, &["--select", "web", "--schemas-json"]);
    assert_eq!(
        read_from(&dir, &output),
        [
            "+web/context.d.ts",
            "+web/shapes.d.ts",
            "+web/shapes.js",
            "shapes.js",
            "types/+web/filter.lts",
            "types/+web/kind.ts",
            "types/kind.ts",
        ]
    );
    let code = String::from_utf8_lossy(&output.stdout).into_owned();
    assert_eq!(
        schemas(&code, "inputSchema")[0]["required"],
        serde_json::json!(["kind"]),
        "the types are the chosen file's: {code}"
    );
}

/// The page compiles without a module it imports only types of, and its tool
/// takes any object: made again, the module is one the schemas come from.
#[test]
fn qmlc_names_a_module_of_types_that_is_not_there() {
    let (dir, output) = qmlc("missing", &TYPED[..1], &["--schemas-json"]);
    assert_eq!(
        read_from(&dir, &output),
        ["context.d.ts", "types/filter.lts"]
    );
    let (dir, output) = qmlc("missing-its-own", &TYPED[..2], &["--schemas-json"]);
    assert_eq!(
        read_from(&dir, &output),
        ["context.d.ts", "types/filter.lts", "types/kind.ts"]
    );
}

/// A comment may stand wherever a space may.
#[test]
fn a_call_with_a_comment_before_its_colon_has_its_types_schemas() {
    for between in [
        "",
        " ",
        " /* the title */ ",
        " // the title\n        ",
        "/**/ // :\n /* : */",
    ] {
        let main = format!(
            "import Ljos.Mcp\nimport Ljos.Ui\n\nItem {{\n    McpTool {{\n        name: \"rename\"\n        description: \"Renames.\"\n        call{between}: (args: {{ title: string }}): void => {{}}\n    }}\n}}\n"
        );
        let code = code(&[("Main.ljos", &main)], "Main.ljos");
        assert_eq!(schemas(&code, "inputSchema").len(), 1, "{main}\n{code}");
    }
}
