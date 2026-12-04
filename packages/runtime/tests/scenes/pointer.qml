import Ljos.Ui

// pointhandler.qml in Ljós's API, as `--compat lower` writes it: a
// PointHandler is a Pointer, a TapHandler a Tap.
Item {
    id: root
    width: 400; height: 400
    property string log: ""
    property real pressX: handler.point.pressPosition.x
    property real sceneY: handler.point.scenePosition.y
    property int pointId: handler.point.id
    function clear() { log = "" }
    Rectangle {
        x: 50; y: 40; width: 100; height: 100
        Pointer {
            id: handler
            onActiveChanged: root.log += "active=" + active + " "
            onGrabChanged: (transition, point) => root.log += "grab=" + transition + " "
            onPointChanged: root.log += "p=" + point.position.x + "," + point.position.y + " "
            onTranslationChanged: root.log += "t=" + translation.x + "," + translation.y + " "
        }
        Tap {
            onTapped: root.log += "tapped "
        }
    }
}
