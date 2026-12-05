import QtQuick
import QtQml.Models

// Qt's QML whose lowering names what Ljós's API has and Qt's does not
// (docs/LJOS_WEB.md A35): PointHandler is Pointer, `font.pointSize` is
// `Screen.points`, a ListView's add and remove are its enter and exit, a
// DelegateChooser is Ljos.Core's, and taking over from anything is
// `takeOver`. Built kept and built under `compat: "lower"`, it draws and
// acts the same.
Rectangle {
    id: page
    width: 320
    height: 200
    color: handler.active ? "#803040" : "#20304a"

    PointHandler { id: handler }

    Text {
        x: 8
        y: 4
        text: handler.active ? "pressed" : "points"
        color: "white"
        font.pointSize: 14
    }

    ListView {
        x: 8
        y: 40
        width: 140
        height: 150
        model: ListModel {
            ListElement { kind: "a"; name: "one" }
            ListElement { kind: "b"; name: "two" }
        }
        delegate: DelegateChooser {
            role: "kind"
            DelegateChoice { roleValue: "a"; delegate: Text { required property string name; color: "#f0c040"; font.pixelSize: 16; text: "A " + name } }
            DelegateChoice { roleValue: "b"; delegate: Text { required property string name; color: "#60b0f0"; font.pixelSize: 16; text: "B " + name } }
        }
        add: Transition { NumberAnimation { property: "opacity"; from: 0; to: 1; duration: 200 } }
        remove: Transition { NumberAnimation { property: "opacity"; to: 0; duration: 200 } }
    }

    Rectangle {
        x: 170
        y: 40
        width: 140
        height: 150
        color: "#304060"
        DragHandler { grabPermissions: PointerHandler.CanTakeOverFromAnything }
    }
}
