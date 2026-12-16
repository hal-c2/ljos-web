import QtQuick
import QtQuick.Templates as T

// Items in a window's overlay that are not popups, as a Toaster's stack
// is: one that takes presses takes them, and what takes none lets them
// through to what is under it.
Item {
    id: root
    width: 400
    height: 300
    property var log: []

    function take() { const l = log; log = []; return l }
    function note(what) { log.push(what) }
    function state() { return [kept.parent === T.Overlay.overlay, bare.parent === T.Overlay.overlay] }
    // Into the overlay once the scene is in its window: before then it has
    // no overlay.
    function step(i) { kept.parent = T.Overlay.overlay; bare.parent = T.Overlay.overlay }

    MouseArea {
        anchors.fill: parent
        onPressed: root.note("under pressed")
        onClicked: root.note("under clicked")
    }
    Item {
        id: kept
        x: 100; y: 100; width: 80; height: 40
        MouseArea {
            anchors.fill: parent
            onPressed: root.note("kept pressed")
            onClicked: root.note("kept clicked")
        }
    }
    Rectangle {
        id: bare
        x: 200; y: 100; width: 80; height: 40
        color: "gold"
    }
}
