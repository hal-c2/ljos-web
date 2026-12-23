import QtQuick
Item {
    id: root
    Text { id: sized }
    Badge { id: used }
    Text { NumberAnimation on implicitWidth { to: 40; duration: 100 } }
}
