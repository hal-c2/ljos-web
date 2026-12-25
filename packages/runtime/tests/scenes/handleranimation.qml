import QtQuick

// Animations given to signal handlers in place of a script, which Qt still
// runs (it warns that they are deprecated).
Item {
    id: root
    width: 400
    height: 300

    signal go()
    signal both()
    signal early()
    property bool lit: false
    // How often each was made: once, with the object whose handler it is.
    property int made: 0
    property int earlyMade: 0
    // Known by its id outside the handler too.
    property bool busy: fade.running
    property var log: []

    onGo: NumberAnimation {
        id: fade
        target: a; property: "x"; from: 0; to: 100; duration: 100
        Component.onCompleted: root.made++
    }
    onBoth: [
        NumberAnimation { target: a; property: "y"; to: 50; duration: 100 },
        ScriptAction { script: root.log.push("script") }
    ]
    // It gives its own signal as it is complete.
    onEarly: NumberAnimation {
        id: self
        target: b; property: "x"; to: 100; duration: 100
        Component.onCompleted: { root.earlyMade++; root.early() }
    }
    // A signal of the object's own making.
    Component.onCompleted: NumberAnimation { target: b; property: "y"; to: 80; duration: 100 }

    Rectangle { id: a; width: 20; height: 20; color: "red" }
    Rectangle {
        id: b
        width: 20; height: 20; color: "blue"
        onYChanged: NumberAnimation { target: b; property: "width"; to: 40; duration: 50 }
    }

    // One a delegate, each its own.
    Repeater {
        id: cells
        model: 2
        delegate: Rectangle {
            id: cell
            required property int index
            property bool lit: root.lit
            x: 100 * index; width: 20; height: 20; color: "green"
            onLitChanged: NumberAnimation { target: cell; property: "y"; to: 100 * (cell.index + 1); duration: 100 }
        }
    }

    // What a component says and what its user says both run.
    component Card: Rectangle {
        id: card
        signal turned()
        width: 20; height: 20; color: "gold"
        onTurned: NumberAnimation { target: card; property: "x"; to: 30; duration: 100 }
    }
    Card {
        id: used
        onTurned: NumberAnimation { target: used; property: "y"; to: 60; duration: 100 }
    }

    // Loaded as it is made.
    Loader {
        id: loader
        sourceComponent: Component { Item { } }
        onLoaded: NumberAnimation { target: loader; property: "x"; to: 70; duration: 100 }
    }

    Item {
        id: keyed
        focus: true
        Keys.onPressed: NumberAnimation { target: keyed; property: "x"; to: 90; duration: 100 }
    }
    MouseArea {
        id: area
        x: 300; y: 200; width: 100; height: 100
        drag.target: grip
        drag.onActiveChanged: NumberAnimation { target: area; property: "scale"; to: 2; duration: 100 }
        Rectangle { id: grip; width: 20; height: 20; color: "gray" }
    }

    function read() {
        return {
            a: [a.x, a.y], b: [b.x, b.y, b.width], cells: [cells.itemAt(0).y, cells.itemAt(1).y],
            used: [used.x, used.y], loader: loader.x, keyed: keyed.x, area: area.scale,
            made: [made, earlyMade], busy, script: log.length
        }
    }
    // What it holds: none of the animations is among them.
    function held() {
        return [children.length, data.length, resources.length]
    }
    function step(name) {
        if (name === "lit") lit = true
        else if (name === "turned") used.turned()
        else root[name]()
    }
    function back() { a.x = 0 }
}
