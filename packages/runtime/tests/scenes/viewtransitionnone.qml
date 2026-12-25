import QtQuick

// Views and positioners with no transition, beside names that a transition
// goes by where it is another object's.
Item {
    id: root
    width: 200
    height: 200

    property QtObject rings: QtObject {
        property int move: 3
        function add(count) { return { move: Math.max(count, 1), add: 2 }; }
    }
    readonly property int moved: rings.move + rings.add(2).add
    readonly property bool still: list.add === undefined && column.move === undefined

    ListModel { id: rows; ListElement { name: "a" } ListElement { name: "b" } }
    ListView {
        id: list
        width: 100
        height: 100
        model: rows
        displaced: null
        delegate: Text { required property string name; text: name }
        Component.onCompleted: { rows.move(0, 1, 1); rows.remove(0); }
    }
    Column { id: column; x: 100; Text { text: "c" } Text { text: "d" } }
}
