import QtQuick
Item {
    id: root
    Text { id: sized }
    Badge { id: used }
    Badge { Behavior on chained { NumberAnimation { duration: 100 } } }
}
