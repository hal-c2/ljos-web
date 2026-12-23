import QtQuick
import QtQuick.Templates as T

// What a state, a Binding, an animation and a script do with a property a
// file may not assign, named as the program runs: native's
// features/states/read-only-target.feature.
Item {
    id: root
    width: 400
    height: 400

    property bool bound
    property Item held

    Row { id: row; Rectangle { width: 30; height: 10 } }
    Column { id: column; Rectangle { width: 30; height: 10 } }
    Text { id: label }
    Item { id: inner; property real size: 10 }
    Item {
        id: holder
        property real plain: 5
        readonly property real shut: 5
        readonly property alias size: inner.size
        property alias passed: label.implicitWidth
    }
    ReadOnlyPanel { id: panel; asked: 7 }

    states: [
        State { name: "row"; PropertyChanges { target: row; implicitWidth: 500 } },
        State { name: "column"; PropertyChanges { target: column; implicitWidth: 500 } },
        State { name: "alias"; PropertyChanges { target: holder; size: 500; plain: 6 } },
        State { name: "to"; PropertyChanges { label.x: 9 } },
        State { name: "from"; PropertyChanges { label.x: 9 } },
        State { name: "value"; PropertyChanges { label.x: 9 } },
        State { name: "none"; PropertyChanges { label.x: 9 } }
    ]
    transitions: [
        Transition { to: "to"; NumberAnimation { target: label; property: "implicitWidth"; to: 40; duration: 20 } },
        Transition { to: "from"; NumberAnimation { target: label; property: "implicitWidth"; from: 40; duration: 20 } },
        Transition { to: "value"; PropertyAction { target: label; property: "implicitWidth"; value: 7 } },
        Transition { to: "none"; PropertyAction { target: label; property: "implicitWidth" } }
    ]

    Binding { target: row; property: "implicitWidth"; value: 99; when: root.bound }
    Binding { target: holder; property: "size"; value: 99; when: root.bound }

    NumberAnimation { id: sized; target: label; properties: "implicitWidth,x"; to: 40; duration: 20 }
    NumberAnimation { id: aliased; target: holder; properties: "size,x"; to: 40; duration: 20 }

    component Shut: Item {
        width: 10
        height: 10
        readonly property real shut: 5
        property real plain: 5
        readonly property alias size: own.size
        Item { id: own; property real size: 10 }
        Component.onCompleted: root.held = this
    }
    component Shown: Transition {
        NumberAnimation { properties: "shut,size,plain"; from: 0; to: 1; duration: 20 }
    }

    T.StackView { id: stack; width: 100; height: 100; pushEnter: Shown {} }
    Component { id: shutAlone; Shut {} }

    function push() { stack.push(shutAlone, T.StackView.PushTransition) }
    function start(name) { (name === "sized" ? sized : aliased).start() }

    function sizes() {
        return { row: row.implicitWidth, column: column.implicitWidth, inner: inner.size, plain: holder.plain }
    }
    function moved() {
        return { label: [label.implicitWidth, label.x], holder: [inner.size, holder.x] }
    }
    function seen() { return { shut: held.shut, size: held.size, plain: held.plain } }

    function said(write) {
        try {
            write()
            return "written"
        } catch (error) {
            return String(error)
        }
    }
    function scripts() {
        return [
            said(() => { label.implicitWidth = 9 }),
            said(() => { row.implicitHeight = 9 }),
            said(() => { holder.shut = 9 }),
            said(() => { holder.size = 9 }),
            said(() => { holder.passed = 9 }),
            said(() => { inner.implicitWidth = 9 }),
            said(() => { holder.plain = 9 })
        ]
    }
    function created() {
        const made = shutAlone.createObject(root, { shut: 8, plain: 9, size: 7 })
        return [made.shut, made.plain, made.size]
    }
    function panelled() {
        return [panel.energy, panel.contentWidth, panel.asked, panel.open, panel.chained, panel.pixelSize]
    }
    function moves() {
        panel.playing = true
        panel.contentWidth = 4
        panel.asked = 8
        panel.chained = 11
        panel.font.pixelSize = 30
    }
    function arrived() {
        return [...panelled(), panel.font.pixelSize]
    }
}
