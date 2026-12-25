import QtQuick
import Ljos.Layout as Layouts

// Where the transitions of views, positioners and arrangements have their
// items as time passes: every animation here is linear.
Item {
    id: root
    width: 900
    height: 400

    property alias fading: fading
    property alias faded: faded
    property alias proxy: proxy
    property alias letters: letters
    property alias places: places
    property alias cells: cells
    property alias grid: grid
    property alias column: column
    property alias tall: tall
    property alias late: late
    property alias flow: flow
    property alias grows: grows
    property alias roaming: roaming
    property alias roamer: roamer
    property alias home: home
    property alias line: line
    property alias first: first
    property alias shy: shy
    property alias stack: stack
    property alias above: above
    property alias calls: calls
    property alias strings: strings
    property alias slide: slide
    property alias still: still
    property alias placedAnew: placedAnew
    property alias eager: eager
    property alias smooth: smooth
    property alias springy: springy
    property alias drawn: drawn
    property alias paused: paused
    property alias own: own
    property alias owned: owned
    property var log: []

    component Named: Rectangle {
        required property string name
        objectName: name
        width: 100
        height: 20
        color: "steelblue"
    }

    SortFilterProxyModel { id: proxy; model: faded }
    ListModel { id: faded; ListElement { name: "a" } ListElement { name: "b" } }
    ListView {
        id: fading
        width: 100
        height: 300
        model: faded
        delegate: Named {
            ListView.onAdd: root.log.push("added " + name)
            ListView.onRemove: root.log.push("removed " + name)
            Component.onDestruction: root.log.push("gone " + name)
        }
        populate: Transition { NumberAnimation { property: "scale"; from: 0.5; to: 1; duration: 200 } }
        add: Transition { NumberAnimation { property: "opacity"; from: 0; to: 1; duration: 200 } }
        remove: Transition { NumberAnimation { property: "opacity"; to: 0; duration: 200 } }
    }

    ListModel { id: letters; ListElement { name: "a" } ListElement { name: "b" } ListElement { name: "c" } ListElement { name: "d" } }
    // Moves only, for a test to give a view by name.
    Transition { id: slide; NumberAnimation { properties: "x,y"; duration: 400 } }
    Transition { id: still; enabled: false; NumberAnimation { properties: "x,y"; duration: 400 } }
    Transition { id: placedAnew; NumberAnimation { property: "x"; from: 50; to: 30; duration: 100 } }
    Transition { id: eager; NumberAnimation { property: "y"; duration: 400; easing.type: Easing.OutBack } }
    Transition { id: smooth; SmoothedAnimation { property: "y"; velocity: 100 } }
    Transition { id: springy; SpringAnimation { property: "y"; spring: 3; damping: 0.3 } }
    Transition { id: drawn; YAnimator { duration: 400 } }
    Transition { id: paused; SequentialAnimation { PauseAnimation { duration: 200 } NumberAnimation { property: "y"; duration: 200 } } }
    ListView {
        id: places
        x: 100
        width: 100
        height: 300
        model: letters
        delegate: Named {}
        move: Transition { NumberAnimation { properties: "x,y"; duration: 400 } }
        displaced: Transition {
            NumberAnimation { properties: "x,y"; duration: 400 }
            NumberAnimation { property: "opacity"; from: 0.2; to: 1; duration: 400 }
        }
    }

    ListModel { id: cells; ListElement { name: "a" } ListElement { name: "b" } ListElement { name: "c" } }
    GridView {
        id: grid
        x: 200
        width: 200
        height: 200
        cellWidth: 100
        cellHeight: 20
        model: cells
        delegate: Named {}
        move: Transition { NumberAnimation { properties: "x,y"; duration: 400 } }
        displaced: Transition { NumberAnimation { properties: "x,y"; duration: 400 } }
    }

    // The scene of ljos-web#504.
    Column {
        id: column
        x: 400
        move: Transition { NumberAnimation { properties: "x,y"; duration: 400 } }
        Rectangle { id: tall; width: 20; height: 20; color: "tomato" }
        Rectangle { id: late; objectName: "late"; width: 20; height: 20; color: "gold" }
    }

    Flow {
        id: flow
        x: 430
        width: 100
        spacing: 4
        add: Transition { NumberAnimation { property: "opacity"; from: 0; to: 1; duration: 200 } }
        Rectangle { width: 60; height: 10; color: "tomato" }
        Rectangle { id: grows; width: 0; height: 10; color: "gold" }
    }

    Row {
        id: roaming
        x: 550
        move: Transition { NumberAnimation { properties: "x"; duration: 400 } }
        Rectangle { id: before; width: 0; height: 10; color: "tomato" }
        Rectangle { id: roamer; width: 20; height: 10; color: "gold" }
    }
    property alias before: before
    Item { id: home; x: 700; width: 50; height: 50 }

    Layouts.Row {
        id: line
        y: 320
        spacing: 10
        move: Transition { NumberAnimation { property: "x"; duration: 200 } }
        add: Transition { NumberAnimation { property: "opacity"; from: 0; to: 1; duration: 100 } }
        Rectangle { id: first; implicitWidth: 40; implicitHeight: 20; color: "tomato" }
        Rectangle { objectName: "second"; implicitWidth: 40; implicitHeight: 20; color: "gold" }
        Rectangle { id: shy; visible: false; implicitWidth: 40; implicitHeight: 20; color: "tan" }
    }
    Layouts.Column {
        id: stack
        x: 200
        y: 250
        spacing: 10
        move: Transition { NumberAnimation { property: "y"; duration: 200 } }
        Rectangle { id: above; implicitWidth: 40; implicitHeight: 40; color: "tomato" }
        Rectangle { objectName: "below"; implicitWidth: 40; implicitHeight: 20; color: "gold" }
    }

    // Rows of an array, which has them reconciled.
    property var words: []
    ListView {
        id: strings
        x: 800
        width: 100
        height: 300
        model: root.words
        delegate: Rectangle {
            required property string modelData
            objectName: modelData
            width: 100
            height: 20
        }
        populate: Transition { NumberAnimation { property: "opacity"; from: 0; to: 1; duration: 200 } }
        add: Transition { NumberAnimation { property: "scale"; from: 0; to: 1; duration: 200 } }
        displaced: Transition { NumberAnimation { properties: "x,y"; duration: 200 } }
    }

    // One that declares an `add` of its own, which is the file's alone.
    ListModel { id: owned; ListElement { name: "a" } }
    ListView {
        id: own
        property Transition add: Transition { NumberAnimation { property: "opacity"; from: 0; to: 1; duration: 200 } }
        x: 700
        width: 100
        height: 300
        model: owned
        delegate: Named {}
    }

    // One in no use: what it tells is of nothing.
    Transition { id: calls }
    readonly property var untold: [calls.ViewTransition.index, calls.ViewTransition.item, calls.ViewTransition.targetIndexes.length, calls.ViewTransition.targetItems.length]
}
