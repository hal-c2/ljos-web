// Ljós's macOS style, in a file of Ljós's API (dialectstyles.spec.js):
// ljos-ui's features/controls/styles/macos.feature.
import Ljos.Ui
import Ljos.Layout
import Ljos.Controls.macOS

Column {
    property alias save: save

    Button { id: save; text: "OK"; primary: true }
}
