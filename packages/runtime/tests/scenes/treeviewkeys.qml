// Moving through a TreeView with the keys and the pointer, and selecting
// in it. What `go()` answers is asked of Qt 6.11 too, with a TreeModel of
// the same rows, after the same keys and taps.
import QtQuick
import QtQuick.Controls
import Tables

Item {
    id: root
    width: 200; height: 300
    property alias tv: tv
    property bool styled: false

    Component {
        id: plainCell
        Item { implicitWidth: 60; implicitHeight: 20 }
    }
    Component {
        id: styledCell
        TreeViewDelegate {}
    }

    TreeView {
        id: tv
        width: 200; height: 300; focus: true
        property var items: [ { name: "docs", rows: [ { name: "a" }, { name: "b", rows: [ { name: "x" } ] } ] },
                              { name: "bin" }, { name: "lib", rows: [ { name: "c" } ] } ]
        selectionModel: ItemSelectionModel {}
        model: Tree { names: ["name"]; rows: tv.items }
        delegate: root.styled ? styledCell : plainCell
        function go() {
            var s = [], all = selectionModel.selectedIndexes, e = []
            for (var i = 0; i < all.length; ++i) s.push(rowAtIndex(all[i]))
            for (var r = 0; r < rows; ++r) if (isExpanded(r)) e.push(r)
            return currentRow + " " + currentColumn + " [" + s.join(",") + "] e" + e.join(",")
        }
        function thirteen() { var r = []; for (var i = 0; i < 13; ++i) r.push({ name: "r" + i }); items = r }
    }
}
