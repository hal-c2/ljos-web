import QtQuick
import QtQuick.Layouts

// Proxies of an item that goes: one a Loader made, which a binding names or a
// script gave, one `createObject` made and one of a Repeater's. The second of
// each two is shown and has the item; the first is shown in its place once
// the item is gone.
Item {
    id: root
    width: 200
    height: 200
    property int step: 0
    property bool turned: false
    property Item made
    property var told: []

    component Proxy: LayoutItemProxy {
        required property string name
        width: 40
        height: 40
        onTargetChanged: root.told.push(name)
    }
    component First: Proxy { visible: root.turned }
    component Second: Proxy { visible: !root.turned }

    Component { id: box; Rectangle { implicitWidth: 30; implicitHeight: 20 } }
    Loader { id: loader; sourceComponent: box }
    Loader { id: other; sourceComponent: box }
    Repeater { id: rows; model: 1; Rectangle { implicitWidth: 30; implicitHeight: 20 } }

    First { id: a; name: "a"; target: loader.item }
    Second { id: b; name: "b"; target: loader.item }
    First { id: c; name: "c" }
    Second { id: d; name: "d" }
    First { id: e; name: "e" }
    Second { id: f; name: "f" }
    First { id: g; name: "g" }
    Second { id: h; name: "h" }
    readonly property var proxies: [a, b, c, d, e, f, g, h]

    readonly property var steps: [
        () => {
            made = box.createObject(root)
            c.target = d.target = other.item
            e.target = f.target = made
            g.target = h.target = rows.itemAt(0)
        },
        () => { loader.active = false; other.active = false; made.destroy(); rows.model = 0 },
        () => { turned = true },
        () => { loader.active = true }
    ]
    function next() {
        told = []
        steps[step++]()
    }

    // What each has: whether it names a target, how many items are in it and
    // how big it is implicitly; and who was told of another target.
    function all() {
        const said = proxies.map((proxy) => proxy.name + (proxy.target ? " item " : " null ") + proxy.children.length + " " + proxy.implicitWidth + "x" + proxy.implicitHeight)
        return said.join(", ") + "; told " + told.slice().sort().join("")
    }
}
