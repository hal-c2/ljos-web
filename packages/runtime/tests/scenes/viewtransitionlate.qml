import QtQuick

// What the scripts of a transition are told when they come later than its
// start: a list's rows and a column's children, each after a pause.
Item {
    id: root
    width: 300
    height: 300

    property alias rows: rows
    property alias above: above
    property var log: []

    ListModel { id: rows; ListElement { name: "a" } ListElement { name: "b" } ListElement { name: "c" } }
    ListView {
        width: 100
        height: 300
        model: rows
        delegate: Rectangle {
            required property string name
            objectName: name
            width: 50
            height: 20
        }
        displaced: Transition {
            id: slide
            SequentialAnimation {
                ScriptAction { script: root.tell("start", slide.ViewTransition) }
                PauseAnimation { duration: 30 + 60 * slide.ViewTransition.index }
                ScriptAction { script: root.tell("late", slide.ViewTransition) }
                NumberAnimation { properties: "y"; duration: 100 }
                ScriptAction { script: root.tell("end", slide.ViewTransition) }
            }
        }
    }
    Column {
        x: 150
        move: Transition {
            id: move
            SequentialAnimation {
                PauseAnimation { duration: 50 }
                ScriptAction { script: root.tell("column", move.ViewTransition) }
                NumberAnimation { properties: "y"; duration: 60 }
            }
        }
        Rectangle { id: above; visible: false; width: 20; height: 20 }
        Rectangle { objectName: "one"; width: 20; height: 20 }
        Rectangle { objectName: "two"; width: 20; height: 20 }
    }

    function tell(when: string, told: var): void {
        log.push(`${when} ${told.index} ${told.item.objectName} ${told.destination.y} of ${told.targetIndexes}`);
    }
}
