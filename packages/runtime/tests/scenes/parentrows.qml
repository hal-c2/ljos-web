import QtQuick

// A Repeater's items whose delegate says their parent.
Item {
    id: root
    width: 400
    height: 400
    property bool out: true
    property int count: 3

    component Red: Rectangle { implicitWidth: 50; implicitHeight: 40; color: "red" }

    Item { id: outside; objectName: "outside" }

    Column {
        id: away
        Red {}
        Repeater { id: awayRows; model: root.count; Rectangle { implicitWidth: 20; implicitHeight: 20; parent: outside } }
        Red { id: afterAway }
    }
    Column {
        id: same
        Red {}
        Repeater { id: sameRows; model: root.count; Rectangle { implicitWidth: 20; implicitHeight: 20; parent: same } }
        Red { id: afterSame }
    }
    Column {
        id: some
        Red {}
        Repeater {
            id: someRows
            model: root.count
            Rectangle { required property int index; implicitWidth: 20; implicitHeight: 20; parent: index === 1 && root.out ? outside : some }
        }
        Red { id: afterSome }
    }
    Column {
        id: script
        Red {}
        Repeater { id: scriptRows; model: root.count; Rectangle { implicitWidth: 20; implicitHeight: 20 } }
        Red { id: afterScript }
    }

    function next(step) {
        if (step === 1) { out = false; scriptRows.itemAt(1).parent = outside }
        if (step === 2) { out = true; scriptRows.itemAt(1).parent = script }
        if (step === 3) count = 4
        if (step === 4) count = 1
    }

    function all() {
        return [[away, awayRows, afterAway], [same, sameRows, afterSame], [some, someRows, afterSome], [script, scriptRows, afterScript]].map(([box, rows, after], index) => {
            const list = []
            for (let at = 0; at < rows.count; at++) list.push(rows.itemAt(at).y + (rows.itemAt(at).parent === box ? "" : " away"))
            return ["away", "same", "some", "script"][index] + ": " + list.join(", ") + "; after " + after.y + ", box " + box.implicitHeight + ", outside " + outside.children.length
        })
    }
}
