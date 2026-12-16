// Green, pinched in at the middle row by `squeeze`: a curve, which only a
// grid of more than one row shows.
struct Params {
    squeeze: f32,
}
@group(1) @binding(0) var<uniform> params: Params;

struct VertexOut {
    @builtin(position) at: vec4f,
    @location(0) uv: vec2f,
}

@vertex fn vertex(@location(0) p: vec4f, @location(1) t: vec2f) -> VertexOut {
    let pinch = 1.0 - params.squeeze * sin(t.y * 3.14159265);
    return VertexOut(ljos.matrix * vec4f(p.x * pinch, p.y, p.z, p.w), t);
}

@fragment fn fragment(@location(0) uv: vec2f) -> @location(0) vec4f {
    return vec4f(0.0, 1.0, 0.0, 1.0) * ljos.opacity;
}
