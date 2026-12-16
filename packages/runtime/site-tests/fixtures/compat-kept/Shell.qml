import QtQuick
import Parts as P

// The same site with its cards in a module of its own, named under a
// name: the pass keeps that group (the whole site), so it is built as
// written under `compat: "lower"` too.
Rectangle {
    id: page
    property int taps: 0
    width: 320
    height: 200
    color: "#20304a"

    Column {
        anchors.centerIn: parent
        spacing: 12
        P.Card { label: "taps " + page.taps; tint: "#f0c040" }
        P.Card { label: "lowered"; tint: "#60b0f0" }
    }

    MouseArea {
        anchors.fill: parent
        onClicked: page.taps += 1
    }
}
