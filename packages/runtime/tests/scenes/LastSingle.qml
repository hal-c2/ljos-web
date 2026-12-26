pragma Singleton
import QtQuick

// The one object of `lastwordsapart.qml` that is nobody's.
QtObject {
    id: single
    property var scene: null
    property int v: scene ? scene.n : 0
    property QtObject held: QtObject {
        property int v: single.v
        Component.onDestruction: single.scene.say("single.held", v)
    }
    Component.onDestruction: scene.say("single", v)
}
