import QtQuick

// The way Qt's documentation fades a removed row out: an animation given to
// the delegate's `ListView.onRemove`, which holds the delegate meanwhile.
Item {
    id: root
    width: 100
    height: 200
    property var log: []

    ListView {
        id: view
        anchors.fill: parent
        model: ListModel {
            id: rows
            ListElement { name: "a" }
            ListElement { name: "b" }
            ListElement { name: "c" }
        }
        delegate: Rectangle {
            id: row
            required property string name
            width: 100; height: 20; color: "teal"
            ListView.onRemove: SequentialAnimation {
                PropertyAction { target: row; property: "ListView.delayRemove"; value: true }
                NumberAnimation { target: row; property: "scale"; to: 0; duration: 100 }
                PropertyAction { target: row; property: "ListView.delayRemove"; value: false }
            }
            Component.onDestruction: root.log.push(`${name} gone at ${scale}`)
        }
    }

    function shown() {
        const rows = []
        for (const item of view.contentItem.children) if (item.name) rows.push([item.name, item.y, Math.round(item.scale * 100) / 100])
        return rows.sort((one, other) => one[1] - other[1])
    }
    function remove(at) { rows.remove(at) }
}
