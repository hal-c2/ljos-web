import QtQuick
Item {
    id: root
    Text { id: sized }
    Badge { id: used }
    Badge { chained: 9 }
}
