import QtQuick

// Delegates of a model that is a number (ljos-web#417). Qt makes every one
// anew when the number changes, more or fewer: a Repeater's go last first and
// an Instantiator's first first, each told of just before it is destroyed and
// still at its index, and a view's current item is its first. The same number
// again changes nothing.

Item {
    id: root
    width: 200
    height: 200

    property int n: 3
    property var log: []

    Repeater {
        id: rep
        model: root.n
        delegate: Item {
            required property int index
            property string tag: "r" + index
            Component.onDestruction: root.log.push("rd " + tag + " i" + index)
        }
        onItemAdded: (index, item) => root.log.push("radd " + index)
        onItemRemoved: (index, item) => root.log.push("rrem " + index + " " + item.tag)
    }

    Instantiator {
        id: ins
        model: root.n
        delegate: QtObject {
            required property int index
            property string tag: "o" + index
            Component.onDestruction: root.log.push("od " + tag)
        }
        onObjectAdded: (index, object) => root.log.push("oadd " + index)
        onObjectRemoved: (index, object) => root.log.push("orem " + index + " " + object.tag)
    }

    ListView {
        id: list
        y: 100
        width: 100
        height: 100
        model: root.n
        currentIndex: 2
        delegate: Item {
            required property int index
            width: 10
            height: 10
        }
    }

    GridView {
        id: grid
        x: 100
        y: 100
        width: 100
        height: 100
        model: root.n
        currentIndex: 2
        delegate: Item {
            required property int index
            width: 10
            height: 10
        }
    }

    PathView {
        id: path
        x: 100
        width: 100
        height: 100
        model: root.n
        currentIndex: 2
        path: Path {
            startX: 0
            startY: 0
            PathLine { x: 100; y: 0 }
        }
        delegate: Item {
            required property int index
            width: 10
            height: 10
        }
    }

    // What `n = to` did: what was said, whether the first of each is the one
    // that was, and which item each view has current.
    function change(to) {
        const first = [rep.itemAt(0), ins.objectAt(0), list.itemAtIndex(0)]
        log = []
        n = to
        return {
            log: log,
            counts: [rep.count, ins.count, list.count],
            same: [rep.itemAt(0) === first[0], ins.objectAt(0) === first[1], list.itemAtIndex(0) === first[2]],
            current: [list.currentIndex, grid.currentIndex, path.currentIndex],
        }
    }
}
