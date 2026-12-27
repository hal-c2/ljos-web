import QtQuick
import QtQuick.Layouts

// Targets with bindings of their own that follow what their proxy makes of
// them, which stay what the proxy says; and one whose own binding changes
// with its proxy's.
Item {
    id: root
    width: 400
    height: 300
    property bool on: true

    component Proxy: LayoutItemProxy { width: 40; height: 40 }

    Rectangle { id: inner; width: parent.width / 2; height: parent.height / 2; x: parent.width - width; y: (parent.height - height) / 2 }
    Proxy { id: p1; target: inner }
    Rectangle { id: off; width: 30; height: 20; x: width / 2; y: height / 2 }
    Proxy { id: p2; target: off }
    Rectangle { id: seen; width: 30; height: 20; visible: width > 45 }
    Proxy { id: p3; target: seen }

    // Declared on either side of its proxy.
    Rectangle { id: before; width: 30; height: 20; visible: root.on }
    Proxy { id: p4; target: before; width: root.on ? 50 : 45 }
    Proxy { id: p5; target: after; width: root.on ? 50 : 45 }
    Rectangle { id: after; width: 30; height: 20; visible: root.on }

    function place(item) {
        return (item.visible ? "" : "hidden ") + item.x + "," + item.y + " " + item.width + "x" + item.height
    }
    function say(what) {
        said.push(what + ": " + [inner, off, seen, before, after].map(place).join(" | "))
    }
    property var said: []
    property int step: 0
    readonly property var steps: [
        () => { for (const proxy of [p1, p2, p3]) proxy.width = 60; say("60 wide") },
        () => say("later"),
        () => { for (const proxy of [p1, p2, p3]) proxy.height = 30; say("30 high") },
        () => { for (const proxy of [p1, p2, p3]) proxy.x = 7; say("moved") },
        () => { p3.width = 40; say("40 wide") },
        () => { p3.width = 60; say("60 wide again") },
        () => { root.on = false; say("off") },
        () => say("later"),
        () => { root.on = true; say("on") },
        () => { p4.visible = false; p5.visible = false; root.on = false; say("off, the proxies hidden") },
        () => { root.on = true; say("on, the proxies hidden") }
    ]
    // Whether there is more to do.
    function next() {
        steps[step++]()
        return step < steps.length
    }
}
