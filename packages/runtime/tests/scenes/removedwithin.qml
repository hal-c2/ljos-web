import QtQuick
import QtQuick.Window
import QtQml.Models

// Rows that go while something else is taken down, or while others come: as an
// object that a Loader made ends, and as a delegate hears that its row goes.
// Written for Qt's `qml` too: tests/removedwithin.spec.js has what Qt 6.11
// logs.
Window {
    id: win
    width: 300; height: 300
    visible: true
    property var log: []
    property var view: null
    function took() { const said = log; log = []; return said }
    function say(what) { log.push(what) }

    ListModel { id: rows; ListElement { n: "a"; all: true; noa: false; ab: true; xy: false; y: false } }
    function fill(names) { rows.clear(); for (const n of names) rows.append({ n: n, all: true, noa: n !== "a", ab: "ab".includes(n), xy: "xy".includes(n), y: n === "y" }) }

    // What a row says of itself as it goes: `late` is read by nothing before.
    property int base: 100
    component Cell: Item {
        id: cell
        required property int index
        required property string n
        property int late: win.base + index
        property bool selected: ListView.isCurrentItem
        width: 50; height: 20
        onIndexChanged: win.say(n + " index " + index)
        onSelectedChanged: win.say(n + " selected " + selected)
        ListView.onRemove: win.say(n + " removed " + index + " " + late + " " + selected + " " + ListView.isCurrentItem)
        // What a row says as its whole view ends it has read by then, which on
        // the web it must have (ljos-web#520).
        property string its
        Component.onCompleted: its = n
        Component.onDestruction: win.say(n + " destroyed " + index + (win.around ? "" : " " + late))
    }
    Component { id: cells; Cell {} }
    Component { id: list; ListView { width: 100; height: 200; model: rows; delegate: cells } }
    Component {
        id: repeater
        Item { Repeater { model: rows; delegate: cells; onItemRemoved: (at, item) => win.say(item.n + " item " + at + " " + item.index + " " + item.late) } }
    }
    Component {
        id: instantiator
        Item { Instantiator { model: rows; delegate: cells; onObjectRemoved: (at, item) => win.say(item.n + " object " + at + " " + item.index + " " + item.late) } }
    }
    function make(kind) {
        if (view) view.destroy()
        fill("abcd")
        view = ({ list, repeater, instantiator })[kind].createObject(win.contentItem)
    }

    // A removal, from the handler of an object a Loader takes down.
    Loader {
        id: loader
        active: false
        sourceComponent: Item { Component.onDestruction: { win.take(); win.say("within"); win.base = 200 } }
    }
    // Of no rows, it is all of them at once.
    property int from: 0
    property int many: 1
    function take() {
        if (many) rows.remove(from, many)
        else rows.clear()
    }
    function remove(at, count) {
        base = 100
        from = at
        many = count
        take()
    }
    function within(at, count) {
        base = 100
        from = at
        many = count
        loader.active = true
        loader.active = false
    }

    // The same, as another Loader shows an animation that runs from the start.
    property bool turning: false
    Loader {
        active: win.turning && !loader.active
        sourceComponent: Item { NumberAnimation on x { running: true; to: 50; duration: 1000 } }
    }
    function turned(at, count) {
        turning = true
        within(at, count)
        turning = false
    }

    // A view that is taken down itself, by what removes a row as it goes.
    property Component around: null
    Loader {
        id: whole
        active: false
        sourceComponent: Item {
            Loader { sourceComponent: win.around }
            Component.onDestruction: rows.remove(1)
        }
    }
    function surround(kind) {
        fill("abcd")
        around = ({ list, repeater, instantiator })[kind]
        whole.active = true
    }
    function end() { whole.active = false }

    // Objects of the program's own: one is taken out and put back at once.
    property var kept: null
    Component {
        id: member
        Rectangle { property string n; width: 50; height: 20 }
    }
    Component {
        id: objects
        ListView {
            width: 100; height: 200
            model: ObjectModel { id: own }
            property ObjectModel its: own
        }
    }
    Loader {
        id: swapper
        active: false
        sourceComponent: Item {
            Component.onDestruction: {
                const object = win.view.its.get(0)
                win.view.its.remove(0, 1)
                win.view.its.append(object)
            }
        }
    }
    function members() {
        if (view) view.destroy()
        view = objects.createObject(win.contentItem)
        for (const n of "abc") view.its.append(member.createObject(win.contentItem, { n: n }))
    }
    function swap() {
        swapper.active = true
        swapper.active = false
    }
    function shown() {
        view.forceLayout()
        const out = []
        for (let i = 0; i < view.count; i++) {
            const item = view.itemAtIndex(i)
            out.push(item.n + "@" + item.y + (item.parent === view.contentItem ? "" : " elsewhere"))
        }
        return out.join(" ")
    }

    // A proxy whose source or filter is changed by what a row it lets go
    // says: `turn` is what the first of them to be told does.
    property var turn: null
    function act() {
        const work = turn
        turn = null
        if (work) work()
    }
    property alias rows: rows
    property alias proxy: proxy
    SortFilterProxyModel {
        id: proxy
        model: rows
        filters: ValueFilter { id: filter; roleName: "all"; value: true }
    }
    component Told: Item {
        required property int index
        required property string n
        property string way: ""
        width: 50; height: 20
        onIndexChanged: if (index < 0 && way === "index") win.act()
        ListView.onRemove: if (way === "remove") win.act()
        Component.onCompleted: { win.say("+" + n); if (way === "made" && n === "x") win.act() }
        Component.onDestruction: win.say("-" + n)
    }
    Component {
        id: proxied
        Item {
            property alias first: first
            property alias second: second
            ListView { id: first; width: 100; height: 200; model: proxy; delegate: Told { way: win.way } }
            Repeater { id: second; model: proxy; delegate: Told { way: win.way === "made" ? "made" : "" } }
        }
    }
    property string way: ""
    function follow(how, names, role) {
        if (view) view.destroy()
        turn = null
        way = how
        fill(names)
        filter.roleName = role
        view = proxied.createObject(win.contentItem)
        view.first.forceLayout()
    }
    function through() {
        view.first.forceLayout()
        const names = [[], []]
        for (let i = 0; i < view.first.count; i++) names[0].push(view.first.itemAtIndex(i)?.n + view.first.itemAtIndex(i)?.index)
        for (let i = 0; i < view.second.count; i++) names[1].push(view.second.itemAt(i)?.n + view.second.itemAt(i)?.index)
        return proxy.rowCount() + " | " + names[0].join(" ") + " | " + names[1].join(" ")
    }
    // A row the filter lets go takes another from the source.
    function sourced() {
        turn = () => { rows.remove(1); win.say("within " + proxy.rowCount()) }
        filter.roleName = "noa"
    }
    // Every row goes and others come, and the first to go changes which.
    function replaced() {
        turn = () => { filter.roleName = "y"; win.say("within " + proxy.rowCount()) }
        filter.roleName = "xy"
    }
}
