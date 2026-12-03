import QtQuick
import Parts

// Qt's QML in a project migrating to Ljós's API a file at a time: it uses
// Badge.ljos beside it by name, and Parts' Tool, which the module's qmldir
// names as a `.ljos` file. Badge.ljos is made of Card.qml.
Rectangle {
    id: page
    property int taps: 0
    width: 320
    height: 200
    color: "#20304a"

    Column {
        anchors.centerIn: parent
        spacing: 12
        Badge { label: "taps " + page.taps }
        Tool { label: "from a qmldir" }
    }

    MouseArea {
        anchors.fill: parent
        onClicked: page.taps += 1
    }
}
