import QtQuick
import QtQml.Models

// A DelegateChooser's row made again while what runs then takes the row
// away: the remade delegate's Component.onCompleted removes its own row,
// or a Repeater's or Instantiator's handler of the old item clears the
// model.
Item {
    id: root
    width: 400; height: 300
    property bool dropOnMake: false
    property bool clearOnRemoved: false
    property string log: ""

    // What the holder of a Repeater's items has, by tag: the items it shows.
    function held() {
        const s = []
        for (let i = 0; i < holder.children.length; ++i) {
            const child = holder.children[i]
            if (child !== rep) s.push(child.tag)
        }
        return s.join(",")
    }
    function repeated() {
        const s = []
        for (let i = 0; i < rep.count; ++i) s.push(rep.itemAt(i) ? rep.itemAt(i).tag : "none")
        return s.join(",")
    }
    function setKind(row, kind) { kinds.setProperty(row, "kind", kind) }
    function setObjectKind(row, kind) { objects.setProperty(row, "kind", kind) }

    ListModel {
        id: kinds
        ListElement { kind: "b" }
        ListElement { kind: "b" }
    }
    Item {
        id: holder
        Repeater {
            id: rep
            model: kinds
            delegate: DelegateChooser {
                role: "kind"
                DelegateChoice {
                    roleValue: "a"
                    Item {
                        property string tag: "A" + index
                        Component.onCompleted: if (root.dropOnMake) kinds.remove(index)
                    }
                }
                DelegateChoice { Item { property string tag: "B" + index } }
            }
            onItemAdded: (index, item) => root.log += "added " + index + " "
            onItemRemoved: (index, item) => {
                root.log += "removed " + index + " "
                if (root.clearOnRemoved) kinds.clear()
            }
        }
    }

    ListModel {
        id: objects
        ListElement { kind: "b" }
    }
    Instantiator {
        id: inst
        model: objects
        delegate: DelegateChooser {
            role: "kind"
            DelegateChoice { roleValue: "a"; QtObject { property string tag: "A" + index } }
            DelegateChoice { QtObject { property string tag: "B" + index } }
        }
        onObjectAdded: (index, object) => root.log += "objectAdded " + index + " "
        onObjectRemoved: (index, object) => {
            root.log += "objectRemoved " + index + " "
            if (root.clearOnRemoved) objects.clear()
        }
    }
}
