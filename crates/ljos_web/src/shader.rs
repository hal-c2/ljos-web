//! A shader file is a type (ljos-ui docs/DIALECT.md §4.14): `import
//! "ripple.wgsl" as Ripple` names a `ShaderItem` drawn with the file, whose
//! properties are the file's uniforms, typed as it declares them, and its
//! textures, which are items. As in ljos-ui (`ljos_compiler::shader`), the
//! type is a Ljós file keyed under the shader, `ripple.wgsl/Shader`, made
//! here and never on any disk, so the front end, the lowering and the
//! bundler read it as any other file.
//!
//! What the page draws is the shader compiled: the `.ljsh` ljos-ui's
//! `ljos shaders` writes (WGSL for WebGPU, GLSL ES 300 for WebGL 2, and
//! where each uniform is), made by the build beside the module. A prebuilt
//! one beside the source (`ripple.wgsl.ljsh`) is taken as ljos-ui takes it,
//! and is all a build without naga (the compiler as wasm) can draw.

use ljos_shader::{Compiled, Stage, Type, read_artifact, write_artifact};

/// The name of the file a shader's type is, under the shader's key.
pub const TYPE: &str = ljos_front::types::SHADER_TYPE;

/// Whether the path names a shader a file imports as a type, or a
/// `ShaderItem` draws: its source, or what was made of it.
pub fn is_shader(path: &str) -> bool {
    ljos_front::project::is_shader(path) || path.ends_with(".ljsh")
}

/// The shader whose type the file at `path` is, when it is one
/// (`effects/ripple.wgsl/Shader.ljos` is `effects/ripple.wgsl`'s).
pub fn type_of(path: &str) -> Option<&str> {
    let shader = path
        .strip_suffix(".ljos")?
        .strip_suffix(TYPE)?
        .strip_suffix('/')?;
    ljos_front::project::is_shader(shader).then_some(shader)
}

/// The prebuilt `.ljsh` of the shader at `path`, as ljos-ui finds it.
pub fn prebuilt(path: &str) -> String {
    format!("{path}.ljsh")
}

/// The text of the type the shader called `name` (`ripple.wgsl`) is: its
/// uniforms read from `source`, or from the prebuilt `artifact` where this
/// build cannot read a source. A shader neither reads is still a type, of
/// no uniforms: the item says why in its `state` once it is drawn.
pub fn type_text(name: &str, source: Option<&str>, artifact: Option<&str>) -> String {
    let declared = source
        .and_then(|source| reflected(name, source))
        .or_else(|| artifact.and_then(|text| from_artifact(text).ok()))
        .unwrap_or_default();
    let mut lines = vec![
        "import Ljos.Core".to_string(),
        "import Ljos.Ui".to_string(),
        String::new(),
        "ShaderItem {".to_string(),
        // The file's directory is the shader's key, so the shader is one up
        // from it. `url` takes it from this file, as ljos-ui writes it.
        format!("    shader: url(\"../{name}\")"),
    ];
    for (property, ty) in &declared.uniforms {
        lines.push(format!("    property {ty} {property}"));
    }
    for texture in &declared.textures {
        lines.push(format!("    property Item {texture}"));
    }
    lines.push("}".to_string());
    lines.push(String::new());
    lines.join("\n")
}

/// A shader's properties: each uniform with its type's name, and the
/// textures.
#[derive(Debug, Default, PartialEq)]
struct Declared {
    uniforms: Vec<(String, &'static str)>,
    textures: Vec<String>,
}

#[cfg(feature = "shaders")]
fn reflected(name: &str, source: &str) -> Option<Declared> {
    let language = ljos_shader::Language::of(name)?;
    let reflected = ljos_shader::reflect(source, language).ok()?;
    Some(Declared {
        uniforms: reflected
            .uniforms
            .into_iter()
            .map(|uniform| (uniform.name, uniform.ty.name()))
            .collect(),
        textures: reflected.textures,
    })
}

#[cfg(not(feature = "shaders"))]
fn reflected(_name: &str, _source: &str) -> Option<Declared> {
    None
}

/// What the item gives every shader, which no property sets: Qt's two and
/// the item's size, and the WGSL prelude's (ljos-ui `ITEM_MEMBERS`).
const GIVEN: [&str; 6] = [
    ljos_shader::MATRIX_MEMBER,
    ljos_shader::OPACITY_MEMBER,
    ljos_shader::SIZE_MEMBER,
    "width",
    "height",
    "opacity",
];

/// A prebuilt shader's properties, read from where its blocks put each
/// uniform: what reflection gives, less what only the source says (a
/// `// @ljos color` mark), so a `vec4` is a colour by its name alone.
fn from_artifact(text: &str) -> Result<Declared, String> {
    let stages = read_artifact(text)?;
    let mut declared = Declared::default();
    for stage in &stages {
        for block in &stage.blocks {
            for member in &block.members {
                let name = member.name.rsplit('.').next().unwrap_or(&member.name);
                if GIVEN.contains(&member.name.as_str())
                    || GIVEN.contains(&name)
                    || declared.uniforms.iter().any(|(known, _)| known == name)
                {
                    continue;
                }
                declared
                    .uniforms
                    .push((name.to_string(), type_name(name, member.ty)));
            }
        }
        for sampler in &stage.samplers {
            if !declared.textures.contains(&sampler.name) {
                declared.textures.push(sampler.name.clone());
            }
        }
    }
    Ok(declared)
}

fn type_name(name: &str, ty: Type) -> &'static str {
    match ty {
        Type::Float => "real",
        Type::Int | Type::Uint => "int",
        Type::Vec(2) => "vector2d",
        Type::Vec(3) => "vector3d",
        Type::Vec(4) if name.ends_with("Color") || name.ends_with("color") => "color",
        Type::Vec(4) => "vector4d",
        Type::Mat {
            columns: 4,
            rows: 4,
        } => "matrix4x4",
        _ => "var",
    }
}

/// The `.ljsh` the page draws the shader `name` with: both stages, the one
/// a file leaves out being Qt's default vertex stage, each block where the
/// program's one buffer has it. `vertex` is a GLSL file's `.vert` beside
/// it. An artifact (`name` ending `.ljsh`) is read and made whole the same
/// way. The error is what the item's `state` says.
pub fn artifact(name: &str, source: &str, vertex: Option<&str>) -> Result<String, String> {
    let mut stages = if name.ends_with(".ljsh") {
        read_artifact(source)?
    } else {
        compiled(name, source, vertex)?
    };
    let fragment = stages
        .iter()
        .position(|stage| stage.stage == Stage::Fragment)
        .map(|at| stages.remove(at))
        .ok_or_else(|| format!("{name} has no fragment stage"))?;
    let vertex = stages
        .into_iter()
        .find(|stage| stage.stage == Stage::Vertex)
        .map(std::sync::Arc::new)
        .unwrap_or_else(ljos_shader::default_vertex);
    let program = ljos_shader::Program::new(vertex, std::sync::Arc::new(fragment))
        .map_err(|error| error.to_string())?;
    Ok(write_artifact(&[
        (*program.vertex).clone(),
        (*program.fragment).clone(),
    ]))
}

#[cfg(feature = "shaders")]
fn compiled(name: &str, source: &str, vertex: Option<&str>) -> Result<Vec<Compiled>, String> {
    let mut stages = ljos_shader::compile_file(name, source)
        .ok_or_else(|| format!("{name} is no shader: a shader is a .wgsl or a .frag file"))?
        .map_err(|error| error.to_string())?;
    if let Some(vertex) = vertex.filter(|_| !stages.iter().any(|s| s.stage == Stage::Vertex)) {
        stages
            .push(ljos_shader::compile(vertex, Stage::Vertex).map_err(|error| error.to_string())?);
    }
    Ok(stages)
}

#[cfg(not(feature = "shaders"))]
fn compiled(name: &str, _source: &str, _vertex: Option<&str>) -> Result<Vec<Compiled>, String> {
    Err(format!(
        "this build compiles no shaders: give {} beside {name}, as `ljos shaders` writes it",
        prebuilt(name)
    ))
}

/// The `.ljsh` of a shader that did not compile: no stages, and why, which
/// the item's `state` says. The build goes on, as a page whose shader is
/// wrong still shows everything else.
pub fn failed(log: &str) -> String {
    let mut text = serde_json::json!({ "format": 2, "stages": [], "error": log }).to_string();
    text.push('\n');
    text
}

#[cfg(test)]
mod tests {
    use super::*;

    const RIPPLE: &str = "struct Params { time: f32, tintColor: vec4f, width: f32 }
        @group(1) @binding(0) var<uniform> params: Params;
        @group(1) @binding(1) var source: texture_2d<f32>;
        @group(1) @binding(2) var sourceSampler: sampler;
        @fragment fn fragment(@location(0) uv: vec2f) -> @location(0) vec4f {
            return textureSample(source, sourceSampler, uv + vec2f(params.time))
                * params.tintColor * params.width * ljos.opacity;
        }";

    #[test]
    fn a_type_file_names_its_shader() {
        assert_eq!(
            type_of("effects/ripple.wgsl/Shader.ljos"),
            Some("effects/ripple.wgsl")
        );
        assert_eq!(type_of("glow.frag/Shader.ljos"), Some("glow.frag"));
        assert_eq!(type_of("parts/Shader.ljos"), None);
        assert_eq!(type_of("ripple.wgsl"), None);
    }

    #[cfg(feature = "shaders")]
    #[test]
    fn a_wgsl_file_is_a_shader_item_of_its_uniforms_and_textures() {
        assert_eq!(
            type_text("ripple.wgsl", Some(RIPPLE), None),
            "import Ljos.Core\nimport Ljos.Ui\n\nShaderItem {\n    shader: url(\"../ripple.wgsl\")\n    \
             property real time\n    property color tintColor\n    \
             property Item source\n}\n"
        );
    }

    #[cfg(feature = "shaders")]
    #[test]
    fn a_prebuilt_shader_is_the_same_type() {
        let made = artifact("ripple.wgsl", RIPPLE, None).unwrap();
        assert_eq!(
            type_text("ripple.wgsl", None, Some(&made)),
            type_text("ripple.wgsl", Some(RIPPLE), None)
        );
    }

    #[test]
    fn a_shader_that_does_not_read_is_a_type_of_no_uniforms() {
        assert_eq!(
            type_text("broken.frag", Some("this is not GLSL"), None),
            "import Ljos.Core\nimport Ljos.Ui\n\nShaderItem {\n    shader: url(\"../broken.frag\")\n}\n"
        );
    }

    #[cfg(feature = "shaders")]
    #[test]
    fn the_artifact_has_both_stages_placed_in_one_buffer() {
        let made = read_artifact(&artifact("ripple.wgsl", RIPPLE, None).unwrap()).unwrap();
        assert_eq!(
            made.iter().map(|stage| stage.stage).collect::<Vec<_>>(),
            [Stage::Vertex, Stage::Fragment]
        );
        let own = made[1]
            .blocks
            .iter()
            .find(|block| block.group == 1)
            .unwrap();
        assert_eq!(own.offset, 256);
        assert!(made[1].es300.starts_with("#version 300 es"));
        assert!(!made[1].wgsl.is_empty());
    }

    #[cfg(feature = "shaders")]
    #[test]
    fn a_shader_that_does_not_compile_says_why() {
        let error = artifact("broken.wgsl", "fn nothing(", None).unwrap_err();
        assert!(!error.is_empty());
        let failed: serde_json::Value = serde_json::from_str(&failed(&error)).unwrap();
        assert_eq!(failed["stages"], serde_json::json!([]));
        assert_eq!(failed["error"], serde_json::json!(error));
    }
}
