import QtQuick
import QtQuick.Controls

// Tumblers and a field: a click on a wheel lands on the wheel's view, not
// on the tumbler.
Item {
    id: root
    width: 400
    height: 300

    property alias field: field
    property alias plain: plain
    property alias clicked: clicked

    TextField { id: field; x: 200; y: 10; width: 150; text: "words here" }
    // Qt's own: it takes focus from Tab alone, and a click on it leaves the
    // focus where it was.
    Tumbler { id: plain; x: 10; y: 10; model: 5; height: 150 }
    // One that asks for clicks too, as a Dial may.
    Tumbler { id: clicked; x: 100; y: 10; model: 5; height: 150; focusPolicy: Qt.StrongFocus }
}
