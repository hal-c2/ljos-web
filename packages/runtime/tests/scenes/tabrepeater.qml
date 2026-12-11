import QtQuick
import QtQuick.Controls

// TabBars whose currentIndex is set before a Repeater makes their tabs
// (ljos-web#412). Qt appends each item a Repeater makes and then moves it to
// where the Repeater stands: currentIndex shifts only when the move passes the
// current item, and follows the item the move takes. A number that changes
// makes every tab anew, the last going first (ljos-web#417). `answers` is
// asked of Qt, before and after each `step`.

Item {
    id: root
    width: 400
    height: 300

    property int steps: 2
    property int n: 0
    property alias fixed: fixed
    property alias grown: grown
    property alias framed: framed

    TabBar {
        id: fixed
        currentIndex: 0
        Repeater {
            model: 3
            delegate: TabButton {
                required property int index
                text: "tab " + index
            }
        }
    }

    TabBar {
        id: grown
        y: 50
        currentIndex: 0
        Repeater {
            model: root.n
            delegate: TabButton {
                required property int index
                text: "tab " + index
            }
        }
    }

    TabBar {
        id: framed
        y: 100
        currentIndex: 2
        TabButton { text: "first" }
        Repeater {
            model: root.n
            delegate: TabButton {
                required property int index
                text: "tab " + index
            }
        }
        TabButton { text: "last" }
    }

    function step(index) {
        n = [3, 1][index]
    }

    function checked(bar) {
        const out = []
        for (let index = 0; index < bar.count; index++) if (bar.itemAt(index).checked) out.push(bar.itemAt(index).text)
        return out.join(" ")
    }

    function answers() {
        return [
            [fixed.count, fixed.currentIndex, checked(fixed)],
            [grown.count, grown.currentIndex, checked(grown)],
            [framed.count, framed.currentIndex, checked(framed)],
        ]
    }
}
