// The handles of a split view that are window splitters (#283): what is
// expected is what ljos-ui's engine answers (features/controls/
// ljos-split-view-handles.feature), and with the switch off, what Qt's
// handles do: no keyboard.
import QtQuick
import Ljos.Controls

Item {
    id: root
    width: 400
    height: 300

    property bool three: true
    property bool splitter: true
    property bool swap: false

    property alias view: view
    property alias a: a
    property alias m: m
    property alias b: b

    Component { id: plain; Item { implicitWidth: 8; implicitHeight: 300; Accessible.name: "Resize" } }
    Component { id: mine; Item { implicitWidth: 8; implicitHeight: 300; Accessible.name: "Mine" } }

    SplitView {
        id: view
        anchors.fill: parent
        windowSplitter: root.splitter
        collapseDuration: 200
        handle: root.swap ? mine : plain
        Rectangle { id: a; implicitWidth: 100; SplitView.minimumWidth: 50; SplitView.maximumWidth: 200 }
        Rectangle { id: m; visible: root.three; implicitWidth: 100; SplitView.minimumWidth: 50; SplitView.maximumWidth: 200 }
        Rectangle { id: b; SplitView.fillWidth: true }
    }
}
