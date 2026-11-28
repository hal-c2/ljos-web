// Ljós's names over a file's own: a Rectangle whose file declares a
// `color` of its own (daisyUI's word for a semantic colour, as a Badge
// has it), Texts of `horizontalAlignment`, `wrapMode` and `textFormat`, a
// Loader one of `sourceComponent`, Taps of `acceptedButtons`,
// `acceptedDevices`, `acceptedPointerTypes` and `acceptedModifiers`, a Wheel
// one of `acceptedModifiers`. The dialect has none of those names: each is
// the file's, and `fill`, `align`, `wrap`, `format`, `component`, `buttons`,
// `devices`, `pointerTypes` and `modifiers` stay the type's. 33554432 is
// Shift alone, which a plain click or turn does not hold.
import Ljos.Ui

Item {
    id: root
    width: 400
    height: 300

    property alias plain: plain
    property alias declared: declared
    property alias named: named
    property alias loader: loader
    property alias wrapped: wrapped
    property alias unwrapped: unwrapped
    property alias rich: rich
    property alias tap: tap
    property int fills: 0
    property int colors: 0
    property int taps: 0
    property int devices: 0
    property int pointers: 0
    property int modifiers: 0
    property int wheels: 0

    component Rect: Rectangle { width: 60; height: 30; fill: "seagreen" }

    Rectangle { id: plain; width: 100; height: 50; fill: "tomato" }

    Rectangle {
        id: declared
        x: 120
        width: 100
        height: 50
        property string color: "primary"
        fill: color === "primary" ? "tomato" : "steelblue"
        onFillChanged: root.fills++
        onColorChanged: root.colors++
    }

    Text {
        id: named
        y: 70
        width: 200
        text: "Hello"
        property string horizontalAlignment: "start"
        align: Text.AlignRight
    }

    Loader {
        id: loader
        y: 120
        property string sourceComponent: "mine"
        component: Rect
    }

    Text {
        id: wrapped
        x: 220
        width: 60
        text: "one two three four five"
        property int wrapMode: 0
        wrap: Text.Wrap
    }

    Text {
        id: unwrapped
        x: 300
        width: 60
        text: "one two three four five"
    }

    Text {
        id: rich
        y: 90
        text: "<b>bold</b>"
        property string textFormat: "plain"
        format: Text.RichText
    }

    Rectangle {
        y: 200
        width: 100
        height: 50
        fill: "gold"
        Tap {
            id: tap
            property int acceptedButtons: 1
            buttons: MouseButton.Right
            onTapped: root.taps++
        }
    }

    Rectangle {
        y: 255
        width: 50
        height: 40
        fill: "plum"
        Tap { property int acceptedDevices: 0; onTapped: root.devices++ }
    }

    Rectangle {
        x: 60
        y: 255
        width: 50
        height: 40
        fill: "plum"
        Tap { property int acceptedPointerTypes: 0; onTapped: root.pointers++ }
    }

    Rectangle {
        x: 120
        y: 255
        width: 50
        height: 40
        fill: "plum"
        Tap { property int acceptedModifiers: 33554432; onTapped: root.modifiers++ }
    }

    Rectangle {
        x: 180
        y: 255
        width: 50
        height: 40
        fill: "plum"
        Wheel { property int acceptedModifiers: 33554432; onWheel: root.wheels++ }
    }
}
