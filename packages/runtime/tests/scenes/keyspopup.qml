import QtQuick
import QtQuick.Controls

// A popup that has the keys, on a page that scrolls: the keys are the
// popup's, and nothing under it has them.
Item {
    id: root
    width: 400
    height: 300

    property alias popup: popup
    // Keys that went past the popup: Qt's take every one.
    property int passed: 0

    Keys.onPressed: (event) => root.passed++

    Popup {
        id: popup
        x: 20
        y: 40
        width: 200
        height: 120
        focus: true
        closePolicy: Popup.CloseOnEscape
        contentItem: Text { text: "Words in a popup" }
    }
}
