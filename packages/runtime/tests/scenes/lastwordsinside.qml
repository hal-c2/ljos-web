import QtQuick
import QtQuick.Controls.Basic
import QtQml.Models

// What is told of its end inside an object that ends, and in what order: no
// property here is read before its `onDestruction` reads it.
Item {
    id: root
    width: 200
    height: 200

    property int n: 1
    property var log: []
    property var made: null

    function say(who, v) { log.push(who + " " + v) }
    function took() {
        const said = log;
        log = [];
        return said;
    }

    component Told: Item {
        id: told
        property string tag
        property int v: root.n
        Component.onDestruction: root.say(tag, v)
    }

    // One component's own objects, and what they hold.
    Component {
        id: nested
        Item {
            id: outer
            property int v: root.n
            property QtObject first: QtObject { id: first; property int v: root.n; Component.onDestruction: root.say("first", v) }
            property QtObject second: QtObject {
                id: second
                property int v: root.n
                property QtObject third: QtObject { id: third; property int v: root.n; Component.onDestruction: root.say("third", v) }
                Component.onDestruction: root.say("second", v)
            }
            Component.onDestruction: root.say("outer", v)
            Item {
                id: a
                property int v: root.n
                Component.onDestruction: root.say("a", v)
                Item { id: a1; property int v: root.n; Component.onDestruction: root.say("a1", v) }
                Item { id: a2; property int v: root.n; Component.onDestruction: root.say("a2", v) }
            }
            Item { id: b; property int v: root.n; Component.onDestruction: root.say("b", v) }
        }
    }
    // What a file in it has, and what that file is given here.
    Component {
        id: filed
        Item {
            id: holder
            property int v: root.n
            Component.onDestruction: root.say("holder", v)
            LastPart {
                scene: root
                Component.onDestruction: root.say("use", v)
                foot: Item { id: foot; property int v: root.n; Component.onDestruction: root.say("foot", v) }
                Item { id: given; property int v: root.n; Component.onDestruction: root.say("given", v) }
            }
            Item { id: z; property int v: root.n; Component.onDestruction: root.say("z", v) }
        }
    }
    // What is made in it on demand.
    Component {
        id: loading
        Item {
            id: host
            property int v: root.n
            Component.onDestruction: root.say("host", v)
            Told { tag: "inline" }
            Repeater {
                model: 2
                delegate: Item {
                    id: row
                    required property int index
                    property int v: root.n
                    Component.onDestruction: root.say("row" + index, v)
                    Item { id: inrow; property int v: root.n; Component.onDestruction: root.say("in row" + row.index, v) }
                }
            }
        }
    }
    Component {
        id: loaded
        Item {
            Loader {
                sourceComponent: Item {
                    id: item
                    property int v: root.n
                    Component.onDestruction: root.say("item", v)
                    Loader { sourceComponent: nested }
                }
            }
        }
    }
    Component {
        id: listed
        Item {
            width: 100
            height: 100
            ListView { anchors.fill: parent; model: 1; delegate: Told { tag: "listed"; width: 10; height: 10 } }
        }
    }
    Component {
        id: instantiated
        Item {
            Instantiator { model: 1; delegate: Told { tag: "instance" } }
        }
    }
    Component {
        id: maker
        Item {
            id: dad
            property int v: root.n
            Component.onDestruction: root.say("dad", v)
            Component.onCompleted: kid.createObject(dad)
        }
    }
    Component { id: kid; Told { tag: "kid" } }
    // What is shown elsewhere is still of the component it is written in.
    Component {
        id: moved
        Item {
            Item {
                parent: root
                Loader { sourceComponent: Told { tag: "moved" } }
            }
        }
    }
    Component {
        id: boxed
        DialogButtonBox {
            standardButtons: DialogButtonBox.Ok
            delegate: Button {
                id: button
                property int v: root.n
                Component.onDestruction: root.say("button", v)
            }
        }
    }

    // What a handler unloads is told at once, and there for the handlers
    // after it.
    Component {
        id: unloads
        Item {
            id: host
            property int v: root.n
            property var kept: null
            Component.onCompleted: {
                part.setSource("LastPart.qml", { scene: root });
                kept = part.item;
            }
            Component.onDestruction: root.say("host reads " + kept.w, v)
            Item {
                property int v: root.n
                Component.onDestruction: {
                    if (root.another) part.setSource("LastPart.qml", { scene: root, tag: "new" });
                    else part.setSource("");
                    root.say("unloaded", v);
                }
            }
            Loader { id: part }
            Item { property int v: root.n; Component.onDestruction: root.say("late reads " + host.kept.w, v) }
        }
    }
    property bool another: false

    Loader { id: loader }

    function begin(what) { loader.sourceComponent = { nested, filed, loading, loaded, listed, instantiated, maker, moved, boxed, unloads }[what] }
    function end() {
        n++;
        loader.sourceComponent = null;
    }
    function create(what) { made = (what === "unloads" ? unloads : nested).createObject(root) }
    function destroyMade() {
        n++;
        made.destroy();
        made = null;
    }
    Item { id: inroot; property int v: root.n; Component.onDestruction: root.say("in root", v) }
    property int v: n
    Component.onDestruction: say("root", v)
}
