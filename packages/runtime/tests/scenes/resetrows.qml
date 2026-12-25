import QtQuick
import QtQuick.Window
import QtQml.Models

// What the rows of a view say as its model comes, goes, is reset and grows.
// Written for Qt's `qml` too: tests/resetrows.spec.js has what Qt 6.11 says.
Window {
    id: win
    width: 300; height: 300; visible: true
    property var log: []
    function took() { const said = log; log = []; return said }
    ListModel { id: one }
    ListModel { id: two }
    ListModel { id: none }
    SortFilterProxyModel { id: proxy; model: one }
    Component {
        id: cell
        Item {
            required property int index
            width: 50; height: 20
            ListView.onAdd: win.log.push("add " + index)
            ListView.onRemove: win.log.push("remove " + index)
            Component.onDestruction: win.log.push("gone " + index)
        }
    }
    Component {
        id: other
        Item {
            required property int index
            height: 20
            ListView.onAdd: win.log.push("add " + index)
            Component.onDestruction: win.log.push("gone " + index)
        }
    }
    ListView { id: view; width: 100; height: 200; model: one; delegate: cell }
    Repeater {
        model: proxy
        delegate: Item { required property int index }
        onItemRemoved: (at, item) => win.log.push("item " + at + " " + item.index)
    }
    readonly property var steps: ({
        "another model": () => view.model = two,
        "a row more": () => two.append({ n: "x" }),
        "an empty model": () => view.model = none,
        "its first row": () => none.append({ n: "x" }),
        "a clear": () => none.clear(),
        "a row after it": () => none.append({ n: "x" }),
        "back to nothing": () => none.clear(),
        "a model after an empty one": () => view.model = one,
        "a number": () => view.model = 3,
        "a bigger one": () => view.model = 5,
        "an array": () => view.model = ["a", "b"],
        "a proxy": () => view.model = proxy,
        "the proxy of another": () => proxy.model = two,
        "the proxy of an empty one": () => proxy.model = none,
        "its first row there": () => none.append({ n: "x" }),
        "the proxy back": () => proxy.model = one,
        "another delegate": () => view.delegate = other,
        "a model and a row": () => { view.model = two; view.forceLayout(); two.append({ n: "r" }) },
    })
    function step(name) { steps[name]() }
    Component.onCompleted: { for (const n of "abc") one.append({ n }); for (const n of "de") two.append({ n }) }
}
