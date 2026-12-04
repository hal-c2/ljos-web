// A folder tree as an application writes one: a TreeViewDelegate with its
// own content and background, a row height of its own, roles of its own,
// a click that picks a row and a right click its own TapHandler hears.
// What `read()` answers is asked of Qt 6.11 too, with a TreeModel of the
// same rows, after the same clicks.
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import Tables

Item {
    id: root
    width: 300; height: 300
    property alias tree: tree
    property string selectedPath: ""
    property string menuAt: ""
    property string currentPath: ""

    TreeView {
        id: tree
        anchors.fill: parent
        clip: true
        reuseItems: false
        model: Tree {
            id: folders
            names: ["name"]; roles: ["edit", "toolTip", "statusTip"]
            rows: [ { name: "src", edit: "src", toolTip: "/src", statusTip: "dir", rows: [ { name: "main.rs", edit: "main.rs", toolTip: "/src/main.rs", statusTip: "file" }, { name: "ui", edit: "ui", toolTip: "/src/ui", statusTip: "dir", rows: [ { name: "tree.rs", edit: "tree.rs", toolTip: "/src/ui/tree.rs", statusTip: "file" } ] } ] },
                    { name: "README", edit: "README", toolTip: "/README", statusTip: "file" } ]
        }
        columnWidthProvider: column => column === 0 ? tree.width : 0
        selectionModel: ItemSelectionModel {
            model: tree.model
            onCurrentChanged: root.currentPath = folders.data(currentIndex, "toolTip") ?? ""
        }
        editTriggers: TableView.NoEditTriggers
        ScrollBar.vertical: ScrollBar {}
        delegate: TreeViewDelegate {
            id: folderRow
            // `display` is the button's own, so the name is the edit role.
            required property string edit
            required property string toolTip
            required property string statusTip
            readonly property bool isDirectory: statusTip === "dir"
            implicitWidth: tree.width
            implicitHeight: 38
            text: edit
            highlighted: root.selectedPath === toolTip
            contentItem: RowLayout {
                spacing: 8
                Rectangle { objectName: "icon"; implicitWidth: 16; implicitHeight: 16; color: folderRow.isDirectory ? (folderRow.expanded ? "#ffaa00" : "#aa7700") : "#888888" }
                Label { objectName: "name"; Layout.fillWidth: true; text: folderRow.edit; elide: Text.ElideRight }
            }
            background: Rectangle {
                color: folderRow.highlighted ? "#25314d" : folderRow.hovered ? "#18181b" : "transparent"
            }
            onClicked: root.selectedPath = toolTip
            TapHandler {
                acceptedButtons: Qt.RightButton
                onTapped: {
                    root.selectedPath = folderRow.toolTip
                    root.menuAt = folderRow.toolTip + " " + folderRow.height
                }
            }
        }
    }

    function read() {
        const rows = []
        for (let r = 0; r < tree.rows; r++) {
            const c = tree.itemAtCell(Qt.point(0, r))
            const icon = c.contentItem.children[0]
            rows.push([c.edit, c.y, c.height, c.depth, c.expanded, c.hasChildren, c.indicator.visible, String(icon.color), String(c.background.color)])
        }
        return { rows: rows, selectedPath: root.selectedPath, menuAt: root.menuAt, currentPath: root.currentPath, current: tree.currentRow }
    }
}
