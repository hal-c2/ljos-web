// An appearance set on an item is the appearance of what is in it
// (dialectstyles.spec.js): ljos-ui's features/controls/styles/
// appearance.feature, in Ljós's Material and iOS looks.
import Ljos.Ui
import Ljos.Layout
import Ljos.Controls.Material as M
import Ljos.Controls.iOS as I

Column {
    id: root
    property bool night: false
    property alias outside: outside
    property alias inside: inside
    property alias deeper: deeper
    property alias plain: plain
    property alias dark: dark
    property alias reads: reads

    Component.onCompleted: { M.MaterialTheme.dark = false; M.MaterialTheme.seed = "#6750a4"; I.IOSTheme.dark = false }

    M.Label { id: outside; text: "Ag" }
    M.Pane {
        M.Appearance.dark: true
        Column {
            M.Label { id: inside; text: "Ag" }
            Item { id: reads; property bool dark: M.Appearance.dark }
        }
    }
    M.Pane {
        M.Appearance.dark: root.night
        M.Pane { M.Label { id: deeper; text: "Ag" } }
    }
    I.Label { id: plain; text: "Ag" }
    Column {
        I.Appearance.dark: true
        I.Label { id: dark; text: "Ag" }
    }
}
