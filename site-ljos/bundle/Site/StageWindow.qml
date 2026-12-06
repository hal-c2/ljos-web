import QtQuick

// Qt's WindowContainer, in a file of Qt's API: Ljos.Ui has no
// WindowContainer yet, and a `.ljos` file may not import QtQuick, which
// Ljos.Ui stands for (ljos-qt-import). CodeBlock.ljos lays it over its
// stage for an example that opens a window of its own.
WindowContainer {}
