import QtQuick

// What is made while something else is being made, and is not that thing's:
// it is not told of the end of what it was made in.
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

    component Told: QtObject {
        property string tag
        property int v: root.n
        Component.onDestruction: root.say(tag, v)
    }
    Component { id: given; Told { tag: "given" } }

    // Asked for first by a handler.
    Component {
        id: single
        Item {
            Loader {
                sourceComponent: Item {
                    property int v: root.n
                    Component.onCompleted: LastSingle.scene = root
                    Component.onDestruction: root.say("inner", v)
                }
            }
        }
    }
    // Given to what lives on.
    Component {
        id: elsewhere
        Item {
            Loader {
                sourceComponent: Item {
                    property int v: root.n
                    Component.onCompleted: root.made = given.createObject(root)
                    Component.onDestruction: root.say("inner", v)
                }
            }
        }
    }
    // Held by an object, and first read by one made in what it holds before.
    Component {
        id: early
        Item {
            id: host
            property alias part: part
            property Item first: Item {
                Loader {
                    id: part
                    sourceComponent: Item {
                        property int v: root.n
                        Component.onCompleted: root.say("read", host.second.v)
                        Component.onDestruction: root.say("inner", v)
                    }
                }
            }
            property Told second: Told { tag: "second" }
        }
    }

    Loader { id: loader }

    // Made by a binding's change, where what is told waits for the page to
    // settle, or by a call, where it is told as it is made.
    property Item host: null
    function begin(what, called) {
        const component = { single, elsewhere, early }[what];
        if (called) host = component.createObject(root);
        else loader.sourceComponent = component;
    }
    function drop() {
        n++;
        (host ?? loader.item).part.sourceComponent = null;
    }
    function end() {
        n++;
        loader.sourceComponent = null;
        host?.destroy();
    }
    function singled() { return LastSingle.v + " " + LastSingle.held.v }
}
