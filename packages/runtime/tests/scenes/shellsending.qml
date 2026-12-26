import QtQuick
import Ljos.Blocks
// A shell in what goes, that throws as it is told, and one with a fallback
// that says when it is made.
Item {
  objectName: "root"
  property alias page: page
  Loader {
    id: page
    sourceComponent: Item {
      ShellLoader { objectName: "loader"; source: "blocks/Ending.qml"; fallback: "blocks/Standby.qml" }
    }
  }
}
