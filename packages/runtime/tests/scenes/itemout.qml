import QtQuick
import QtQuick.Layouts

// What `visible` says of an item taken out of the tree, of what is in it and
// of one that was never in it, and what is told of it.
Item {
    id: root
    objectName: "root"
    width: 200
    height: 200
    property bool within: true
    property var told: []

    Rectangle {
        id: box
        width: 20
        height: 20
        onVisibleChanged: root.told.push("box " + visible)
        Rectangle { id: inner; width: 10; height: 10; onVisibleChanged: root.told.push("inner " + visible) }
    }
    Rectangle { id: hidden; width: 20; height: 20; visible: false; onVisibleChanged: root.told.push("hidden " + visible) }
    Item { id: bound; parent: root.within ? root : null; onVisibleChanged: root.told.push("bound " + visible) }
    Component { id: maker; Rectangle { width: 5; height: 5 } }
    property var loose: null

    Rectangle { id: shared; objectName: "shared"; implicitWidth: 30; implicitHeight: 20 }
    LayoutItemProxy { id: proxy; objectName: "proxy"; width: 40; height: 40; target: shared }
    Rectangle { id: deep; objectName: "deep"; implicitWidth: 30; implicitHeight: 20 }
    Item { id: around; LayoutItemProxy { id: within2; objectName: "within"; width: 40; height: 40; target: deep } }

    function say(what) {
        said.push(what + ": box " + box.visible + ", inner " + inner.visible + ", hidden " + hidden.visible
            + ", bound " + bound.visible + "; told " + told.join(", "))
        told = []
    }
    function sayProxy(what, item, proxy) {
        said.push(what + ": proxy " + proxy.visible + ", has " + (proxy.effectiveTarget() ? "it" : "nothing")
            + "; item " + item.visible + " in " + (item.parent ? item.parent.objectName : "null"))
    }
    property var said: []
    property int step: 0
    readonly property var steps: [
        () => say("made"),
        () => { box.parent = null; say("box out") },
        () => { box.visible = false; say("box out, not visible") },
        () => { box.visible = true; say("box out, visible") },
        () => { box.parent = root; say("box back") },
        () => { hidden.parent = null; say("hidden out") },
        () => { hidden.visible = true; say("hidden out, visible") },
        () => { hidden.parent = root; say("hidden back") },
        () => { root.within = false; say("bound out") },
        () => { root.within = true; say("bound back") },
        () => {
            loose = maker.createObject(null)
            said.push("made in nothing: " + loose.visible)
            loose.parent = root
            said.push("put in the root: " + loose.visible)
            loose.parent = null
            said.push("taken out: " + loose.visible)
        },
        () => { sayProxy("proxy", shared, proxy); proxy.parent = null; sayProxy("proxy out", shared, proxy) },
        () => { proxy.parent = root; sayProxy("proxy back", shared, proxy) },
        () => { around.parent = null; sayProxy("around out", deep, within2) },
        () => { around.parent = root; sayProxy("around back", deep, within2) }
    ]
    // Whether there is more to do.
    function next() {
        steps[step++]()
        return step < steps.length
    }
}
