// What asks for a role of Ljos.Design for the first time while the page
// settles: the module's singletons are made there, each with the page's theme
// on it.
import QtQuick
import Ljos.Design

Item {
    id: root
    width: 200
    height: 100

    property bool moved: false
    property bool bound: false
    property bool listened: false
    property bool stated: false
    property bool asked: false
    property int heard: 0
    property alias box: box
    property alias asker: asker

    Rectangle {
        id: box
        width: root.moved ? 100 : 10
        height: 10
        Behavior on width { NumberAnimation { duration: Motion.moveSmall } }
        states: State {
            name: "round"
            when: root.stated
            PropertyChanges { box.radius: Corners.medium }
        }
    }
    // `enabled` is asked for as the keys are given.
    Item { id: asker; focus: root.asked; enabled: root.asked ? Colors.border !== undefined : true }
    Binding { target: box; property: "height"; value: Spacing.md; when: root.bound }
    // Read by nobody until something listens to it.
    QtObject { id: quiet; property int size: Typography.bodySize }
    Connections {
        target: root.listened ? quiet : null
        function onSizeChanged() { root.heard++ }
    }
}
