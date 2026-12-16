// The tint left of `level`, blue right of it.
struct Params {
    tint: vec4f,
    level: f32,
}
@group(1) @binding(0) var<uniform> params: Params;

@fragment fn fragment(@location(0) uv: vec2f) -> @location(0) vec4f {
    if uv.x < params.level {
        return params.tint * ljos.opacity;
    }
    return vec4f(0.0, 0.0, 1.0, 1.0) * ljos.opacity;
}
