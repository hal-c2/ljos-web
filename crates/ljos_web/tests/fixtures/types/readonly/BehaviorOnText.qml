import QtQuick
Item {
    id: root
    Text { id: sized }
    Badge { id: used }
    Text { Behavior on implicitWidth { NumberAnimation { duration: 100 } } }
}
