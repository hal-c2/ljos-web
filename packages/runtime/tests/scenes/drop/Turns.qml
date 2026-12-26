import QtQuick
import Shop

// A site's shell whose use of a block gives a handler an animation. The
// block is known by its `objectName`.
Basket {
    id: basket
    objectName: "turns"
    onAdded: NumberAnimation { target: basket; property: "rotation"; from: 1; to: 300; duration: 20000; loops: Animation.Infinite }
}
