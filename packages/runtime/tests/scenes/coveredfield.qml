// Fields with an item over them, as a style puts its placeholder: a Text
// takes no press, so the field under it does; a MouseArea takes it, so the
// field does not. Drawn over it from beside it, as a code's boxes are
// over the one field that takes the code, the same.
import QtQuick
import QtQuick.Templates as T

Item {
    id: root
    width: 400
    height: 300

    property alias covered: covered
    property alias area: area
    property alias taken: taken
    property alias ringed: ringed
    property alias linked: linked
    property alias boxed: boxed
    property int presses: 0

    T.TextField {
        id: covered
        x: 10
        y: 10
        width: 200
        height: 40
        padding: 6
        // Empty, as a placeholder is with no placeholderText: still there.
        Text {
            x: covered.leftPadding
            y: covered.topPadding
            width: covered.width - covered.leftPadding - covered.rightPadding
            height: covered.height - covered.topPadding - covered.bottomPadding
            text: ""
        }
    }

    T.TextArea {
        id: area
        x: 10
        y: 60
        width: 200
        height: 60
        padding: 6
        Text {
            anchors.fill: parent
            text: "placeholder"
        }
    }

    T.TextField {
        id: taken
        x: 10
        y: 140
        width: 200
        height: 40
        MouseArea {
            anchors.fill: parent
            onPressed: root.presses++
        }
    }

    // A focus ring drawn as a child of a read-only field: a Rectangle over
    // the text. It takes no press, so a double-click on a word selects it.
    TextInput {
        id: ringed
        x: 10
        y: 200
        width: 300
        height: 20
        readOnly: true
        selectByMouse: true
        font.pixelSize: 16
        text: "first second third"
        Rectangle {
            anchors.fill: parent
            color: "transparent"
            border.width: 1
        }
    }

    // A link inside a field: an item whose role is Link and which has an
    // address. The browser follows it (link.js), so it keeps its presses.
    TextInput {
        x: 10
        y: 240
        width: 300
        height: 20
        text: "see help"
        Item {
            id: linked
            x: 200
            width: 60
            height: 20
            Accessible.role: Accessible.Link
            property string href: "/help"
        }
    }

    // A field under items that are not its own: boxes drawn over it, a
    // dash in one. They take no press, so the field does.
    T.TextField {
        id: boxed
        x: 220
        y: 10
        width: 160
        height: 40
    }
    Rectangle {
        x: 220
        y: 10
        width: 160
        height: 40
        border.width: 1
        Text {
            anchors.centerIn: parent
            text: "–"
        }
    }
}
