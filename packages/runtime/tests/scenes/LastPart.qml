import QtQuick

// A part of `lastwordsinside.qml`: a file with objects of its own, and a place
// for what it is given.
Item {
    id: part
    property var scene
    property string tag: "part"
    property int v: scene.n
    property int w: scene.n
    property Item foot: null
    default property alias stuff: hold.data

    Component.onDestruction: scene.say(tag, v)
    Item {
        id: hold
        property int v: part.scene.n
        Component.onDestruction: part.scene.say(part.tag + ".hold", v)
    }
    Item {
        id: last
        property int v: part.scene.n
        Component.onDestruction: part.scene.say(part.tag + ".last", v)
    }
}
