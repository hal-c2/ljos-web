import QtQuick
import QtQml.Models

// What ends the holding of a row that was removed, in views with a `remove`
// transition and in views without one. `objects` are ObjectModel's, which one
// view may take from another.
Item {
    id: root
    width: 900
    height: 400

    readonly property var loaders: ({ list, fadinglist, grid, fadinggrid })
    readonly property var models: ({ list: listRows, fadinglist: fadinglistRows, grid: gridRows, fadinggrid: fadinggridRows })
    property alias others: others
    property alias proxy: proxy
    property alias another: another
    property alias plainlender: plainlender
    property alias fadinglender: fadinglender
    property alias plainlent: plainlent
    property alias fadinglent: fadinglent
    property alias list: listBorrower
    property alias path: pathBorrower
    property alias column: columnBorrower
    property alias listTaken: listTaken
    property alias pathTaken: pathTaken
    property alias columnTaken: columnTaken
    property var log: []

    component Cell: Rectangle {
        required property string name
        objectName: name
        width: 50
        height: 20
        Component.onDestruction: root.log.push(name)
    }
    component Row: Cell {
        id: row
        ListView.onRemove: row.ListView.delayRemove = true
    }
    component Square: Cell {
        id: square
        GridView.onRemove: square.GridView.delayRemove = true
    }
    component Fade: Transition { NumberAnimation { property: "opacity"; to: 0; duration: 200 } }
    component Lent: Rectangle {
        id: lent
        width: 50
        height: 20
        ListView.onRemove: lent.ListView.delayRemove = true
    }

    ListModel { id: listRows }
    ListModel { id: fadinglistRows }
    ListModel { id: gridRows }
    ListModel { id: fadinggridRows }
    ListModel { id: others }
    SortFilterProxyModel { id: proxy }
    Component.onCompleted: {
        for (const model of [listRows, fadinglistRows, gridRows, fadinggridRows])
            for (const name of "abcd") model.append({ name })
        for (const name of "xy") others.append({ name })
    }
    Component { id: another; Cell { color: "gold" } }

    Loader {
        id: list
        sourceComponent: ListView { width: 100; height: 200; model: listRows; delegate: Row {} }
    }
    Loader {
        id: fadinglist
        x: 100
        sourceComponent: ListView { width: 100; height: 200; model: fadinglistRows; delegate: Row {} remove: Fade {} }
    }
    Loader {
        id: grid
        x: 200
        sourceComponent: GridView { width: 100; height: 200; cellWidth: 50; cellHeight: 20; model: gridRows; delegate: Square {} }
    }
    Loader {
        id: fadinggrid
        x: 300
        sourceComponent: GridView { width: 100; height: 200; cellWidth: 50; cellHeight: 20; model: fadinggridRows; delegate: Square {} remove: Fade {} }
    }

    ListView {
        id: plainlender
        x: 400
        width: 100
        height: 200
        model: ObjectModel {
            id: plainlent
            Lent { objectName: "one" }
            Lent { objectName: "two" }
            Lent { objectName: "three" }
            Lent { objectName: "four" }
        }
    }
    ListView {
        id: fadinglender
        x: 500
        width: 100
        height: 200
        remove: Fade {}
        model: ObjectModel {
            id: fadinglent
            Lent { objectName: "one" }
            Lent { objectName: "two" }
            Lent { objectName: "three" }
            Lent { objectName: "four" }
        }
    }
    ListView {
        id: listBorrower
        x: 600
        width: 100
        height: 200
        model: ObjectModel { id: listTaken }
    }
    PathView {
        id: pathBorrower
        x: 700
        width: 100
        height: 200
        model: ObjectModel { id: pathTaken }
        path: Path { startX: 50; startY: 10; PathLine { x: 50; y: 190 } }
    }
    Column {
        id: columnBorrower
        x: 800
        Repeater { model: ObjectModel { id: columnTaken } }
    }
}
