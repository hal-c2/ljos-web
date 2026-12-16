import Ljos.Ui
import Ljos.Controls
import Ljos.Layout

// A Ljos.Layout Column given an implicit width, a child of which is as
// wide as the Column: it starts at the width it was given, so that child
// is first that wide, and keeps it.
Item {
    width: 600
    height: 300
    component Sel: Column {
        id: s
        property alias model: box.model
        property alias currentIndex: box.currentIndex
        property string placeholder: ""
        property font font
        font.pixelSize: 14
        property real padding: 9
        implicitWidth: 280
        spacing: 6
        Text { text: "Label"; font.pixelSize: s.font.pixelSize }
        ComboBox {
            id: box
            width: s.width
            implicitHeight: 36
            leftPadding: s.padding
            rightPadding: s.padding + 20
            font.pixelSize: s.font.pixelSize
            displayText: currentIndex < 0 && s.placeholder.length > 0 ? s.placeholder : currentText
            contentItem: Text { text: box.displayText; elide: Text.ElideRight; font.pixelSize: s.font.pixelSize }
            indicator: Rectangle { x: box.width - width - s.padding; y: 4; width: 16; height: 16 }
            background: Rectangle { radius: 4; border.width: 1 }
        }
    }
    Column {
        spacing: 12
        Sel { id: a; model: ["Small", "Medium"]; font.pixelSize: 16 }
        Sel { id: b; model: ["Red", "Green"]; currentIndex: -1; placeholder: "Pick a colour"; font.pixelSize: 16 }
    }
    function read() {
        return [a.width, a.implicitWidth, b.width, a.children[1].width]
    }
}
