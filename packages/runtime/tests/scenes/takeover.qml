import QtQuick

// ljos-ui's features/input/ljos-gestures.feature: a DragHandler that may
// take over from anything takes the drag from one inside it (Qt 6.11).
Item {
    id: root
    width: 300; height: 200
    property string log: ""
    property alias outer: outer
    property alias inner: inner
    Rectangle {
        id: outer
        width: 200; height: 200
        color: "steelblue"
        DragHandler {
            grabPermissions: PointerHandler.CanTakeOverFromAnything
            onActiveChanged: root.log += "outer.active=" + active + " "
        }
        Rectangle {
            id: inner
            width: 80; height: 80
            color: "tomato"
            DragHandler { onActiveChanged: root.log += "inner.active=" + active + " " }
        }
    }
}
