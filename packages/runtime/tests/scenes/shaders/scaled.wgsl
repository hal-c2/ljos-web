// The tint left of `scale`, blue right of it: a uniform named as an
// item's own property, which the item's file declares over the item's.
struct Params {
    tint: vec4f,
    scale: f32,
}
@group(1) @binding(0) var<uniform> params: Params;

@fragment fn fragment(@location(0) uv: vec2f) -> @location(0) vec4f {
    if uv.x < params.scale {
        return params.tint * ljos.opacity;
    }
    return vec4f(0.0, 0.0, 1.0, 1.0) * ljos.opacity;
}
