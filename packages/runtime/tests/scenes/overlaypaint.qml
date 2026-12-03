import QtQuick
import QtQuick.Templates as T

// What is under a popup, drawn before it opens and again once it has
// closed. Rounded, bordered bars cross the popup's top edge, as a page's
// search field lies under a toast stacked from the top of its window:
// their curves are where a repaint of only what the popup covered drew
// the corners again a shade off.
Item {
    id: root
    width: 400
    height: 300
    property alias notice: notice

    Rectangle {
        anchors.fill: parent
        color: "#f5f4f0"
    }
    Repeater {
        model: 6
        Rectangle {
            x: 8 + index * 64
            y: 6 + index % 3
            width: 56
            height: 32
            radius: 16
            color: "#fbfaf7"
            border.color: "#8c867b"
            border.width: 1
        }
    }

    T.Popup {
        id: notice
        x: (root.width - width) / 2
        y: 16
        width: 240
        height: 56
        background: Rectangle {
            radius: 12
            color: "#f8f9fa"
            border.color: "#8e9194"
        }
    }

    function step(i) {
        switch (i) {
        case 0: notice.open(); break
        case 1: notice.close(); break
        }
    }
}
