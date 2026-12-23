import QtQuick
Item {
    id: root
    Text { id: sized }
    Badge { id: used }
    Item { readonly property alias size: used.level; Behavior on size { NumberAnimation { duration: 100 } } }
}
