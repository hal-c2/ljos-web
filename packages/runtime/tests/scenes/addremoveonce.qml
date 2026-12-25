import QtQuick

// Lists and grids that declare something of their own, and types made of
// such: each is a type made of the view. All of them show one model, and
// their delegates listen both ways there are, with a handler and with a
// Connections.
Item {
    id: root
    width: 1200
    height: 200

    property var log: []
    property alias letters: letters

    component Listener: Rectangle {
        required property string name
        width: 50
        height: 20
    }
    component Row: Listener {
        id: row
        readonly property string shelf: row.ListView.view?.objectName ?? ""
        ListView.onAdd: root.log.push(shelf + ": add " + name)
        ListView.onRemove: root.log.push(shelf + ": remove " + name)
        Connections {
            target: row.ListView
            function onAdd() { root.log.push(row.shelf + ": heard add " + row.name) }
            function onRemove() { root.log.push(row.shelf + ": heard remove " + row.name) }
        }
    }
    component Square: Listener {
        id: square
        readonly property string board: square.GridView.view?.objectName ?? ""
        GridView.onAdd: root.log.push(board + ": add " + name)
        GridView.onRemove: root.log.push(board + ": remove " + name)
        Connections {
            target: square.GridView
            function onAdd() { root.log.push(square.board + ": heard add " + square.name) }
            function onRemove() { root.log.push(square.board + ": heard remove " + square.name) }
        }
    }

    component Shelf: ListView {
        property int books: 3
        width: 100
        height: 200
        model: letters
        delegate: Row {}
    }
    component TallShelf: Shelf {
        property int boards: 2
        signal filled
        function fill() { filled() }
    }
    component Board: GridView {
        property int pins: 3
        width: 100
        height: 200
        cellWidth: 50
        cellHeight: 20
        model: letters
        delegate: Square {}
    }
    component WideBoard: Board {
        property int corners: 4
        signal filled
        function fill() { filled() }
    }

    ListModel {
        id: letters
        ListElement { name: "a" }
        ListElement { name: "b" }
        ListElement { name: "c" }
    }

    ListView { objectName: "list"; width: 100; height: 200; model: letters; delegate: Row {} }
    ListView { objectName: "list with a property"; property int own: 1; x: 100; width: 100; height: 200; model: letters; delegate: Row {} }
    ListView { objectName: "list with a signal"; signal own; x: 200; width: 100; height: 200; model: letters; delegate: Row {} }
    ListView { objectName: "list with a function"; function own() {} x: 300; width: 100; height: 200; model: letters; delegate: Row {} }
    Shelf { objectName: "type of a list"; x: 400 }
    TallShelf { objectName: "type of a type of a list"; property int own: 1; x: 500 }

    GridView { objectName: "grid"; x: 600; width: 100; height: 200; cellWidth: 50; cellHeight: 20; model: letters; delegate: Square {} }
    GridView { objectName: "grid with a property"; property int own: 1; x: 700; width: 100; height: 200; cellWidth: 50; cellHeight: 20; model: letters; delegate: Square {} }
    GridView { objectName: "grid with a signal"; signal own; x: 800; width: 100; height: 200; cellWidth: 50; cellHeight: 20; model: letters; delegate: Square {} }
    GridView { objectName: "grid with a function"; function own() {} x: 900; width: 100; height: 200; cellWidth: 50; cellHeight: 20; model: letters; delegate: Square {} }
    Board { objectName: "type of a grid"; x: 1000 }
    WideBoard { objectName: "type of a type of a grid"; property int own: 1; x: 1100 }
}
