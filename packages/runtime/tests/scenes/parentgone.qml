import QtQuick
import QtQml.Models
import QtQuick.Layouts

// Items made by something and shown in another item: which are still there
// once what made them has unmade them, and where the ones after them are.
Item {
    id: root
    width: 400
    height: 400
    property bool on: true

    component Away: Rectangle { implicitWidth: 20; implicitHeight: 20; width: 20; height: 20 }

    Column { id: repeated; Repeater { model: root.on ? 2 : 0; Away { parent: repeated2 } } }
    Column { id: repeated2; Item { width: 5; height: 5 } }

    Column { id: loaded }
    Loader { active: root.on; sourceComponent: Away { parent: loaded } }

    Column { id: listed }
    ListView { width: 50; height: 100; model: root.on ? 2 : 0; delegate: Away { parent: listed } }

    Column { id: instantiated }
    Instantiator { model: root.on ? 2 : 0; delegate: Away { parent: instantiated } }

    Column { id: nested }
    Repeater { model: root.on ? 2 : 0; Item { Away { parent: nested } } }

    Column { id: moved }
    Repeater { id: movedRows; model: root.on ? 2 : 0; Away {} }

    Column { id: changed }
    Repeater {
        id: changedRows
        model: root.on ? 2 : 0
        Item {
            id: row
            Away { id: goer }
            states: State { name: "out"; ParentChange { target: goer; parent: changed } }
        }
    }

    Column { id: proxied; LayoutItemProxy { id: proxy } }
    Loader { id: proxiedMaker; active: root.on; sourceComponent: Item { property alias goer: inner; Away { id: inner } } }

    Column { id: created }
    Component { id: maker; Away {} }
    property var dropped: null

    function next() {
        if (dropped) { on = false; dropped.destroy(); return }
        movedRows.itemAt(0).parent = moved
        changedRows.itemAt(0).state = "out"
        proxy.target = proxiedMaker.item.goer
        dropped = maker.createObject(root)
        dropped.parent = created
    }

    function all() {
        return [["repeated", repeated2], ["loaded", loaded], ["listed", listed], ["instantiated", instantiated], ["nested", nested], ["moved", moved], ["changed", changed], ["proxied", proxy], ["created", created]]
            .map(([name, box]) => name + ": " + box.children.length + " in it, " + box.implicitHeight + " high")
    }
}
