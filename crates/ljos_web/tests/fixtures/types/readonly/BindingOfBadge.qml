import QtQuick
Item {
    id: root
    Text { id: sized }
    Badge { id: used }
    Binding { used.energy: 9 }
}
