import QtQuick
Item {
    id: root
    Text { id: sized }
    Badge { id: used }
    states: State { PropertyChanges { sized.implicitWidth: 500 } }
}
