import QtQuick
import QtQuick.Controls

// Items left out of what a reader is told, and what is inside them.
Item {
    id: root
    objectName: "root"
    width: 400
    height: 600
    property bool on: false

    component Knob: Rectangle {
        width: 20
        height: 20
        color: "steelblue"
        Accessible.role: Accessible.Button
    }

    // Something that speaks, beside words that are nobody's.
    Item {
        id: shell
        objectName: "shell"
        width: 200
        height: 20
        Accessible.ignored: true
        Accessible.role: Accessible.ToolBar
        Accessible.name: "Shell"
        Text { text: "beside" }
        Knob { Accessible.name: "Save" }
    }

    // Nothing that speaks: what would is not shown.
    Item {
        id: art
        objectName: "art"
        y: 30
        width: 200
        height: 20
        Accessible.ignored: true
        Text { text: "drawn" }
        Text { x: 60; text: "more"; Accessible.ignored: true }
        Knob { visible: false; Accessible.name: "Unseen" }
    }

    // One in another, with an item that says nothing between them.
    Item {
        id: nested
        objectName: "nested"
        y: 60
        width: 200
        height: 20
        Accessible.ignored: true
        Item {
            Item {
                id: within
                objectName: "within"
                Accessible.ignored: true
                Knob { Accessible.name: "Deep" }
            }
        }
    }

    // A field in the item that is drawn around it.
    Column {
        id: around
        objectName: "around"
        y: 90
        Accessible.ignored: true
        Accessible.name: "Email"
        Text { text: "Email label"; Accessible.ignored: true }
        TextField { width: 100; Accessible.name: "Email" }
    }

    // What comes later, and goes.
    Item {
        id: loaded
        objectName: "loaded"
        y: 160
        width: 200
        height: 20
        Accessible.ignored: true
        Loader {
            active: root.on
            sourceComponent: Knob { Accessible.name: "Late" }
        }
    }

    Row {
        id: rows
        objectName: "rows"
        y: 190
        Accessible.ignored: true
        Repeater {
            model: root.on ? 2 : 0
            Knob {
                required property int index
                Accessible.name: "Row " + index
            }
        }
    }

    Item {
        id: hushed
        objectName: "hushed"
        y: 220
        width: 200
        height: 20
        Accessible.ignored: true
        Knob { Accessible.name: "Quiet"; Accessible.ignored: root.on }
    }

    Item {
        id: into
        objectName: "into"
        y: 250
        width: 200
        height: 20
        Accessible.ignored: true
    }

    Knob {
        id: mover
        y: 280
        Accessible.name: "Moved"
    }

    // Words that are told have no role in ARIA, and are read.
    Item {
        id: words
        objectName: "words"
        y: 310
        width: 200
        height: 20
        Accessible.ignored: true
        Text { text: "Ready"; Accessible.role: Accessible.StaticText }
    }

    Button {
        id: control
        objectName: "control"
        y: 340
        text: "Gone"
        Accessible.ignored: true
    }

    // One that is left out, and comes back.
    Item {
        id: tools
        objectName: "tools"
        y: 400
        width: 200
        height: 20
        Accessible.ignored: !root.on
        Accessible.role: Accessible.ToolBar
        Accessible.name: "Tools"
        Knob { Accessible.name: "Open" }
    }

    function items() {
        return { shell, art, nested, within, around, loaded, rows, hushed, into, words, control, tools }
    }

    function step() {
        root.on = !root.on
        mover.parent = root.on ? into : root
    }
}
