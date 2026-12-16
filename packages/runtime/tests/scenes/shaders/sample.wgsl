// The picture `source`, `tiles` times over, at the mipmap level `level`.
struct Params {
    tiles: f32,
    level: f32,
}
@group(1) @binding(0) var<uniform> params: Params;
@group(1) @binding(1) var source: texture_2d<f32>;
@group(1) @binding(2) var sourceSampler: sampler;

@fragment fn fragment(@location(0) uv: vec2f) -> @location(0) vec4f {
    return textureSampleLevel(source, sourceSampler, uv * params.tiles, params.level) * ljos.opacity;
}
