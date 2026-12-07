// Ljós's macOS style (ljos-ui's features/controls/macos-button.feature):
// a flat, icon-only button is a toolbar item, and a control the style
// does not draw is Basic's.
import QtQuick
import QtQuick.Controls.macOS

Item {
    width: 300
    height: 200

    Button {
        id: toolbar
        text: "Sidebar"
        Accessible.name: text
        ToolTip.delay: 500
        ToolTip.text: text
        ToolTip.visible: hovered || visualFocus
        display: AbstractButton.IconOnly
        flat: true
        icon.name: "sidebar.left"
        icon.source: "red16.png"
        icon.width: 20
        icon.height: 20
    }
    Button { id: plain; y: 60 }
    CheckBox { id: box; y: 120; text: "On" }

    function toolbarReads() {
        return [toolbar.flat, toolbar.display, toolbar.icon.width, toolbar.icon.height,
                toolbar.implicitContentWidth, toolbar.implicitContentHeight,
                toolbar.background.visible, toolbar.Accessible.name, toolbar.ToolTip.text]
    }
    function focusReads() {
        return [toolbar.visualFocus, toolbar.background.visible,
                toolbar.background.border.width, String(toolbar.background.color)]
    }
    function plainReads() {
        return [plain.implicitBackgroundWidth, plain.implicitBackgroundHeight,
                plain.implicitWidth, plain.implicitHeight,
                plain.background.radius, plain.background.visible]
    }
    function boxText() { return box.text }
}
