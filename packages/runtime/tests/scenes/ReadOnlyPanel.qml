import QtQuick

// What a file may give a value, beside what it may not (readonly.qml): a
// Behavior is set on each.
Text {
    id: panel

    property bool playing
    property real energy: panel.playing ? 1 : 0.18
    // Text's own is read-only, and this one takes its place.
    property real contentWidth: 3
    required property real asked
    readonly property real pixelSize: 5
    property alias open: inner.size
    property alias chained: holder.open

    Item { id: inner; property real size: 10 }
    Item { id: holder; property alias open: inner.size }

    Behavior on energy { NumberAnimation { duration: 20 } }
    Behavior on contentWidth { NumberAnimation { duration: 20 } }
    Behavior on asked { NumberAnimation { duration: 20 } }
    Behavior on open { NumberAnimation { duration: 20 } }
    Behavior on chained { NumberAnimation { duration: 20 } }
    font { Behavior on pixelSize { NumberAnimation { duration: 20 } } }
}
