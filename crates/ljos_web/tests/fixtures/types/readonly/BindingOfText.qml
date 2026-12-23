import QtQuick
Item {
    id: root
    Text { id: sized }
    Badge { id: used }
    Binding { sized.implicitWidth: 500 }
}
