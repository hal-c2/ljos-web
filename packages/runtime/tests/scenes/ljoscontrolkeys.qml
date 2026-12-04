// The keyboard switches of Ljós's own buttons and sliders (#283): what is
// expected is what ljos-ui's engine answers (features/controls/
// ljos-button-keys.feature, ljos-style-range-slider.feature), and with a
// switch off, what Qt 6's own styles do.
import QtQuick
import QtQuick.Templates as T
import QtQuick.Controls.Basic as QB
import Ljos.Controls

Item {
    id: root
    width: 800
    height: 600

    property var log: []
    function note(what) { log.push(what) }
    function take() { const was = log; log = []; return was }

    property alias button: button
    property alias tool: tool
    property alias round: round
    property alias tab: tab
    property alias delegate: delegate
    property alias check: check
    property alias toggle: toggle
    property alias radio: radio
    property alias basic: basic
    property alias basicCheck: basicCheck
    property alias own: own
    property alias plain: plain
    property alias turning: turning
    property alias menu: menu
    property alias slider: slider
    property alias mirroredSlider: mirroredSlider
    property alias range: range
    property alias mirroredRange: mirroredRange
    property alias basicSlider: basicSlider
    property alias basicRange: basicRange

    // What the buttons let go on to the items they are in.
    Item {
        anchors.fill: parent
        Keys.onPressed: (event) => root.note("parent " + event.key)

        Button { id: button; objectName: "button"; text: "Go"
            onPressed: root.note("button.pressed"); onReleased: root.note("button.released"); onClicked: root.note("button.clicked") }
        ToolButton { id: tool; x: 80; text: "Go"
            onPressed: root.note("tool.pressed"); onReleased: root.note("tool.released"); onClicked: root.note("tool.clicked") }
        RoundButton { id: round; x: 160; text: "Go"
            onPressed: root.note("round.pressed"); onReleased: root.note("round.released"); onClicked: root.note("round.clicked") }
        TabButton { id: tab; x: 240; width: 80; text: "Go"
            onPressed: root.note("tab.pressed"); onReleased: root.note("tab.released"); onClicked: root.note("tab.clicked") }
        ItemDelegate { id: delegate; x: 340; width: 100; text: "Go"
            onPressed: root.note("delegate.pressed"); onReleased: root.note("delegate.released"); onClicked: root.note("delegate.clicked") }

        CheckBox { id: check; y: 50; text: "Go"; onClicked: root.note("check.clicked") }
        Switch { id: toggle; x: 100; y: 50; text: "Go"; onClicked: root.note("toggle.clicked") }
        RadioButton { id: radio; x: 200; y: 50; text: "Go"; onClicked: root.note("radio.clicked") }
        QB.Button { id: basic; x: 300; y: 50; text: "Go"; onClicked: root.note("basic.clicked") }
        QB.CheckBox { id: basicCheck; x: 400; y: 50; text: "Go"; onClicked: root.note("basicCheck.clicked") }

        // A button of an application's own that asks for Return, and one
        // that does not.
        T.AbstractButton { id: own; y: 100; width: 60; height: 30; pressesOnEnter: true
            onPressed: root.note("own.pressed"); onReleased: root.note("own.released"); onClicked: root.note("own.clicked") }
        T.AbstractButton { id: plain; x: 80; y: 100; width: 60; height: 30; onClicked: root.note("plain.clicked") }
        // A press Return began ends on Return though the button stops
        // pressing on it.
        Button { id: turning; x: 160; y: 100; text: "Go"; onPressed: pressesOnEnter = false
            onReleased: root.note("turning.released"); onClicked: root.note("turning.clicked") }

        // A menu's rows take Return whatever their style says of buttons.
        QB.Menu {
            id: menu
            y: 150
            QB.MenuItem { text: "New"; onTriggered: root.note("new.triggered") }
            QB.MenuItem { text: "Open"; onTriggered: root.note("open.triggered") }
        }

        Slider { id: slider; y: 300; width: 200; from: 0; to: 50; stepSize: 1; value: 20
            onMoved: root.note("slider.moved") }
        Slider { id: mirroredSlider; x: 300; y: 300; width: 200; from: 0; to: 50; stepSize: 1; value: 20
            LayoutMirroring.enabled: true }
        RangeSlider { id: range; y: 350; width: 200; from: 0; to: 100; stepSize: 1; first.value: 20; second.value: 80
            first.onMoved: root.note("range.first.moved") }
        RangeSlider { id: mirroredRange; x: 300; y: 350; width: 200; from: 0; to: 100; stepSize: 1
            first.value: 20; second.value: 80; LayoutMirroring.enabled: true }
        QB.Slider { id: basicSlider; y: 400; width: 200; from: 0; to: 10; stepSize: 1; value: 5 }
        QB.RangeSlider { id: basicRange; x: 300; y: 400; width: 200; from: 0; to: 10; stepSize: 1
            first.value: 2; second.value: 8 }
    }
}
