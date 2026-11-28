import Ljos.Ui
import Ljos.Controls

Rectangle {
    width: 100
    height: 40
    fill: "plum"
    Accessible.role: Accessible.Button
    Accessible.expandable: true
    Accessible.expanded: menu.opened
    Accessible.modal: false
    Accessible.onExpandedChanged: console.log(Accessible.expanded)
    Popup {
        id: menu
        parent: Overlay.overlay
    }
}
