//! A shader file imported as a type (`import "ripple.wgsl" as Ripple`):
//! the type is a `ShaderItem` of its uniforms, and the shader is the
//! `.ljsh` it is drawn with, as qmlc prints it for the Vite plugin and as
//! the compiler in the page makes it of the texts it is given.

use std::{collections::BTreeMap, path::Path, process::Command};

use ljos_web::given::{Request, compile};

const RIPPLE: &str = "struct Params { time: f32, tintColor: vec4f }
@group(1) @binding(0) var<uniform> params: Params;
@fragment fn fragment(@location(0) uv: vec2f) -> @location(0) vec4f {
    return params.tintColor * params.time * ljos.opacity;
}
";

const MAIN: &str = "import Ljos.Ui
import \"ripple.wgsl\" as Ripple
Ripple { width: 40; height: 40; time: 1; tintColor: \"red\" }
";

/// The `.ljsh` a module that exports its address holds.
fn held(code: &str) -> serde_json::Value {
    let address: String = serde_json::from_str(
        code.strip_prefix("export default ")
            .and_then(|rest| rest.trim_end().strip_suffix(';'))
            .unwrap_or_else(|| panic!("a module of one address: {code}")),
    )
    .expect("a string");
    let text = address
        .strip_prefix("data:application/json,")
        .expect("a data address");
    serde_json::from_str(&unescaped(text)).expect("JSON")
}

fn unescaped(text: &str) -> String {
    let mut bytes = Vec::new();
    let mut rest = text.as_bytes();
    while let Some((&byte, after)) = rest.split_first() {
        if byte == b'%' {
            let hex = std::str::from_utf8(&after[..2]).expect("two digits");
            bytes.push(u8::from_str_radix(hex, 16).expect("hex"));
            rest = &after[2..];
        } else {
            bytes.push(byte);
            rest = after;
        }
    }
    String::from_utf8(bytes).expect("UTF-8")
}

fn given(files: &[(&str, &str)]) -> BTreeMap<String, String> {
    files
        .iter()
        .map(|(name, text)| (name.to_string(), text.to_string()))
        .collect()
}

fn modules(files: BTreeMap<String, String>) -> BTreeMap<String, String> {
    let compiled = compile(&Request {
        files,
        entry: "Main.ljos".into(),
        ..Request::default()
    })
    .unwrap_or_else(|diagnostics| panic!("compiles: {diagnostics:?}"));
    compiled
        .modules
        .into_iter()
        .map(|module| (module.file, module.code))
        .collect()
}

#[test]
fn a_shader_given_as_its_source_is_a_type_and_the_ljsh_it_is_drawn_with() {
    let modules = modules(given(&[("Main.ljos", MAIN), ("ripple.wgsl", RIPPLE)]));
    let names: Vec<_> = modules.keys().map(String::as_str).collect();
    assert_eq!(
        names,
        ["Main.ljos", "ripple.wgsl", "ripple.wgsl/Shader.ljos"]
    );
    let ljsh = held(&modules["ripple.wgsl"]);
    assert_eq!(ljsh["format"], 2);
    let stages: Vec<_> = ljsh["stages"]
        .as_array()
        .expect("stages")
        .iter()
        .map(|stage| stage["stage"].as_str().expect("named"))
        .collect();
    assert_eq!(stages, ["Vertex", "Fragment"]);
    // The type draws the shader one up from it, and its uniforms are its
    // properties.
    let shader_type = &modules["ripple.wgsl/Shader.ljos"];
    assert!(shader_type.contains("../ripple.wgsl"), "{shader_type}");
    assert!(shader_type.contains("ShaderItem"), "{shader_type}");
    assert!(shader_type.contains("tintColor"), "{shader_type}");
}

// What an Effect or a CustomMaterial names is the shader as Qt wrote it,
// which the page reads and puts into a shader of its own: no type draws
// it, so it is the file, not the `.ljsh` the build would make of it.
#[test]
fn a_shader_a_file_names_without_importing_it_is_the_file_as_written() {
    let main = "import Ljos.Ui\nItem { property url by: \"effects/half.frag\" }\n";
    let half = "void MAIN() { FRAGCOLOR = texture(INPUT, INPUT_UV) * 0.5; }\n";
    let modules = modules(given(&[("Main.ljos", main), ("effects/half.frag", half)]));
    let code = &modules["Main.ljos"];
    assert!(!code.contains("import $url"), "{code}");
    assert!(code.contains("new URL(\"effects/half.frag\""), "{code}");
}

#[test]
fn a_shader_given_only_as_its_ljsh_is_drawn_from_it() {
    let made = ljos_web::shader::artifact("ripple.wgsl", RIPPLE, None).expect("compiles");
    let modules = modules(given(&[("Main.ljos", MAIN), ("ripple.wgsl.ljsh", &made)]));
    assert_eq!(
        held(&modules["ripple.wgsl"]),
        serde_json::from_str::<serde_json::Value>(&made).unwrap()
    );
    assert!(modules["ripple.wgsl/Shader.ljos"].contains("tintColor"));
}

#[test]
fn a_shader_that_does_not_compile_is_a_ljsh_that_says_why() {
    let modules = modules(given(&[
        (
            "Main.ljos",
            "import Ljos.Ui\nimport \"wrong.wgsl\" as Wrong\nWrong { }\n",
        ),
        (
            "wrong.wgsl",
            "@fragment fn fragment() -> @location(0) vec4f { return nothing; }\n",
        ),
    ]));
    let ljsh = held(&modules["wrong.wgsl"]);
    assert_eq!(ljsh["stages"], serde_json::json!([]));
    assert!(
        ljsh["error"].as_str().expect("a log").contains("nothing"),
        "{ljsh}"
    );
}

#[test]
fn qmlc_prints_the_ljsh_of_a_shader_and_says_when_it_does_not_compile() {
    let dir = tempdir();
    std::fs::write(dir.join("ripple.wgsl"), RIPPLE).unwrap();
    std::fs::write(dir.join("wrong.wgsl"), "fn nothing(").unwrap();
    let ran = qmlc(&["--shader", &dir.join("ripple.wgsl").to_string_lossy()]);
    assert!(
        ran.status.success(),
        "{}",
        String::from_utf8_lossy(&ran.stderr)
    );
    let printed: serde_json::Value = serde_json::from_slice(&ran.stdout).expect("JSON");
    assert_eq!(printed["format"], 2);
    assert_eq!(printed["stages"].as_array().map(Vec::len), Some(2));

    let ran = qmlc(&["--shader", &dir.join("wrong.wgsl").to_string_lossy()]);
    assert!(!ran.status.success());
    let printed: serde_json::Value = serde_json::from_slice(&ran.stdout).expect("JSON");
    assert_eq!(printed["stages"], serde_json::json!([]));
    assert!(!String::from_utf8_lossy(&ran.stderr).is_empty());
}

#[test]
fn qmlc_compiles_a_file_that_imports_a_shader_and_the_type_it_is() {
    let dir = tempdir();
    std::fs::write(dir.join("ripple.wgsl"), RIPPLE).unwrap();
    std::fs::write(dir.join("Main.ljos"), MAIN).unwrap();
    let root = dir.to_string_lossy().into_owned();
    let ran = qmlc(&["--root", &root, &dir.join("Main.ljos").to_string_lossy()]);
    assert!(
        ran.status.success(),
        "{}",
        String::from_utf8_lossy(&ran.stderr)
    );
    let main = String::from_utf8_lossy(&ran.stdout);
    assert!(main.contains("./ripple.wgsl/Shader.ljos"), "{main}");
    // The type is on no disk: qmlc makes it of the shader.
    let ran = qmlc(&[
        "--root",
        &root,
        &dir.join("ripple.wgsl/Shader.ljos").to_string_lossy(),
    ]);
    assert!(
        ran.status.success(),
        "{}",
        String::from_utf8_lossy(&ran.stderr)
    );
    let shader_type = String::from_utf8_lossy(&ran.stdout);
    assert!(shader_type.contains("../ripple.wgsl"), "{shader_type}");
    assert!(shader_type.contains("ShaderItem"), "{shader_type}");
}

fn qmlc(args: &[&str]) -> std::process::Output {
    Command::new(env!("CARGO_BIN_EXE_qmlc"))
        .args(args)
        .env_remove("QML_IMPORT_PATH")
        .env(
            "QT_INSTALL_QML",
            Path::new(env!("CARGO_TARGET_TMPDIR")).join("no-qt-here"),
        )
        .output()
        .expect("qmlc runs")
}

/// A directory of this test's own under the target's.
fn tempdir() -> std::path::PathBuf {
    use std::sync::atomic::{AtomicUsize, Ordering};
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    let dir = Path::new(env!("CARGO_TARGET_TMPDIR")).join(format!(
        "shaders-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}
