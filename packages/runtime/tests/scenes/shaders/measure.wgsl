// How big the picture `source` is, in pixels, as red and green.
@group(1) @binding(1) var source: texture_2d<f32>;
@group(1) @binding(2) var sourceSampler: sampler;

@fragment fn fragment(@location(0) uv: vec2f) -> @location(0) vec4f {
    let size = vec2f(textureDimensions(source));
    // Sampled, so the texture is one the shader reads.
    let seen = textureSample(source, sourceSampler, uv).a * 0.0;
    return vec4f(size.x / 255.0, size.y / 255.0, seen, 1.0) * ljos.opacity;
}
