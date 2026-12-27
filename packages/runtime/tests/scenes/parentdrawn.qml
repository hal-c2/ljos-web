import QtQuick
import QtQuick.Layouts

// Each container leaves its item out for having no size, or for being
// hidden, or as not current; the item is then moved to a holder of its own
// and given a size: is it drawn there?
Rectangle {
    id: root
    width: 300; height: 100; color: "white"
    property var items: [a, b, c, d, e, f, g, h]
    Repeater { id: holders; model: 8; Item { required property int index; x: index * 30; y: 60; width: 20; height: 20 } }
    Column { Rectangle { id: a; color: "blue" } }
    Row { Rectangle { id: b; color: "blue" } }
    Grid { Rectangle { id: c; color: "blue" } }
    Flow { Rectangle { id: d; color: "blue" } }
    ColumnLayout { Rectangle { id: e; color: "blue" } }
    RowLayout { Rectangle { id: f; color: "blue" } }
    GridLayout { Rectangle { id: g; color: "blue" } }
    StackLayout { Rectangle { id: h; color: "blue" } }

    function next() {
        for (let i = 0; i < 8; i++) {
            const item = root.items[i]
            item.parent = holders.itemAt(i)
            item.x = 0; item.y = 0
            item.width = 20; item.height = 20
        }
    }
}
