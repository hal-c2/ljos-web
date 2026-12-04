import QtQuick

Rectangle {
    border.width: 2
    border.dash: [3, 1.5]
    border.dashOffset: 1
    Rectangle {
        border { dash: [2, 2]; dashOffset: 2 }
    }
}
