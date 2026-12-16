#version 440

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    vec4 tint;
    float scale;
} ubuf;

// The tint left of `scale`, blue right of it: a uniform named as the
// item's own property, which the effect declares over the item's.
void main() {
    fragColor = (qt_TexCoord0.x < ubuf.scale ? ubuf.tint : vec4(0.0, 0.0, 1.0, 1.0)) * ubuf.qt_Opacity;
}
