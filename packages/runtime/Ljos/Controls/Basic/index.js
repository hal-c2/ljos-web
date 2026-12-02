// Ljos.Controls.Basic has the same types that draw nothing as Ljos.Controls.
export * from "../index.js";
// Its controls are Qt's Basic style's, and draw in Basic's colours: what
// `qml_compat` lowers `import QtQuick.Controls` to must look as it did.
import "../../../QtQuick/Controls/Basic/index.js";
