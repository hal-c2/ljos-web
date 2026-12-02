import QtQuick

// Qt's QML with a table of rows: lowered, the rows are a module the pass
// writes beside it (`Shell.rows.ts`), which is lowered with this file
// whatever a function of the file says of the module's own name.
Rectangle {
    width: 320
    height: 200
    color: "#20304a"

    ListModel {
        id: fruits
        ListElement { name: "Apple" }
        ListElement { name: "Pear" }
    }

    Column {
        anchors.centerIn: parent
        spacing: 8
        Repeater {
            model: fruits
            Text { text: model.name; color: "#f0c040" }
        }
    }
}
