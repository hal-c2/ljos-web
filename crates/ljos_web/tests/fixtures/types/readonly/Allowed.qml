import QtQuick
import QtQuick.Controls

// None of these is a read-only property's value: an object's own
// declaration, one that takes the place of its type's, a list, a member of
// an object the type makes, what a target names as the program runs.
Item {
    id: root
    Text {
        id: text
        property real contentWidth: 3
        readonly property real pixelSize: 5
        property alias paintedWidth: badge.level
        anchors.fill: parent
        Behavior on contentWidth { NumberAnimation { duration: 100 } }
        font { Behavior on pixelSize { NumberAnimation { duration: 100 } } }
    }
    Badge {
        id: badge
        open: 4
        corner.bold: true
        implicitWidth: 8
        shown: [text]
        Behavior on open { NumberAnimation { duration: 100 } }
    }
    TextField { implicitWidth: 90 }
    Row { id: row }
    states: State {
        name: "on"
        PropertyChanges { target: row; implicitWidth: 500 }
        PropertyChanges { badge.level: 5; text.font.bold: true }
    }
    Binding { target: row; property: "implicitWidth"; value: 99 }
    Binding { badge.open: 7 }
}
