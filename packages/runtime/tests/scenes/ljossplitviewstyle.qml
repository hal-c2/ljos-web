// Ljós's own split view (#283): each handle is a window splitter. What is
// expected is what ljos-ui's engine answers (features/controls/
// ljos-style-split-view.feature).
import QtQuick
import Ljos.Controls
import Ljos.Design

Item {
    id: root
    width: 400
    height: 300
    Component.onCompleted: Theme.accent = "#0066cc"

    property bool rtl: false
    property bool column: false

    property alias view: view
    property alias a: a
    property alias b: b

    // The handle's line and ring, which the style names.
    function part(name) {
        const find = (item) => {
            if (item.objectName === name) return item;
            for (let i = 0; i < item.children.length; i++) {
                const found = find(item.children[i]);
                if (found) return found;
            }
            return null;
        };
        return find(view);
    }

    SplitView {
        id: view
        anchors.fill: parent
        orientation: root.column ? Qt.Vertical : Qt.Horizontal
        LayoutMirroring.enabled: root.rtl
        Rectangle {
            id: a; implicitWidth: 100; implicitHeight: 100
            SplitView.minimumWidth: 50; SplitView.maximumWidth: 200
            SplitView.minimumHeight: 50; SplitView.maximumHeight: 200
        }
        Rectangle { id: b; SplitView.fillWidth: true; SplitView.fillHeight: true }
    }
}
