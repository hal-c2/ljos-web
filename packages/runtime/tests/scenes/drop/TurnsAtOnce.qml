import QtQuick
import Shop

// Turns.qml, whose signal is given by a value the use itself sets, while
// the use is still being made.
Basket {
    id: basket
    objectName: "turns"
    onBoughtChanged: NumberAnimation { target: basket; property: "rotation"; from: 1; to: 300; duration: 20000; loops: Animation.Infinite }
    bought: 5
}
