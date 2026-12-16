import QtQuick
import Parts

// The same site with its cards in a module of its own, and a function
// that makes objects from QML text through an object other than `Qt`:
// the pass cannot follow that, so it keeps this file and the cards it
// uses (the whole site), and it is built as written under
// `compat: "lower"` too.
Rectangle {
    id: page
    property int taps: 0
    function copy(q) { return q.createQmlObject("import QtQuick; Item {}", this) }
    width: 320
    height: 200
    color: "#20304a"

    Column {
        anchors.centerIn: parent
        spacing: 12
        Card { label: "taps " + page.taps; tint: "#f0c040" }
        Card { label: "lowered"; tint: "#60b0f0" }
    }

    MouseArea {
        anchors.fill: parent
        onClicked: page.taps += 1
    }
}
