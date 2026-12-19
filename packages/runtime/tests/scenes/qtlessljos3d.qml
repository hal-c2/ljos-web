// Ljos.Scene3D.Helpers on a machine with no Qt (qtless.spec.js): the
// helpers QtQuick3D.Helpers has written in QML, Ljós's copy of them
// (`quick3d/`), are in it under Ljós's name as `import QtQuick3D.Helpers`
// has them.
import Ljos.Ui
import Ljos.Scene3D
import Ljos.Scene3D.Helpers as Helpers

Item {
    id: root
    width: 200
    height: 100

    property alias node: node
    property alias orbit: orbit

    Node {
        id: node
    }
    Helpers.OrbitCameraController {
        id: orbit
        width: 20
        height: 20
        origin: node
        xSpeed: 0.3
    }
}
