import QtQuick
import QtQuick.Window
import QtQml.Models

// What a delegate whose row goes says of its `index`, in every view that
// makes one per row, of a model that says which rows go. Written for Qt's
// `qml` too: tests/removedindex.spec.js has what Qt 6.11 logs.
Window {
    id: win
    width: 300; height: 300
    visible: true
    property var log: []
    property var view: null
    property string how: ""
    function took() { const said = log; log = []; return said }
    function say(what) { log.push(what) }

    ListModel { id: rows }
    function fill(names) { rows.clear(); for (const n of names) rows.append({ n: n }) }

    component Cell: Item {
        id: cell
        required property int index
        required property string n
        property string bound: "i" + index
        width: 50; height: 20
        onIndexChanged: win.say(n + " index " + index)
        onBoundChanged: win.say(n + " bound " + bound)
        ListView.onRemove: win.say(n + " removed " + index + " " + bound + " " + ListView.isCurrentItem)
        GridView.onRemove: win.say(n + " removed " + index + " " + bound + " " + GridView.isCurrentItem)
        Component.onDestruction: win.say(n + " destroyed " + index)
    }
    Component { id: cells; Cell {} }
    Component { id: list; ListView { width: 100; height: 200; model: rows; delegate: cells } }
    Component { id: grid; GridView { width: 100; height: 200; cellWidth: 100; cellHeight: 20; model: rows; delegate: cells } }
    Component { id: path; PathView { width: 100; height: 200; model: rows; delegate: cells; path: Path { PathLine { x: 0; y: 200 } } } }
    Component {
        id: repeater
        Item { Repeater { model: rows; delegate: cells; onItemRemoved: (at, item) => win.say(item.n + " item " + at + " " + item.index + " " + item.bound) } }
    }
    Component {
        id: instantiator
        Item { Instantiator { model: rows; delegate: cells; onObjectRemoved: (at, item) => win.say(item.n + " object " + at + " " + item.index + " " + item.bound) } }
    }
    // The rows through a proxy, which says itself which go.
    Component {
        id: filtered
        ListView {
            width: 100; height: 200; delegate: cells
            model: SortFilterProxyModel { model: rows }
        }
    }
    // Objects of the program's own, which are told of by their `index`.
    Component {
        id: objects
        ListView {
            width: 100; height: 200
            model: ObjectModel { id: own }
            property ObjectModel its: own
        }
    }
    Component {
        id: member
        Item {
            property string n
            property int at: ObjectModel.index
            width: 50; height: 20
            onAtChanged: win.say(n + " at " + at)
            ListView.onRemove: win.say(n + " removed " + ObjectModel.index + " " + at)
        }
    }
    function members() {
        if (view) view.destroy()
        view = objects.createObject(win.contentItem)
        view.its.clear()
        for (const n of "abcd") view.its.append(member.createObject(win.contentItem, { n: n }))
    }
    // A role of the row and its index as names of the context.
    Component {
        id: named
        ListView {
            width: 100; height: 200; model: rows
            delegate: Item {
                property int at: index
                property int also: model.index
                height: 20
                onAtChanged: win.say("at " + at + " " + also)
                ListView.onRemove: win.say("removed " + index + " " + model.index + " " + at + " " + also)
            }
        }
    }
    // The index of a row that goes is asked of nothing when Qt makes the
    // rows anew.
    Component {
        id: numbered
        Item {
            Repeater {
                model: rows.count
                Item {
                    required property int index
                    onIndexChanged: win.say("index " + index)
                    Component.onDestruction: win.say("destroyed " + index)
                }
            }
        }
    }
    function make(kind) {
        if (view) view.destroy()
        fill("abcd")
        view = ({ list, grid, path, repeater, instantiator, filtered, named, numbered })[kind].createObject(win.contentItem)
    }
    function remove(at, count) { rows.remove(at, count) }
    function clear() { rows.clear() }

    // What a handler does to the model as it hears of its index.
    property bool again: false
    Component {
        id: nested
        ListView {
            width: 100; height: 200; model: rows; currentIndex: 2
            delegate: Item {
                required property int index
                required property string n
                width: 50; height: 20
                onIndexChanged: if (index < 0 && win.again) {
                    win.again = false
                    rows.append({ n: "e" })
                    rows.remove(0)
                }
            }
        }
    }
    function nest() {
        if (view) view.destroy()
        fill("abcd")
        view = nested.createObject(win.contentItem)
    }
    function rowsOf() {
        view.forceLayout()
        const out = []
        for (let i = 0; i < view.count; i++) out.push(view.itemAtIndex(i).n + view.itemAtIndex(i).index + "@" + view.itemAtIndex(i).y)
        return out.join(" ") + " current " + view.currentIndex + " " + view.currentItem?.n
    }

    // Two views of one model: neither is laid out for rows the model has no
    // more, whatever the other's delegates do as they go.
    property int heard: 0
    property int undefineds: 0
    Component {
        id: twice
        Item {
            property alias first: one
            property alias second: other
            ListView {
                id: one
                width: 100; height: 200 - win.heard; model: rows
                delegate: Item { required property int index; width: 50; height: 20; onIndexChanged: win.heard++; ListView.onRemove: win.heard++ }
            }
            ListView {
                id: other
                x: 100; width: 100; height: 40 + win.heard * 20; model: rows; cacheBuffer: 0
                delegate: Item {
                    required property int index
                    required property var n
                    width: 50; height: 20
                    Component.onCompleted: if (n === undefined) win.undefineds++
                }
            }
        }
    }
    function pair() {
        if (view) view.destroy()
        fill("abcdef")
        view = twice.createObject(win.contentItem)
    }
}
