import Ljos.Ui

// takeover.qml in Ljós's API, as `--compat lower` writes it: taking over
// from anything is a gesture's `takeOver`.
Item {
    id: root
    width: 300; height: 200
    property string log: ""
    property alias outer: outer
    property alias inner: inner
    property alias outerDrag: outerDrag
    property alias innerDrag: innerDrag
    property bool greedy: false
    property alias boundDrag: boundDrag
    Rectangle {
        id: outer
        width: 200; height: 200
        fill: "steelblue"
        Drag {
            id: outerDrag
            takeOver: true
            onActiveChanged: root.log += "outer.active=" + active + " "
        }
        Rectangle {
            id: inner
            width: 80; height: 80
            fill: "tomato"
            Drag { id: innerDrag; onActiveChanged: root.log += "inner.active=" + active + " " }
        }
    }
    // A takeOver bound to a property, outside where the drags are.
    Item {
        x: 240; width: 40; height: 40
        Drag {
            id: boundDrag
            takeOver: root.greedy
            onTakeOverChanged: root.log += "takeOver=" + takeOver + " "
        }
    }
}
