import QtQuick

// A Rectangle whose border is dashed: written so by a prerender, and
// taken over by scenes/solidborder.qml, the same box with a solid one.
Rectangle {
    width: 120; height: 40
    color: "transparent"
    border.width: 4; border.color: "#ff0000"
    border.dash: [2, 2]
}
