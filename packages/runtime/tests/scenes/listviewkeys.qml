import QtQuick
import QtQuick.Controls

// A list whose keys move what it has selected, as a mail reader's does
// (ljos-web#319): the view has focus, its own key navigation is off, and
// its `Keys` move a selection the view's current item follows. A click on
// a row selects it and gives the view the keys back. A field above it, as
// a search field above a list, takes keys only when it has focus.
Item {
    id: root
    width: 400
    height: 300

    property alias view: view
    property alias field: field
    property alias listed: listed
    property alias names: names
    property int selected: -1
    property int picked: 0
    property var log: []

    TextField {
        id: field
        width: parent.width
        height: 40
        Keys.onPressed: (event) => {
            if (event.key === Qt.Key_Down) {
                root.selected = 0
                view.forceActiveFocus()
                event.accepted = true
            }
        }
    }

    ListView {
        id: view
        y: 40
        width: parent.width
        height: 260
        clip: true
        focus: true
        activeFocusOnTab: true
        keyNavigationEnabled: false
        model: 40
        currentIndex: root.selected
        onCurrentIndexChanged: root.log.push("current " + currentIndex)

        Keys.onPressed: (event) => {
            const at = root.selected
            let handled = true
            if (event.key === Qt.Key_Down) root.selected = Math.min(at + 1, view.count - 1)
            else if (event.key === Qt.Key_Up) root.selected = Math.max(at - 1, 0)
            else if (event.key === Qt.Key_PageDown) root.selected = Math.min(at + 10, view.count - 1)
            else if (event.key === Qt.Key_PageUp) root.selected = Math.max(at - 10, 0)
            else handled = false
            if (handled) event.accepted = true
        }

        delegate: Rectangle {
            id: row
            required property int index
            width: ListView.view.width
            height: 26
            color: ListView.isCurrentItem ? "lightsteelblue" : "white"
            Text { anchors.verticalCenter: parent.verticalCenter; x: 8; text: "row " + row.index }
            TapHandler {
                onTapped: {
                    root.selected = row.index
                    view.forceActiveFocus()
                }
            }
        }
    }

    // The view moves its current row itself as rows come and go above it,
    // and what the QML binds it to still moves it after: in Qt a view's own
    // change leaves the binding where it is.
    ListModel {
        id: names
        Component.onCompleted: {
            for (let i = 0; i < 20; i++) names.append({ name: "name " + i })
        }
    }

    ListView {
        id: listed
        y: 300
        width: parent.width
        height: 100
        model: names
        currentIndex: root.picked
        delegate: Text { required property string name; text: name; height: 20 }
    }
}
