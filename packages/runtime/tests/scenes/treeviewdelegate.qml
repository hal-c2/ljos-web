// The TreeViewDelegate of each style: how far a row's text and indicator
// are moved right by its depth, which rows show the indicator, and what a
// tap does. What the functions answer is asked of Qt 6.11 too, with a
// TreeModel of the same rows.
import QtQuick
import QtQuick.Controls
import QtQuick.Controls.Basic as B
import QtQuick.Controls.Fusion as F
import QtQuick.Controls.Material as M
import QtQuick.Controls.Universal as U
import Tables

Item {
    id: root
    width: 1550; height: 300
    property alias tv: tv
    property var styles: ({ basic: basic, fusion: fusion, material: material, universal: universal })

    // The rows every view here shows.
    property var tree: [ { name: "docs", rows: [ { name: "sub", rows: [ { name: "deep" } ] } ] }, { name: "bin" } ]

    // The style the application is given.
    TreeView {
        id: tv
        width: 300; height: 300
        selectionModel: ItemSelectionModel {}
        model: Tree { names: ["name"]; rows: root.tree }
        delegate: TreeViewDelegate {}
        function d(r) { return itemAtCell(Qt.point(0, r)) }
        function metrics() { var c = d(0); return [c.indentation, c.leftMargin, c.rightMargin, c.implicitHeight, c.text === "", c.contentItem.text, c.leftPadding].join(" ") }
        function pads() { return [d(0).leftPadding, d(1).leftPadding, d(2).leftPadding, d(2).indicator.x].join(" ") }
        function marks() { var s = []; for (var r = 0; r < rows; ++r) { var c = d(r); s.push(c.contentItem.text + (c.expanded ? "+" : "") + (c.current ? "*" : "") + (c.selected ? "#" : "") + (c.indicator.visible ? ">" : "")) } return s.join(" ") + " " + selectionModel.hasSelection }
        function shades() { return [d(0).background.color, d(1).background.color].join(" ") }
    }

    TreeView { id: basic; x: 310; width: 300; height: 300; model: Tree { names: ["name"]; rows: root.tree } delegate: B.TreeViewDelegate {} }
    TreeView { id: fusion; x: 620; width: 300; height: 300; model: Tree { names: ["name"]; rows: root.tree } delegate: F.TreeViewDelegate {} }
    TreeView { id: material; x: 930; width: 300; height: 300; model: Tree { names: ["name"]; rows: root.tree } delegate: M.TreeViewDelegate {} }
    TreeView { id: universal; x: 1240; width: 300; height: 300; model: Tree { names: ["name"]; rows: root.tree } delegate: U.TreeViewDelegate {} }

    function expandStyles() {
        for (const name in styles)
            styles[name].expandRecursively()
    }

    // A style's numbers, once every row is expanded: what it sets, the room
    // left of each row's text and indicator, which rows show the
    // indicator, and where the rows are.
    function style(name) {
        const tv = styles[name]
        const d = (r) => tv.itemAtCell(Qt.point(0, r))
        const c = d(0)
        const i = c.indicator
        return {
            props: [c.indentation, c.leftMargin, c.rightMargin, c.spacing],
            pads: [d(0).leftPadding, d(1).leftPadding, d(2).leftPadding, c.rightPadding, c.topPadding, c.bottomPadding],
            indicator: [i.x, i.y, i.width, i.height, d(1).indicator.x, d(2).indicator.x],
            shown: [d(0).indicator.visible, d(1).indicator.visible, d(2).indicator.visible, d(3).indicator.visible],
            rowsAt: [d(0).y, d(1).y, d(2).y, d(3).y],
        }
    }
}
