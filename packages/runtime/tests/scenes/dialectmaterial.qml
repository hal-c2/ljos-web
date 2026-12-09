// Ljós's Material style, in a file of Ljós's API (dialectstyles.spec.js):
// ljos-ui's features/controls/styles/material.feature, "A Material
// <control> is <height> pixels tall". The ripple its buttons draw is the
// style's QML, as the native engine registers ljos_styles' impl files over
// what it has in Rust.
import Ljos.Ui
import Ljos.Layout
import Ljos.Controls.Material

Column {
    property alias save: save
    property alias remove: remove
    property alias field: field

    Button { id: save; text: "Save"; primary: true }
    Button { id: remove; text: "Delete"; destructive: true }
    TextField { id: field; text: "Ag" }
}
