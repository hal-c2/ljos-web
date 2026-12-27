import QtQuick
import QtQuick.Layouts

// How big a proxy is implicitly, once a script or a binding of its own says
// something else than its target does: as big as whichever spoke last.
Item {
    id: root
    width: 200
    height: 100
    property real given: 7

    Rectangle { id: box; implicitWidth: 30; implicitHeight: 20 }
    Rectangle { id: other; implicitWidth: 60; implicitHeight: 50 }
    LayoutItemProxy { id: bound; implicitWidth: root.given; target: box }
    LayoutItemProxy { id: late; implicitWidth: 7 }
    LayoutItemProxy { id: lateBound; implicitWidth: root.given }
    LayoutItemProxy { id: plain; target: box }

    function size(proxy) {
        return proxy.implicitWidth + "x" + proxy.implicitHeight
    }
    function say(what) {
        said.push(what + ": " + [bound, late, lateBound, plain].map(size).join(" "))
    }
    property var said: []
    property int step: 0
    readonly property var steps: [
        () => say("made"),
        () => { late.target = box; lateBound.target = box; say("given it later") },
        () => { root.given = 9; say("given 9") },
        () => { box.implicitWidth = 31; say("box 31 wide") },
        () => { root.given = 11; say("given 11") },
        () => { box.implicitHeight = 21; say("box 21 high") },
        () => { plain.implicitWidth = 99; plain.implicitHeight = 98; say("plain 99x98") },
        () => { box.implicitHeight = 22; say("box 22 high") },
        () => { box.implicitWidth = 32; say("box 32 wide") },
        () => { plain.implicitWidth = 97; plain.target = other; say("plain 97 wide, given another") },
        () => { plain.target = null; say("plain given nothing") },
        () => { plain.implicitWidth = 95; say("plain 95 wide") }
    ]
    // Whether there is more to do.
    function next() {
        steps[step++]()
        return step < steps.length
    }
}
