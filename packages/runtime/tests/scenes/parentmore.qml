import QtQuick
import QtQuick.Layouts

// Items written in one item whose parent is another, wherever a type counts
// or places what is written in it.
Item {
    id: root
    width: 400
    height: 400

    component Red: Rectangle { implicitWidth: 50; implicitHeight: 40; color: "red" }
    component Away: Rectangle { implicitWidth: 20; implicitHeight: 20; color: "blue"; parent: outside }

    Item { id: outside; objectName: "outside" }

    Column { id: made; Red {} Away { id: awayMade; x: 3 } Red { id: afterMade } }
    Column {
        id: repeated
        Red {}
        Repeater {
            id: rows
            model: 2
            Rectangle { required property int index; objectName: "row" + index; implicitWidth: 20; implicitHeight: 20; parent: outside }
        }
        Red { id: afterRows }
    }
    Column {
        id: some
        Red {}
        Repeater {
            id: odd
            model: 3
            Rectangle { required property int index; implicitWidth: 20; implicitHeight: 20; parent: index === 1 ? outside : some }
        }
        Red { id: afterSome }
    }
    StackLayout { id: stack; currentIndex: 1; Red {} Away { id: awayStack } Red { id: second } }
    ColumnLayout { id: filling; width: 200; height: 200; Away { id: awayFill; Layout.fillWidth: true; Layout.fillHeight: true } Red { id: fills; Layout.fillHeight: true } }
    Item { id: rect; Red {} Away { id: awayRect; x: 100; y: 100 } }
    Flickable { id: flick; width: 50; height: 50; contentHeight: contentItem.childrenRect.height; Red {} Away { id: awayFlick; y: 300 } }

    function place(item) { return "[" + [item.x, item.y, item.width, item.height].join(" ") + "]" + (item.visible ? "" : " hidden") }

    function all() {
        const list = []
        list.push("made " + place(awayMade) + " after " + place(afterMade) + " box " + [made.implicitWidth, made.implicitHeight, made.children.length])
        list.push("rows " + place(rows.itemAt(0)) + " " + place(rows.itemAt(1)) + " in " + rows.itemAt(1).parent.objectName + " after " + place(afterRows) + " box " + [repeated.implicitWidth, repeated.implicitHeight])
        list.push("some " + [0, 1, 2].map((index) => place(odd.itemAt(index))).join(" ") + " after " + place(afterSome) + " box " + some.implicitHeight)
        list.push("stack " + stack.count + " " + place(awayStack) + " second " + place(second))
        list.push("filling " + place(awayFill) + " " + place(fills) + " box " + [filling.implicitWidth, filling.implicitHeight])
        list.push("rect " + [rect.childrenRect.width, rect.childrenRect.height])
        list.push("flick " + flick.contentHeight + " " + place(awayFlick))
        return list
    }
}
