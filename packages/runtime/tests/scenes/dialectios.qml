// Ljós's iOS style, in a file of Ljós's API (dialectstyles.spec.js):
// ljos-ui's features/controls/styles/ios.feature.
import Ljos.Ui
import Ljos.Layout
import Ljos.Controls.iOS

Column {
    property alias save: save
    property alias plain: plain

    Button { id: save; text: "Save"; primary: true }
    Button { id: plain; text: "More" }
}
