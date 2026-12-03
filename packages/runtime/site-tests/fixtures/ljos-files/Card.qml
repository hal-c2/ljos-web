import QtQuick

Rectangle {
    property string label
    property color tint: "white"
    width: 160
    height: 40
    radius: 6
    color: tint
    border.color: "#101820"
    border.width: 2

    Text {
        anchors.centerIn: parent
        text: parent.label
        font.pixelSize: 16
    }
}
