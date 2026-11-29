// What a file of Ljós's API says of an item that opens and of a popup on
// its window's overlay, as native Ljós has them: `Accessible.expandable`,
// `expanded` and `modal` are Ljós's own members of the Accessible object,
// which Qt's has not, and `Overlay` is one of the templates Ljos.Controls
// has (ljos-ui from cf7868cb on; the pinned rev descends from it).
import Ljos.Ui
import Ljos.Controls

Item {
    id: root
    width: 400
    height: 300

    property alias opener: opener
    property alias closed: closed
    property alias sheet: sheet
    property alias popup: popup
    // The popup is on the overlay, which is not the item it is declared in.
    readonly property bool onOverlay: Overlay.overlay !== null && popup.parent === Overlay.overlay && popup.parent !== root

    // An item that opens, open or not, and one that does not.
    Rectangle {
        id: opener
        width: 100
        height: 40
        fill: "plum"
        Accessible.role: Accessible.Button
        Accessible.name: "More"
        Accessible.expandable: true
        Accessible.expanded: popup.opened
    }
    Rectangle {
        id: closed
        x: 120
        width: 100
        height: 40
        fill: "plum"
        Accessible.role: Accessible.Button
        Accessible.name: "Plain"
    }
    // What is modal says so.
    Rectangle {
        id: sheet
        y: 60
        width: 100
        height: 40
        fill: "plum"
        Accessible.role: Accessible.Dialog
        Accessible.name: "Sheet"
        Accessible.modal: true
    }

    Popup {
        id: popup
        parent: Overlay.overlay
        width: 80
        height: 40
    }
}
