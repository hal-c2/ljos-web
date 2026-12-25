import QtQuick
import QtQml.Models

// Delegates that are there for a while after their rows were removed: each
// says `delayRemove` of itself, in one way or another.
Item {
    id: root
    width: 900
    height: 400

    property alias list: list
    property alias grid: grid
    property alias long: long
    property alias moving: moving
    property alias leaving: leaving
    property alias folding: folding
    property alias bound: bound
    property alias sections: sections
    property alias objects: objects
    property alias own: own
    property alias letters: letters
    property alias sifted: sifted
    property alias sieve: sieve
    property alias cells: cells
    property alias numbers: numbers
    property alias movers: movers
    property alias leavers: leavers
    property alias folders: folders
    property alias bounds: bounds
    property alias parts: parts
    property alias loader: loader
    readonly property Item late: loader.item
    property alias loaded: loaded
    property alias displacing: displacing
    property alias removing: removing
    property var log: []

    component Cell: Rectangle {
        required property string name
        required property int index
        objectName: name
        width: 100
        height: 20
        color: "steelblue"
        Component.onDestruction: root.log.push("gone " + name)
    }

    ListModel { id: letters }
    ListModel { id: cells }
    ListModel { id: numbers }
    ListModel { id: movers }
    ListModel { id: leavers }
    ListModel { id: folders }
    ListModel { id: bounds }
    ListModel { id: parts }
    ListModel { id: loaded }
    // The letters through a proxy, which says itself which rows go.
    SortFilterProxyModel { id: sifted; model: letters; filters: ValueFilter { id: sieve; roleName: "part"; enabled: false; value: "1" } }

    Component.onCompleted: {
        for (const model of [letters, cells, movers, leavers, folders, bounds, parts, loaded])
            for (const name of "abcdef") model.append({ name, part: name < "d" ? "1" : "2" })
        for (let index = 0; index < 60; index++) numbers.append({ name: "r" + index, part: "" })
    }

    ListView {
        id: list
        width: 100
        height: 300
        spacing: 2
        model: letters
        delegate: Cell {
            id: letter
            ListView.onRemove: {
                root.log.push(`removed ${name}`)
                letter.ListView.delayRemove = true
            }
            // As a handler that thinks better of it.
            onOpacityChanged: {
                letter.ListView.delayRemove = false
                letter.ListView.delayRemove = true
            }
            ListView.onDelayRemoveChanged: root.log.push(`${name} ${letter.ListView.delayRemove}`)
        }
    }

    GridView {
        id: grid
        x: 100
        width: 100
        height: 300
        cellWidth: 50
        cellHeight: 20
        model: cells
        delegate: Cell {
            id: cell
            width: 50
            GridView.onRemove: cell.GridView.delayRemove = true
        }
    }

    ListView {
        id: long
        x: 200
        width: 100
        height: 100
        cacheBuffer: 0
        model: numbers
        delegate: Cell {
            id: number
            ListView.onRemove: number.ListView.delayRemove = true
        }
    }

    ListView {
        id: moving
        x: 300
        width: 100
        height: 300
        model: movers
        add: Transition { NumberAnimation { property: "y"; from: 200; duration: 200 } }
        displaced: Transition {
            id: displacing
            ScriptAction {
                script: root.log.push(`displaced ${displacing.ViewTransition.item.objectName} ${displacing.ViewTransition.index} [${displacing.ViewTransition.targetIndexes}] ${displacing.ViewTransition.destination.y}`)
            }
            NumberAnimation { property: "y"; duration: 200 }
        }
        delegate: Cell {
            id: mover
            ListView.onRemove: mover.ListView.delayRemove = true
        }
    }

    ListView {
        id: leaving
        x: 400
        width: 100
        height: 300
        model: leavers
        remove: Transition {
            id: removing
            ScriptAction {
                script: root.log.push(`removing ${removing.ViewTransition.item.objectName} ${removing.ViewTransition.index} [${removing.ViewTransition.targetIndexes}] ${removing.ViewTransition.targetItems.map((item) => item.objectName)}`)
            }
            NumberAnimation { property: "opacity"; to: 0; duration: 200 }
        }
        delegate: Cell {
            id: leaver
            ListView.onRemove: if (name !== "e") leaver.ListView.delayRemove = true
        }
    }

    // As Qt's documentation has it.
    ListView {
        id: folding
        x: 500
        width: 100
        height: 300
        model: folders
        delegate: Cell {
            id: folder
            ListView.onRemove: folds.start()
            SequentialAnimation {
                id: folds
                PropertyAction { target: folder; property: "ListView.delayRemove"; value: true }
                NumberAnimation { target: folder; property: "height"; to: 0; duration: 200 }
                PropertyAction { target: folder; property: "ListView.delayRemove"; value: false }
            }
        }
    }

    ListView {
        id: bound
        property bool keeps: true
        x: 600
        width: 100
        height: 300
        model: bounds
        delegate: Cell { ListView.delayRemove: bound.keeps && (name === "b" || name === "c") }
    }

    ListView {
        id: sections
        x: 700
        width: 100
        height: 300
        model: parts
        section.property: "part"
        section.delegate: Rectangle {
            required property string section
            objectName: "part " + section
            width: 100
            height: 5
        }
        delegate: Cell {
            id: part
            ListView.onRemove: part.ListView.delayRemove = true
        }
    }

    ListView {
        id: own
        x: 800
        width: 100
        height: 200
        model: ObjectModel {
            id: objects
            Rectangle { id: one; objectName: "one"; width: 100; height: 20; ListView.onRemove: one.ListView.delayRemove = true }
            Rectangle { id: two; objectName: "two"; width: 100; height: 20; ListView.onRemove: two.ListView.delayRemove = true }
            Rectangle { id: three; objectName: "three"; width: 100; height: 20 }
        }
    }

    Loader {
        id: loader
        x: 800
        y: 200
        sourceComponent: ListView {
            width: 100
            height: 200
            model: loaded
            delegate: Cell {
                id: late
                ListView.onRemove: late.ListView.delayRemove = true
            }
        }
    }
}
