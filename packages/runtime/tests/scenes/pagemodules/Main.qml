import QtQuick
import Ljos.Blocks
import Ljos.Controls
import App

// A part the page fetches imports what the page has of its own, as the
// same instances: the page's module `App` and Ljós's controls (#452).
Item {
    objectName: "root"
    property color accent: Theme.accent
    Component.onCompleted: {
        Registry.said = "the page's";
        Theme.accent = "#123456";
    }
    Plugin { objectName: "page-plugin" }
    ShellLoader { id: loader; objectName: "loader"; source: "user/Part.ljos" }
}
