// Ljós's Fluent style, in a file of Ljós's API (dialectstyles.spec.js):
// ljos-ui's features/controls/styles/fluentwinui3.feature.
import Ljos.Ui
import Ljos.Layout
import Ljos.Controls.Fluent

Column {
    property alias save: save
    property alias more: more

    Button { id: save; text: "Save"; primary: true }
    Button { id: more; text: "More"; subtle: true; chevron: true }
}
