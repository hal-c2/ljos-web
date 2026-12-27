import QtQuick
import QtQuick.Layouts

// Where a proxy's target is, and how big, once a program or a binding of its
// own said otherwise: until the proxy itself is moved or sized.
Item {
    id: root
    objectName: "root"
    width: 400
    height: 300
    property real wide: 5
    property bool on: false

    component Proxy: LayoutItemProxy { width: 40; height: 40 }

    Rectangle { id: box; objectName: "box"; implicitWidth: 30; implicitHeight: 20 }
    Proxy { id: p; objectName: "p"; target: box }
    Rectangle { id: other; objectName: "other"; implicitWidth: 60; implicitHeight: 50 }

    // The proxy is at 110,54 of the root.
    Rectangle { id: far; objectName: "far"; implicitWidth: 30; implicitHeight: 20 }
    Item {
        id: group
        objectName: "group"
        x: 100
        y: 50
        Proxy { id: g; objectName: "g"; x: 10; y: 4; target: far }
    }
    Item { id: scaled; objectName: "scaled"; x: 20; y: 10; scale: 2; transformOrigin: Item.TopLeft }

    // What it says of itself is bound: here the proxy's word was the last.
    Rectangle { id: bound; objectName: "bound"; x: root.wide; width: root.wide; implicitHeight: 20; visible: root.on }
    Proxy { id: b; objectName: "b"; target: bound; visible: false }

    Rectangle { id: inRow; objectName: "inRow"; implicitWidth: 30; implicitHeight: 20 }
    RowLayout {
        id: row
        width: 200
        height: 50
        spacing: 0
        LayoutItemProxy { id: r; objectName: "r"; target: inRow }
        Item { implicitWidth: 10; implicitHeight: 10; Layout.fillWidth: true }
    }

    function say(what, item) {
        said.push(what + ": in " + (item.parent ? item.parent.objectName : "null") + (item.visible ? ", " : ", hidden, ")
            + item.x + "," + item.y + " " + item.width + "x" + item.height)
    }
    property var said: []
    property int step: 0
    readonly property var steps: [
        () => { say("made", box); box.x = 3; box.width = 5; say("written", box) },
        () => { p.x = 10; say("p moved", box) },
        () => { p.z = 1; p.width = 41; say("p 41 wide", box) },
        () => { box.x = 3; box.width = 41; say("written again", box) },
        () => { p.implicitWidth = 77; say("p implicitly 77", box) },
        () => { p.x = 0; say("p back", box) },
        () => { box.visible = false; say("hidden", box); p.width = 42; say("hidden, p 42 wide", box) },
        () => { box.visible = true; say("shown", box) },
        () => { p.target = other; say("p given another", box); say("the other", other) },
        () => { p.target = null; say("p cleared", other) },

        () => { say("far made", far); far.parent = root; far.x = 1; far.y = 2; say("far at root", far) },
        () => { g.width = 41; say("g 41 wide", far) },
        () => { group.x = 110; say("group moved", far) },
        () => { g.x = 11; say("g moved", far) },
        () => { far.parent = group; g.width = 42; say("far in group, g 42 wide", far) },
        () => { far.parent = scaled; g.width = 44; say("far in scaled, g 44 wide", far) },
        () => { far.parent = g; g.width = 45; say("far in g, g 45 wide", far) },

        () => { say("bound made", bound); b.visible = true; say("b shown", bound) },
        () => { root.wide = 6; say("bound to 6", bound) },
        () => { b.width = 41; say("b 41 wide", bound) },
        () => { root.wide = 7; root.on = true; say("bound to 7, and on", bound) },
        () => { root.on = false; say("bound off", bound) },
        () => { b.visible = false; b.visible = true; say("b hidden and shown", bound) },
        () => { root.on = true; root.on = false; say("bound on and off", bound) },

        () => { say("row made", inRow); inRow.x = 3; inRow.width = 5; say("written in the row", inRow) },
        () => { row.width = 210; row.spacing = 4 },
        () => { say("row wider", inRow); r.Layout.leftMargin = 6 },
        () => { say("row margin", inRow); inRow.width = 5; inRow.implicitWidth = 33 },
        () => say("implicitly 33", inRow)
    ]
    // Whether there is more to do.
    function next() {
        steps[step++]()
        return step < steps.length
    }
}
