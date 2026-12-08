import QtQuick

// Qt's ShaderEffect, in a file of Qt's API: Ljos.Ui has no ShaderEffect
// yet, and a `.ljos` file may not import QtQuick, which Ljos.Ui stands
// for (ljos-qt-import). Shader.ljos declares the shader's uniforms on it.
ShaderEffect {}
