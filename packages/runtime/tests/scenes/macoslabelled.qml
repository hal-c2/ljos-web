import QtQuick
import QtQuick.Controls.macOS

Item {
    width: 200
    height: 100
    Button { id: labelled; text: "OK" }
    Button { id: held; y: 50; width: 100; height: 40; text: "OK" }
    function reads() { return [labelled.implicitHeight, labelled.leftPadding] }
    function heldReads() { return [held.down, String(held.background.color)] }
}
