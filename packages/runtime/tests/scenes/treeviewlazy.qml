// A tree model that says a folder has rows before it has read them: the
// view asks for them when the folder is expanded, and they come later, as
// rows inserted. As in ljos-ui, whose scenario this is (Qt's TreeModel
// has every row from the start).
import QtQuick
import Tables

Item {
    id: root
    width: 200; height: 300
    property alias tv: tv
    property alias files: files

    TreeView {
        id: tv
        anchors.fill: parent
        model: Tree {
            id: files
            names: ["name"]
            rows: [ { name: "docs", later: true, rows: [ { name: "a.txt" }, { name: "b.txt" } ] }, { name: "bin" } ]
        }
        delegate: Item {
            implicitWidth: 60; implicitHeight: 20
            required property bool expanded; required property bool hasChildren
            required property int depth; required property string display
        }
        function cells() { var s = []; for (var r = 0; r < rows; ++r) { var c = itemAtCell(Qt.point(0, r)); s.push(c.display + c.depth + (c.expanded ? "+" : "") + (c.hasChildren ? ">" : "")) } return s.join(" ") }
    }
}
