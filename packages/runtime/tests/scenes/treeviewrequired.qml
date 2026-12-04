// What a TreeViewDelegate requires of the view that makes it: ljos-ui's
// scenario (features/controls/tree-view-delegate-required.feature,
// verified on Qt 6.11.2).
import QtQuick
import QtQuick.Controls
import QtQuick.Templates as T

Item {
    id: root
    width: 100; height: 100

    Component { id: styled; TreeViewDelegate {} }
    Component { id: template; T.TreeViewDelegate {} }

    // Made without a view: Qt makes nothing.
    function bare() {
        return styled.createObject(root) === null ? "null" : "made"
    }
    // The template given all it requires is made.
    function given() {
        var d = template.createObject(root, { treeView: null, depth: 2, hasChildren: true, expanded: false,
                                              isTreeNode: true, current: false, selected: true, editing: false })
        return [d.depth, d.hasChildren, d.selected].join(" ")
    }
}
