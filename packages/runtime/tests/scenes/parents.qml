import QtQuick
import QtQuick.Layouts

// An item and the container it is written in, or is a child of, for each
// container and each way an item comes to have another parent:
//
//     still   written in the box, its parent another of the box's children
//     own     written in the box with a place of its own, its parent outside
//     bound   its parent bound: outside, then the box, then outside
//     set     written in the box, then given a parent outside, then the box
//     into    written outside, its parent the box
//     empty   left out for having no size, then given a parent outside and one
//
// `all()` says where each is; parents.spec.js has what Qt 6.11 says.
Item {
    id: root
    width: 900
    height: 900
    property bool out: true
    property int step: 0

    component Red: Rectangle { implicitWidth: 50; implicitHeight: 40; color: "red" }
    component Blue: Rectangle { implicitWidth: 20; implicitHeight: 20; color: "blue" }

    Item { id: outside; objectName: "outside" }

    Column {
        id: columnStillBox; objectName: "box"
        Red {}
        Rectangle { id: columnThere; objectName: "there"; implicitWidth: 100; implicitHeight: 100 }
        Blue { id: columnStill; parent: columnThere }
    }
    Column {
        id: columnOwnBox; objectName: "box"
        Red {}
        Blue { id: columnOwn; x: 3; y: 4; parent: outside }
    }
    Column {
        id: columnBoundBox; objectName: "box"
        Red {}
        Blue { id: columnBound; parent: root.out ? outside : columnBoundBox }
    }
    Column {
        id: columnSetBox; objectName: "box"
        Red {}
        Blue { id: columnSet }
        Rectangle { implicitWidth: 7; implicitHeight: 7 }
    }
    Column {
        id: columnIntoBox; objectName: "box"
        Red {}
    }
    Blue { id: columnInto; x: 3; y: 4; parent: columnIntoBox }
    Column {
        id: columnEmptyBox; objectName: "box"
        Red {}
        Rectangle { id: columnEmpty; color: "blue" }
    }

    Row {
        id: rowStillBox; objectName: "box"
        Red {}
        Rectangle { id: rowThere; objectName: "there"; implicitWidth: 100; implicitHeight: 100 }
        Blue { id: rowStill; parent: rowThere }
    }
    Row {
        id: rowOwnBox; objectName: "box"
        Red {}
        Blue { id: rowOwn; x: 3; y: 4; parent: outside }
    }
    Row {
        id: rowBoundBox; objectName: "box"
        Red {}
        Blue { id: rowBound; parent: root.out ? outside : rowBoundBox }
    }
    Row {
        id: rowSetBox; objectName: "box"
        Red {}
        Blue { id: rowSet }
        Rectangle { implicitWidth: 7; implicitHeight: 7 }
    }
    Row {
        id: rowIntoBox; objectName: "box"
        Red {}
    }
    Blue { id: rowInto; x: 3; y: 4; parent: rowIntoBox }
    Row {
        id: rowEmptyBox; objectName: "box"
        Red {}
        Rectangle { id: rowEmpty; color: "blue" }
    }

    Grid {
        id: gridStillBox; columns: 1; objectName: "box"
        Red {}
        Rectangle { id: gridThere; objectName: "there"; implicitWidth: 100; implicitHeight: 100 }
        Blue { id: gridStill; parent: gridThere }
    }
    Grid {
        id: gridOwnBox; columns: 1; objectName: "box"
        Red {}
        Blue { id: gridOwn; x: 3; y: 4; parent: outside }
    }
    Grid {
        id: gridBoundBox; columns: 1; objectName: "box"
        Red {}
        Blue { id: gridBound; parent: root.out ? outside : gridBoundBox }
    }
    Grid {
        id: gridSetBox; columns: 1; objectName: "box"
        Red {}
        Blue { id: gridSet }
        Rectangle { implicitWidth: 7; implicitHeight: 7 }
    }
    Grid {
        id: gridIntoBox; columns: 1; objectName: "box"
        Red {}
    }
    Blue { id: gridInto; x: 3; y: 4; parent: gridIntoBox }
    Grid {
        id: gridEmptyBox; columns: 1; objectName: "box"
        Red {}
        Rectangle { id: gridEmpty; color: "blue" }
    }

    Flow {
        id: flowStillBox; width: 60; objectName: "box"
        Red {}
        Rectangle { id: flowThere; objectName: "there"; implicitWidth: 100; implicitHeight: 100 }
        Blue { id: flowStill; parent: flowThere }
    }
    Flow {
        id: flowOwnBox; width: 60; objectName: "box"
        Red {}
        Blue { id: flowOwn; x: 3; y: 4; parent: outside }
    }
    Flow {
        id: flowBoundBox; width: 60; objectName: "box"
        Red {}
        Blue { id: flowBound; parent: root.out ? outside : flowBoundBox }
    }
    Flow {
        id: flowSetBox; width: 60; objectName: "box"
        Red {}
        Blue { id: flowSet }
        Rectangle { implicitWidth: 7; implicitHeight: 7 }
    }
    Flow {
        id: flowIntoBox; width: 60; objectName: "box"
        Red {}
    }
    Blue { id: flowInto; x: 3; y: 4; parent: flowIntoBox }
    Flow {
        id: flowEmptyBox; width: 60; objectName: "box"
        Red {}
        Rectangle { id: flowEmpty; color: "blue" }
    }

    ColumnLayout {
        id: columnLayoutStillBox; objectName: "box"
        Red {}
        Rectangle { id: columnLayoutThere; objectName: "there"; implicitWidth: 100; implicitHeight: 100 }
        Blue { id: columnLayoutStill; parent: columnLayoutThere }
    }
    ColumnLayout {
        id: columnLayoutOwnBox; objectName: "box"
        Red {}
        Blue { id: columnLayoutOwn; x: 3; y: 4; parent: outside }
    }
    ColumnLayout {
        id: columnLayoutBoundBox; objectName: "box"
        Red {}
        Blue { id: columnLayoutBound; parent: root.out ? outside : columnLayoutBoundBox }
    }
    ColumnLayout {
        id: columnLayoutSetBox; objectName: "box"
        Red {}
        Blue { id: columnLayoutSet }
        Rectangle { implicitWidth: 7; implicitHeight: 7 }
    }
    ColumnLayout {
        id: columnLayoutIntoBox; objectName: "box"
        Red {}
    }
    Blue { id: columnLayoutInto; x: 3; y: 4; parent: columnLayoutIntoBox }
    ColumnLayout {
        id: columnLayoutEmptyBox; objectName: "box"
        Red {}
        Rectangle { id: columnLayoutEmpty; color: "blue" }
    }

    RowLayout {
        id: rowLayoutStillBox; objectName: "box"
        Red {}
        Rectangle { id: rowLayoutThere; objectName: "there"; implicitWidth: 100; implicitHeight: 100 }
        Blue { id: rowLayoutStill; parent: rowLayoutThere }
    }
    RowLayout {
        id: rowLayoutOwnBox; objectName: "box"
        Red {}
        Blue { id: rowLayoutOwn; x: 3; y: 4; parent: outside }
    }
    RowLayout {
        id: rowLayoutBoundBox; objectName: "box"
        Red {}
        Blue { id: rowLayoutBound; parent: root.out ? outside : rowLayoutBoundBox }
    }
    RowLayout {
        id: rowLayoutSetBox; objectName: "box"
        Red {}
        Blue { id: rowLayoutSet }
        Rectangle { implicitWidth: 7; implicitHeight: 7 }
    }
    RowLayout {
        id: rowLayoutIntoBox; objectName: "box"
        Red {}
    }
    Blue { id: rowLayoutInto; x: 3; y: 4; parent: rowLayoutIntoBox }
    RowLayout {
        id: rowLayoutEmptyBox; objectName: "box"
        Red {}
        Rectangle { id: rowLayoutEmpty; color: "blue" }
    }

    GridLayout {
        id: gridLayoutStillBox; columns: 1; objectName: "box"
        Red {}
        Rectangle { id: gridLayoutThere; objectName: "there"; implicitWidth: 100; implicitHeight: 100 }
        Blue { id: gridLayoutStill; parent: gridLayoutThere }
    }
    GridLayout {
        id: gridLayoutOwnBox; columns: 1; objectName: "box"
        Red {}
        Blue { id: gridLayoutOwn; x: 3; y: 4; parent: outside }
    }
    GridLayout {
        id: gridLayoutBoundBox; columns: 1; objectName: "box"
        Red {}
        Blue { id: gridLayoutBound; parent: root.out ? outside : gridLayoutBoundBox }
    }
    GridLayout {
        id: gridLayoutSetBox; columns: 1; objectName: "box"
        Red {}
        Blue { id: gridLayoutSet }
        Rectangle { implicitWidth: 7; implicitHeight: 7 }
    }
    GridLayout {
        id: gridLayoutIntoBox; columns: 1; objectName: "box"
        Red {}
    }
    Blue { id: gridLayoutInto; x: 3; y: 4; parent: gridLayoutIntoBox }
    GridLayout {
        id: gridLayoutEmptyBox; columns: 1; objectName: "box"
        Red {}
        Rectangle { id: gridLayoutEmpty; color: "blue" }
    }

    StackLayout {
        id: stackLayoutStillBox; objectName: "box"
        Red {}
        Rectangle { id: stackLayoutThere; objectName: "there"; implicitWidth: 100; implicitHeight: 100 }
        Blue { id: stackLayoutStill; parent: stackLayoutThere }
    }
    StackLayout {
        id: stackLayoutOwnBox; objectName: "box"
        Red {}
        Blue { id: stackLayoutOwn; x: 3; y: 4; parent: outside }
    }
    StackLayout {
        id: stackLayoutBoundBox; objectName: "box"
        Red {}
        Blue { id: stackLayoutBound; parent: root.out ? outside : stackLayoutBoundBox }
    }
    StackLayout {
        id: stackLayoutSetBox; objectName: "box"
        Red {}
        Blue { id: stackLayoutSet }
        Rectangle { implicitWidth: 7; implicitHeight: 7 }
    }
    StackLayout {
        id: stackLayoutIntoBox; objectName: "box"
        Red {}
    }
    Blue { id: stackLayoutInto; x: 3; y: 4; parent: stackLayoutIntoBox }
    StackLayout {
        id: stackLayoutEmptyBox; objectName: "box"
        Red {}
        Rectangle { id: stackLayoutEmpty; color: "blue" }
    }

    readonly property var cases: ({
        Column: {
            still: [columnStill, columnStillBox],
            own: [columnOwn, columnOwnBox],
            bound: [columnBound, columnBoundBox],
            set: [columnSet, columnSetBox],
            into: [columnInto, columnIntoBox],
            empty: [columnEmpty, columnEmptyBox],
        },
        Row: {
            still: [rowStill, rowStillBox],
            own: [rowOwn, rowOwnBox],
            bound: [rowBound, rowBoundBox],
            set: [rowSet, rowSetBox],
            into: [rowInto, rowIntoBox],
            empty: [rowEmpty, rowEmptyBox],
        },
        Grid: {
            still: [gridStill, gridStillBox],
            own: [gridOwn, gridOwnBox],
            bound: [gridBound, gridBoundBox],
            set: [gridSet, gridSetBox],
            into: [gridInto, gridIntoBox],
            empty: [gridEmpty, gridEmptyBox],
        },
        Flow: {
            still: [flowStill, flowStillBox],
            own: [flowOwn, flowOwnBox],
            bound: [flowBound, flowBoundBox],
            set: [flowSet, flowSetBox],
            into: [flowInto, flowIntoBox],
            empty: [flowEmpty, flowEmptyBox],
        },
        ColumnLayout: {
            still: [columnLayoutStill, columnLayoutStillBox],
            own: [columnLayoutOwn, columnLayoutOwnBox],
            bound: [columnLayoutBound, columnLayoutBoundBox],
            set: [columnLayoutSet, columnLayoutSetBox],
            into: [columnLayoutInto, columnLayoutIntoBox],
            empty: [columnLayoutEmpty, columnLayoutEmptyBox],
        },
        RowLayout: {
            still: [rowLayoutStill, rowLayoutStillBox],
            own: [rowLayoutOwn, rowLayoutOwnBox],
            bound: [rowLayoutBound, rowLayoutBoundBox],
            set: [rowLayoutSet, rowLayoutSetBox],
            into: [rowLayoutInto, rowLayoutIntoBox],
            empty: [rowLayoutEmpty, rowLayoutEmptyBox],
        },
        GridLayout: {
            still: [gridLayoutStill, gridLayoutStillBox],
            own: [gridLayoutOwn, gridLayoutOwnBox],
            bound: [gridLayoutBound, gridLayoutBoundBox],
            set: [gridLayoutSet, gridLayoutSetBox],
            into: [gridLayoutInto, gridLayoutIntoBox],
            empty: [gridLayoutEmpty, gridLayoutEmptyBox],
        },
        StackLayout: {
            still: [stackLayoutStill, stackLayoutStillBox],
            own: [stackLayoutOwn, stackLayoutOwnBox],
            bound: [stackLayoutBound, stackLayoutBoundBox],
            set: [stackLayoutSet, stackLayoutSetBox],
            into: [stackLayoutInto, stackLayoutIntoBox],
            empty: [stackLayoutEmpty, stackLayoutEmptyBox],
        },
    })

    // `[x y width height] visible in <parent>, box <implicit size> <children>`
    function all() {
        const said = []
        for (const kind in cases)
            for (const name in cases[kind]) {
                const [item, box] = cases[kind][name]
                said.push(kind + " " + name + ": [" + [item.x, item.y, item.width, item.height].join(" ") + "]"
                    + (item.visible ? "" : " hidden") + " in " + item.parent.objectName
                    + ", box " + [box.implicitWidth, box.implicitHeight, box.children.length].join(" "))
            }
        return said
    }

    function next() {
        step++
        out = step !== 1
        for (const kind in cases) {
            const [item, box] = cases[kind].set
            item.parent = step === 1 ? outside : box
            const empty = cases[kind].empty[0]
            empty.parent = outside
            empty.width = 20
            empty.height = 20
        }
    }
}
