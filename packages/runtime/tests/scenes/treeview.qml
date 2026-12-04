// A TreeView of a tree model: the rows at the top, the rows under an
// expanded row, and what a delegate is told of the row it is in. What the
// functions answer is asked of Qt 6.11 too, with a TreeModel of the same
// rows, and what Qt says is what the test expects.
import QtQuick
import Tables

Item {
    id: root
    width: 640; height: 300
    property alias tv: tv
    property alias plain: plain
    property alias wide: wide
    property alias pooled: pooled
    property alias unpooled: unpooled

    TreeView {
        id: tv
        width: 200; height: 300
        property string heard: ""
        property int roots: 0
        onExpanded: (row, depth) => heard += "e" + row + ":" + depth + " "
        onCollapsed: (row, all) => heard += "c" + row + ":" + all + " "
        onRootIndexChanged: roots++
        model: Tree {
            id: tm; names: ["name", "size"]
            rows: [ { name: "docs", size: 2, rows: [ { name: "a", size: 1 }, { name: "sub", size: 1, rows: [ { name: "deep", size: 0 } ] } ] }, { name: "bin", size: 0 } ]
        }
        delegate: Item {
            implicitWidth: 60; implicitHeight: 20
            required property bool isTreeNode; required property bool expanded
            required property bool hasChildren; required property int depth
            required property string display
        }
        function cells() { var s = []; for (var r = 0; r < rows; ++r) { var c = itemAtCell(Qt.point(0, r)); s.push(c.display + c.depth + (c.expanded ? "+" : "") + (c.hasChildren ? ">" : "")) } return s.join(" ") }
        function indexes() { var i = index(2, 0); return [i.row, i.parent.row, tm.data(i), rowAtIndex(i), cellAtIndex(i).y, depth(2), isExpanded(0), isExpanded(1), tm.data(modelIndex(Qt.point(1, 2)))].join(" ") }
        function nodes() { return [itemAtCell(Qt.point(0, 0)).isTreeNode, itemAtCell(Qt.point(1, 0)).isTreeNode, itemAtCell(Qt.point(1, 0)).display, columns].join(" ") }
        function reach() { expandToIndex(tm.index([0, 1, 0], 0)) }
        function grow() { tm.appendRow(tm.index([0], 0), { name: "z", size: 0 }) }
        function root() { rootIndex = index(0, 0) }
        function report() { return [roots, rootIndex.valid, rows].join(" ") }
    }

    // A column picked in a tree model is that column of the rows under the
    // same parent, as QItemSelectionModel's Columns spans them: data@row/parent row.
    ItemSelectionModel { id: picks; model: tm }
    function pickColumn(path, column) {
        picks.select(tm.index(path, column), ItemSelectionModel.ClearAndSelect | ItemSelectionModel.Columns)
        return picks.selectedIndexes.map(i => tm.data(i) + "@" + i.row + "/" + i.parent.row).join(" ")
    }

    // A delegate that requires nothing still sees its cell and its roles,
    // and not what the tree says of its row.
    TreeView {
        id: plain
        x: 210; width: 200; height: 100
        property string out: ""
        property string nav: [editTriggers, selectionBehavior, selectionMode, keyNavigationEnabled, pointerNavigationEnabled, reuseItems, alternatingRows, currentRow].join(" ")
        model: Tree {
            names: ["name"]
            rows: [ { name: "docs", rows: [ { name: "a" } ] }, { name: "bin" } ]
        }
        delegate: Item {
            implicitWidth: 60; implicitHeight: 20
            Component.onCompleted: if (row === 1) plain.out = [row, column, display, model.display, modelData, typeof hasChildren, typeof isTreeNode, typeof model.depth].join(" ")
        }
    }

    // Only the columns in sight have delegates.
    TreeView {
        id: wide
        x: 210; y: 110; width: 100; height: 100
        model: Tree {
            names: ["a", "b", "c", "d"]
            rows: [ { a: 1, b: 2, c: 3, d: 4 }, { a: 5, b: 6, c: 7, d: 8 } ]
        }
        delegate: Item { implicitWidth: 80; implicitHeight: 20 }
        function go() {
            var s = []
            for (var c = 0; c < 4; ++c) s.push(itemAtCell(Qt.point(c, 0)) ? 1 : 0)
            return s.join("") + " " + leftColumn + "-" + rightColumn + " w" + contentWidth
        }
    }

    // What is attached to a delegate, and the pool it goes to.
    TreeView {
        id: pooled
        x: 420; width: 200; height: 100
        property string seen: ""
        property int pools: 0
        property int reuses: 0
        model: Tree {
            names: ["name"]
            rows: { var r = []; for (var i = 0; i < 40; ++i) r.push({ name: "n" + i }); return r }
        }
        delegate: Item {
            required property string display
            objectName: "cell " + display
            implicitWidth: 60; implicitHeight: 20
            TableView.onPooled: pooled.pools++
            TableView.onReused: pooled.reuses++
            Component.onCompleted: if (row === 0) pooled.seen = (TableView.view === pooled) + " " + TableView.editDelegate
        }
        function go() { return seen + " " + (pools > 0) + " " + (reuses > 0) }
        function shown(name) { for (var r = topRow; r <= bottomRow; ++r) { var c = itemAtCell(Qt.point(0, r)); if (c && c.objectName === name) return c.visible } return false }
    }

    // Without reuseItems a delegate out of sight is not pooled.
    TreeView {
        id: unpooled
        x: 420; y: 110; width: 200; height: 100
        reuseItems: false
        property int pools: 0
        property int reuses: 0
        model: Tree {
            names: ["name"]
            rows: { var r = []; for (var i = 0; i < 40; ++i) r.push({ name: "n" + i }); return r }
        }
        delegate: Item {
            implicitWidth: 60; implicitHeight: 20
            TableView.onPooled: unpooled.pools++
            TableView.onReused: unpooled.reuses++
        }
        function go() { return (pools > 0) + " " + (reuses > 0) }
    }
}
