import QtQuick

// Qt's QML, as a Qt project writes it: built kept and built under
// `compat: "lower"` (docs/LJOS_WEB.md A35), it draws and acts the same.
Rectangle {
    id: page
    property int taps: 0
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
