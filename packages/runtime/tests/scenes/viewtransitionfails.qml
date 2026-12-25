import QtQuick

// Transitions with a script, a value or a binding that fails, beside ones
// that do not.
Item {
    id: root
    width: 600
    height: 200

    property alias dropped: dropped
    property alias going: going
    property alias unset: unset
    property alias setting: setting
    property alias timed: timed
    property alias timing: timing
    property alias sound: sound
    property alias fine: fine
    property alias column: column
    property alias above: above
    property alias below: below
    property alias alone: alone
    property alias stated: stated
    property var nothing: null
    property var log: []

    component Cell: Rectangle {
        required property string name
        objectName: name
        width: 50
        height: 20
        Component.onDestruction: root.log.push("gone " + name)
    }

    // The script of its second item fails at the start, and that of each on
    // the way.
    ListModel { id: going; ListElement { name: "a" } ListElement { name: "b" } ListElement { name: "c" } }
    ListView {
        id: dropped
        width: 100
        height: 200
        model: going
        delegate: Cell {}
        remove: Transition {
            id: leaving
            SequentialAnimation {
                ScriptAction { script: { if (leaving.ViewTransition.index === 1) throw new Error("at the start"); root.log.push("began") } }
                PauseAnimation { duration: 40 }
                ScriptAction { script: { throw new Error("on the way") } }
                NumberAnimation { property: "opacity"; to: 0; duration: 100 }
                ScriptAction { script: root.log.push("ended") }
            }
        }
    }

    // Sets what the item has no value for.
    ListModel { id: setting; ListElement { name: "d" } ListElement { name: "e" } }
    ListView {
        id: unset
        x: 100
        width: 100
        height: 200
        model: setting
        delegate: Cell {}
        remove: Transition {
            SequentialAnimation {
                PropertyAction { property: "width"; value: "wide" }
                NumberAnimation { property: "opacity"; to: 0; duration: 100 }
            }
        }
    }

    ListModel { id: timing; ListElement { name: "f" } }
    ListView {
        id: timed
        x: 200
        width: 100
        height: 200
        model: timing
        delegate: Cell {}
        add: Transition {
            SequentialAnimation {
                PauseAnimation { duration: root.nothing.long }
                NumberAnimation { property: "opacity"; from: 0; to: 1; duration: 100 }
            }
        }
    }

    // Changed after them in the same handler.
    ListModel { id: fine; ListElement { name: "g" } ListElement { name: "h" } }
    ListView {
        id: sound
        x: 300
        width: 100
        height: 200
        model: fine
        delegate: Cell {}
        remove: Transition { NumberAnimation { property: "opacity"; to: 0; duration: 100 } }
        displaced: Transition { NumberAnimation { property: "y"; duration: 100 } }
    }

    // A positioner's, and an animation of its own.
    Column {
        id: column
        x: 400
        move: Transition {
            ScriptAction { script: { throw new Error("of a positioner") } }
            NumberAnimation { property: "y"; duration: 100 }
        }
        Rectangle { id: above; width: 20; height: 20 }
        Rectangle { id: below; width: 20; height: 20 }
    }
    Rectangle {
        id: stated
        x: 500
        width: 20
        height: 20
        states: [
            State {
                name: "wide"
                StateChangeScript { script: { throw new Error("of a state") } }
                PropertyChanges { target: stated; width: 60 }
                StateChangeScript { script: root.log.push("wide") }
            },
            State { name: "high"; PropertyChanges { target: stated; height: 60 } }
        ]
        transitions: Transition { NumberAnimation { properties: "width,height"; duration: 100 } }
    }
    SequentialAnimation {
        id: alone
        ScriptAction { script: { throw new Error("of its own") } }
        PauseAnimation { duration: 40 }
        ScriptAction { script: root.log.push("alone ended") }
    }
}
