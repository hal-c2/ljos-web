import QtQuick
Item {
    id: root
    Text { id: sized }
    Badge { id: used }
    Item { readonly property real energy: 1; Behavior on energy { NumberAnimation { duration: 100 } } }
}
