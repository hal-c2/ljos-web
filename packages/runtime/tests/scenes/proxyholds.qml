import QtQuick
import QtQuick.Layouts

// Which proxy has an item several of them stand for: as they are made, and
// as they are shown, hidden, given something else and destroyed, the item
// moved elsewhere by a program in between.
Item {
    id: root
    objectName: "root"
    width: 400
    height: 300

    component Box: Rectangle { implicitWidth: 30; implicitHeight: 20 }
    component Proxy: LayoutItemProxy { width: 40; height: 40 }
    Component { id: maker; Proxy { objectName: "made" } }

    Box { id: b1; objectName: "b1" }
    Proxy { id: p1; objectName: "p1"; target: b1 }
    Proxy { id: q1; objectName: "q1"; target: b1; visible: false; width: 50 }

    Box { id: b2; objectName: "b2" }
    Proxy { id: p2; objectName: "p2"; target: b2 }
    Proxy { id: q2; objectName: "q2"; target: b2; width: 50 }

    Box { id: b3; objectName: "b3" }
    Box { id: o3; objectName: "o3" }
    Proxy { id: p3; objectName: "p3"; target: b3 }
    Proxy { id: q3; objectName: "q3"; width: 50 }

    Item { Proxy { id: n1; objectName: "n1"; target: nested } }
    Item { Item { Proxy { id: n2; objectName: "n2"; target: nested; width: 50 } } }
    Rectangle { id: nested; objectName: "nested"; implicitWidth: 30; implicitHeight: 20 }
    Proxy { id: n3; objectName: "n3"; target: nested; visible: false; width: 60 }

    Box { id: b4; objectName: "b4" }
    Proxy { id: q4; objectName: "q4"; target: b4; visible: false; width: 50 }
    Box { id: b5; objectName: "b5" }
    property var made: null

    // One a Loader makes, before and after the one beside it.
    Box { id: b6; objectName: "b6" }
    Loader { id: l6; sourceComponent: Component { Proxy { objectName: "p6"; target: b6 } } }
    Proxy { id: q6; objectName: "q6"; target: b6; width: 50 }
    Box { id: b7; objectName: "b7" }
    Proxy { id: q7; objectName: "q7"; target: b7; width: 50 }
    Loader { id: l7; sourceComponent: Component { Proxy { objectName: "p7"; target: b7 } } }

    function name(object) {
        return object ? object.objectName : String(object)
    }
    function say(what, box, proxies) {
        const has = proxies.map(proxy => proxy.objectName + " " + name(proxy.effectiveTarget())).join(", ")
        said.push(what + ": " + has + "; in " + name(box.parent) + (box.visible ? ", " : ", hidden, ")
            + box.x + "," + box.y + " " + box.width + "x" + box.height)
    }
    property var said: []
    property int step: 0
    readonly property var steps: [
        () => { say("1 made", b1, [p1, q1]); b1.parent = root; b1.x = 7; b1.width = 5; say("1 moved", b1, [p1, q1]) },
        () => { q1.visible = true; say("1 q shown", b1, [p1, q1]) },
        () => { p1.visible = false; say("1 p hidden", b1, [p1, q1]) },
        () => { b1.parent = root; p1.visible = true; say("1 moved, p shown", b1, [p1, q1]) },
        () => { p1.visible = false; q1.visible = false; say("1 both hidden", b1, [p1, q1]) },

        () => { say("2 made", b2, [p2, q2]); q2.target = null; say("2 q cleared", b2, [p2, q2]) },
        () => { p2.visible = false; say("2 p hidden", b2, [p2, q2]) },
        () => { p2.visible = true; q2.target = b2; say("2 p shown, q back", b2, [p2, q2]) },
        () => { p2.target = null; say("2 p cleared", b2, [p2, q2]) },
        () => { q2.target = null; say("2 both cleared", b2, [p2, q2]) },
        () => { q2.visible = false; say("2 q hidden", b2, [p2, q2]) },
        () => { p2.target = b2; say("2 p back", b2, [p2, q2]) },

        () => { p3.target = o3; say("3 p given another", b3, [p3, q3]) },
        () => { q3.target = b3; say("3 q given the first", b3, [p3, q3]) },
        () => { p3.target = b3; say("3 p given it again", b3, [p3, q3]) },
        () => { q3.visible = false; say("3 q hidden", b3, [p3, q3]) },
        () => { p3.target = o3; p3.visible = false; say("3 p given another, hidden", b3, [p3, q3]); say("3 the other", o3, [p3, q3]) },
        () => { p3.visible = true; say("3 p shown", b3, [p3, q3]); say("3 the other", o3, [p3, q3]) },

        () => { say("n made", nested, [n1, n2, n3]); n2.visible = false; say("n2 hidden", nested, [n1, n2, n3]) },
        () => { n2.visible = true; n3.visible = true; n1.visible = false; say("n1 hidden, the others shown", nested, [n1, n2, n3]) },

        () => { made = maker.createObject(root, { target: b4 }); say("4 made", b4, [q4, made]); made.destroy() },
        () => { say("4 destroyed", b4, [q4]); q4.visible = true; say("4 q shown", b4, [q4]) },
        () => { made = maker.createObject(root, { target: b4 }); say("4 made, q shown", b4, [q4, made]); q4.target = null; say("4 q cleared", b4, [q4, made]) },
        () => { made = maker.createObject(root, { target: b5 }); b5.parent = root; b5.x = 9; say("5 moved", b5, [made]); made.destroy() },
        () => say("5 destroyed", b5, []),

        () => { say("6 made", b6, [q6]); say("7 made", b7, [q7]) },
        () => { q6.visible = false; q7.visible = false; say("6 q hidden", b6, [q6, l6.item]); say("7 q hidden", b7, [q7, l7.item]) },
        () => { q6.visible = true; q7.visible = true; l6.active = false; l7.active = false; say("6 unloaded", b6, [q6]); say("7 unloaded", b7, [q7]) }
    ]
    // Whether there is more to do.
    function next() {
        steps[step++]()
        return step < steps.length
    }
}
