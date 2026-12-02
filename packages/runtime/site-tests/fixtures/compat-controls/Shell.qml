import QtQuick
import QtQuick.Controls

// Qt's controls, as a Qt project writes them: built kept and built under
// `compat: "lower"` (docs/LJOS_WEB.md A35), where `import QtQuick.Controls`
// is lowered to Ljos.Controls.Basic, it draws and acts the same.
Rectangle {
    id: page
    property int taps: 0
    width: 320
    height: 200
    color: "#f4f4f4"

    Column {
        x: 16
        y: 16
        spacing: 12
        Button { text: "Tap"; onClicked: page.taps += 1 }
        CheckBox { text: "Check" }
        Label { text: "taps " + page.taps }
    }
}
