import QtQuick
import QtQuick.Controls

// Controls the keys work, in a Flickable that is taller than its view: a
// key a control acts on moves the control, not the view around it. A
// field's keys are the field's own, the browser's editing.
Item {
    id: root
    width: 400
    height: 300

    property alias view: view
    property alias button: button
    property alias combo: combo
    property alias slider: slider
    property alias range: range
    property alias dial: dial
    property alias spin: spin
    property alias top: top
    property alias tumbler: tumbler
    property alias field: field
    property int clicks: 0
    // Up arrows no control took, which Qt hands on to the items around it.
    property int passedUp: 0

    Flickable {
        id: view
        anchors.fill: parent
        contentHeight: 2000
        // Down the view a little, so a key that scrolled it either way is seen.
        contentY: 100

        // Side by side, so each is within the 300 the scene shows, where a
        // click finds it.
        Flow {
            y: 100
            Keys.onUpPressed: (event) => {
                root.passedUp++
                event.accepted = false
            }
            width: 400
            spacing: 4
            TextField { id: field; text: "words here" }
            Button { id: button; text: "Press"; onClicked: root.clicks++ }
            ComboBox { id: combo; model: ["One", "Two", "Three", "Four"] }
            Slider { id: slider; from: 0; to: 10; stepSize: 1; value: 5 }
            RangeSlider { id: range; from: 0; to: 10; stepSize: 1; first.value: 2; second.value: 8 }
            // A dial takes focus from Tab alone: here a click gives it
            // focus too, as it does the others.
            Dial { id: dial; from: 0; to: 10; stepSize: 1; value: 5; width: 60; height: 60; focusPolicy: Qt.StrongFocus }
            SpinBox { id: spin; from: 0; to: 10; value: 5 }
            // At its end: an arrow held on it has nothing left to step. Its
            // number is a Text, so no field under it keeps keys from the
            // browser.
            SpinBox { id: top; from: 0; to: 3; value: 3; contentItem: Text { text: top.displayText } }
            // As the dial, a click gives it focus.
            Tumbler { id: tumbler; model: 5; height: 100; focusPolicy: Qt.StrongFocus }
        }
    }
}
