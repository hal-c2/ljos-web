import QtQuick

// ljos-ui's features/input/point-handler.feature, as Qt 6.11 has it.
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
        PointHandler {
            id: handler
            onActiveChanged: root.log += "active=" + active + " "
            onGrabChanged: (transition, point) => root.log += "grab=" + transition + " "
            onPointChanged: root.log += "p=" + point.position.x + "," + point.position.y + " "
            onTranslationChanged: root.log += "t=" + translation.x + "," + translation.y + " "
        }
        TapHandler {
            onTapped: root.log += "tapped "
        }
    }
}
