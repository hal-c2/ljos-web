// Ljós's names over a file's own: a Rectangle whose file declares a
// `color` of its own (daisyUI's word for a semantic colour, as a Badge
// has it), a Text one of `horizontalAlignment`, a Loader one of
// `sourceComponent`. The dialect has none of those three: each is the
// file's, and `fill`, `align` and `component` stay the type's.
import Ljos.Ui

Item {
    id: root
    width: 400
    height: 300

    property alias plain: plain
    property alias declared: declared
    property alias named: named
    property alias loader: loader
    property int fills: 0
    property int colors: 0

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
}
