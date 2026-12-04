// A ListView with a ScrollBar whose rows are as tall as where it is
// scrolled to says: scrolled down, its extent grows while the bar follows
// it, and neither is moved back by the other.
import QtQuick
import QtQuick.Templates
import QtQuick.Templates as T

Item {
    width: 400
    height: 640

    property alias view: view
    property alias bar: bar

    ListView {
        id: view
        width: 400
        height: 620
        topMargin: 12
        bottomMargin: 12
        model: 3
        delegate: Item {
            width: ListView.view.width
            height: ListView.view.contentY > 20 ? 400 : 30
        }
        ScrollBar.vertical: T.ScrollBar {
            id: bar
            implicitWidth: 10
            contentItem: Item {}
        }
    }
}
