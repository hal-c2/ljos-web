import QtQuick

// What the transitions of views and of positioners are run for, and what
// `ViewTransition` tells each: a line for each run, `<which> <item> <index>
// to <destination> of <targetIndexes>`. `change(name)` does one change.
Item {
    id: root
    width: 600
    height: 400

    property var log: []
    property alias rows: rows
    property alias list: list
    property alias grid: grid
    property alias column: column

    function told(which, view) {
        const line = [which, view.item.objectName, view.index, "to", view.destination.x, view.destination.y, "of", view.targetIndexes.join(",") || "none"].join(" ");
        log.push(view.targetItems.length === view.targetIndexes.length ? line : line + " with " + view.targetItems.length + " items");
    }

    function fill(count) {
        rows.clear();
        for (let index = 0; index < count; index++) rows.append({ name: "r" + index });
    }

    function add(name, index) {
        if (index === undefined) rows.append({ name: name });
        else rows.insert(index, { name: name });
    }

    readonly property var changes: ({
        insert: () => add("N", 1),
        "insert several": () => { add("A", 1); add("B"); add("C"); },
        "insert before others": () => { add("A", 0); add("B", 0); add("C"); add("D", 2); },
        move: () => rows.move(0, 2, 1),
        "move back": () => rows.move(3, 0, 2),
        remove: () => rows.remove(1),
        "remove several": () => { rows.remove(1); rows.remove(3, 1); },
        "remove a run": () => rows.remove(1, 2),
        "remove twice": () => { rows.remove(5); rows.remove(0); },
        "insert and move": () => { add("N", 0); rows.move(1, 3, 1); },
        "insert and remove": () => { add("N", 0); rows.remove(2); },
        "insert, and remove it": () => { add("N", 0); rows.remove(0); },
        "remove, and put it back": () => { rows.remove(0); add("r0", 0); },
        "far down": () => add("N"),
        "in the middle": () => { for (let index = 0; index < 8; index++) add("n" + index, 1); },
        "remove most": () => rows.remove(0, 6),
        "in another's place": () => { rows.clear(); add("q"); add("r"); },
    })

    function change(name) {
        log.length = 0;
        changes[name]();
    }

    // Rows that go one after another: "4,1 0,1" takes the fifth and then
    // the first.
    function drop(spec) {
        log.length = 0;
        for (const one of spec.split(" ")) {
            const [index, count] = one.split(",");
            rows.remove(Number(index), Number(count));
        }
    }

    ListModel { id: rows }

    component Told: Transition {
        id: told
        property string which
        SequentialAnimation {
            ScriptAction { script: root.told(told.which, told.ViewTransition) }
            NumberAnimation { properties: "x,y"; duration: 100 }
        }
    }

    component Named: Rectangle {
        required property string name
        objectName: name
        width: 100
        height: 20
        color: "steelblue"
    }

    ListView {
        id: list
        width: 100
        height: 200
        model: rows
        delegate: Named {}
        populate: Told { which: "populate" }
        add: Told { which: "add" }
        addDisplaced: Told { which: "addDisplaced" }
        move: Told { which: "move" }
        moveDisplaced: Told { which: "moveDisplaced" }
        remove: Told { which: "remove" }
        displaced: Told { which: "displaced" }
    }

    GridView {
        id: grid
        x: 200
        width: 200
        height: 200
        cellWidth: 100
        cellHeight: 20
        delegate: Named {}
        populate: Told { which: "populate" }
        add: Told { which: "add" }
        move: Told { which: "move" }
        remove: Told { which: "remove" }
        displaced: Told { which: "displaced" }
    }

    Column {
        id: column
        x: 450
        populate: Told { which: "populate" }
        add: Told { which: "add" }
        move: Told { which: "move" }
        Repeater { id: repeated; delegate: Named {} }
    }

    // Only one of the three has the rows at a time.
    function show(which, count, height) {
        list.model = grid.model = repeated.model = null;
        fill(count);
        list.height = grid.height = height;
        log.length = 0;
        (which === "column" ? repeated : which === "grid" ? grid : list).model = rows;
    }
}
