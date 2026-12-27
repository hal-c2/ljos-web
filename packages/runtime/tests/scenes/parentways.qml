import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

// Items a Column leaves out for being hidden, taken from it in each way an
// item changes hands: by its own `parent`, a ParentChange, a LayoutItemProxy
// and a StackView. They are shown once they are there.
Item {
    id: root
    width: 200
    height: 200
    readonly property var items: ({ parent: set, ParentChange: changed, LayoutItemProxy: proxied, StackView: pushed })

    component Left: Rectangle { visible: false; width: 20; height: 20; color: "blue" }

    Column {
        Left { id: set }
        Left { id: changed }
        Left { id: proxied }
        Left { id: pushed }
    }
    Item { id: there; objectName: "there"; y: 40; width: 20; height: 20 }
    LayoutItemProxy { id: proxy; objectName: "proxy"; y: 80; width: 20; height: 20 }
    StackView { id: stack; objectName: "stack"; y: 120; width: 20; height: 20 }
    states: State {
        name: "out"
        ParentChange { target: changed; parent: there }
    }

    function next() {
        set.parent = there
        state = "out"
        proxy.target = proxied
        stack.push(pushed)
        set.visible = true
        changed.visible = true
    }
}
