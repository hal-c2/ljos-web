// The keyboard of Ljós's own menu bar (#283): what is expected is what
// ljos-ui's engine answers (features/controls/ljos-menu-bar-keys.feature),
// and of a bar that does not say menubarKeys, what Qt's style does.
import QtQuick
import QtQuick.Controls.Basic as QB
import Ljos.Controls

Item {
    id: root
    width: 600
    height: 400

    property bool hideFile: false
    property bool hideCut: false

    property alias before: before
    property alias bar: bar
    property alias basicBar: basicBar

    // The items a bar highlights, and the menus it has open, by title.
    function lit(of) {
        const out = [];
        for (let i = 0; i < of.count; i++)
            if (of.itemAt(i).highlighted) out.push(of.itemAt(i).text);
        return out;
    }
    function open(of) {
        const out = [];
        for (let i = 0; i < of.count; i++)
            if (of.menuAt(i).visible) out.push(of.menuAt(i).title);
        return out;
    }
    function menu(of, title) {
        for (let i = 0; i < of.count; i++)
            if (of.menuAt(i).title === title) return of.menuAt(i);
        return null;
    }
    function item(of, title) {
        for (let i = 0; i < of.count; i++)
            if (of.itemAt(i).text === title) return of.itemAt(i);
        return null;
    }

    Column {
        Button { id: before; text: "Before"; focus: true }
        MenuBar {
            id: bar
            width: 400
            delegate: MenuBarItem { visible: !(root.hideFile && text === "File") }
            Menu {
                title: "File"
                MenuItem { text: "New" }
                MenuItem { text: "Open" }
                MenuItem { text: "Close" }
            }
            Menu {
                title: "Edit"
                MenuItem { text: "Cut"; visible: !root.hideCut }
                MenuItem { text: "Copy" }
                MenuItem { text: "Paste" }
            }
            Menu { title: "View"; MenuItem { text: "Zoom" } }
        }
    }

    QB.MenuBar {
        id: basicBar
        y: 300
        width: 400
        QB.Menu { title: "File"; QB.MenuItem { text: "New" } }
        QB.Menu { title: "Edit"; QB.MenuItem { text: "Cut" } }
    }
}
