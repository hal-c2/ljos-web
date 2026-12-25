// A scene that is an item, with no Window over it: `Window` attached to what
// is in it answers for the view the scene is in, as Qt answers for the view
// `qml6` puts it in.
import QtQuick

Item {
    id: root
    width: 200
    height: 100
    property var heard: []
    property alias field: field
    property alias scope: scope
    property alias plain: plain

    Item {
        id: corner
        Window.onActiveFocusItemChanged: root.heard.push(root.name(Window.activeFocusItem))
    }
    TextInput { id: field; width: 100; height: 20 }
    FocusScope {
        id: scope
        TextInput { id: inner; y: 30; width: 100; height: 20; focus: true }
    }
    Item { id: plain }
    MouseArea { y: 60; width: 200; height: 40 }
    Component { id: loose; Item {} }

    function name(item) {
        return item === null ? "null" : item === root.parent ? "content" : item === root ? "root" : item === field ? "field" : item === scope ? "scope" : item === inner ? "inner" : item === plain ? "plain" : String(item)
    }
    function now() {
        return name(corner.Window.activeFocusItem)
    }
    function typed() {
        return inner.text
    }
    function content() {
        return [corner.Window.contentItem === root.parent, corner.Window.contentItem.width, corner.Window.window === null]
    }
    // One that is in no window has none of it.
    function outside() {
        const made = loose.createObject(null)
        return [made.Window.window, made.Window.contentItem, made.Window.activeFocusItem]
    }
    function moves() {
        const said = [now()]
        const then = () => said.push(now())
        field.forceActiveFocus(); then()
        inner.forceActiveFocus(); then()
        inner.focus = false; then()
        scope.focus = false; then()
        field.focus = true; then()
        field.visible = false; then()
        field.visible = true; then()
        field.focus = false; then()
        return said
    }
    function give() {
        plain.forceActiveFocus()
    }
    function drop() {
        plain.focus = false
    }
}
