import QtQuick

// Qt's ShaderEffect, in a file of Qt's API: Ljos.Ui has no ShaderEffect
// yet, and a `.ljos` file may not import QtQuick, which Ljos.Ui stands
// for (ljos-qt-import). Shader.ljos declares the shader's uniforms on it
// and reads its status through these two, which need Qt's enum.
ShaderEffect {
    readonly property bool compiled: status === ShaderEffect.Compiled
    readonly property bool failed: status === ShaderEffect.Error
}
