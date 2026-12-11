import QtQuick
import QtQuick3D
import Shop

// A site's shell that shows its blocks in space: one at the top of a view's
// scene, one inside a node of its own beside a block that is no node and
// one that is an item.
Item {
    objectName: "spatial"
    width: 100
    height: 100
    View3D {
        objectName: "view"
        anchors.fill: parent
        PerspectiveCamera { z: 300 }
        Spot { objectName: "top" }
        Node {
            objectName: "holder"
            Spot { objectName: "inner" }
            Session {}
            Card { objectName: "card" }
        }
    }
}
