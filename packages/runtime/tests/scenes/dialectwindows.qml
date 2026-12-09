// Ljós's Windows style, in a file of Ljós's API (dialectstyles.spec.js):
// ljos-ui's features/controls/styles/windows.feature.
import Ljos.Ui
import Ljos.Layout
import Ljos.Controls.Windows

Column {
    property alias save: save

    Button { id: save; text: "Save"; primary: true }
}
