import QtQuick
import QtQuick.Layouts

// An item whose own `visible` follows its size, handed from one proxy to
// another of another size.
Item {
    id: root
    width: 400
    height: 300

    Rectangle { id: seen; width: 30; height: 20; visible: width > 45 }
    LayoutItemProxy { id: q; target: seen; width: 40; height: 40 }
    LayoutItemProxy { id: p; target: seen; width: 60; height: 40 }

    function say(what) {
        said.push(what + ": " + (seen.visible ? "" : "hidden ") + seen.width + " wide in " + (p.effectiveTarget() ? "p" : q.effectiveTarget() ? "q" : "none"))
    }
    property var said: []
    property int step: 0
    readonly property var steps: [
        () => say("made"),
        () => { p.visible = false; say("p hidden") },
        () => say("later"),
        () => { p.visible = true; q.visible = false; say("p shown, q hidden") },
        () => { q.visible = true; q.width = 70; say("q shown, 70 wide") },
        () => { p.visible = false; say("p hidden") },
        () => { q.width = 41; say("q 41 wide") },
        () => { p.visible = true; say("p shown") },
        () => { q.visible = false; say("q hidden") }
    ]
    // Whether there is more to do.
    function next() {
        steps[step++]()
        return step < steps.length
    }
}
