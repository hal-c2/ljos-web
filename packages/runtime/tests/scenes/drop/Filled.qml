import QtQuick
import QtQuick.Layouts
import Shop

// A site's shell with a block that a layout sizes.
RowLayout {
    width: 300
    height: 90
    spacing: 0
    Item { implicitWidth: 50; implicitHeight: 20 }
    Basket { id: basket; Layout.fillWidth: true; Layout.fillHeight: true }
}
