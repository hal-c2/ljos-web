// One drawing in each way there is to show one.
import QtQuick
import QtQuick.VectorImage

Item {
    id: root
    width: 200
    height: 200
    property url file
    property alias rich: rich
    readonly property string markup: String(file) ? "<img src=\"" + file + "\">" : ""

    // The font is smaller than the drawing, which is what makes a line's height.
    Image { id: image; source: root.file }
    VectorImage { id: vector; y: 50; source: root.file }
    Text { id: rich; y: 100; textFormat: Text.RichText; font.pixelSize: 8; text: root.markup }
    TextEdit { id: edit; readOnly: true; y: 150; textFormat: TextEdit.RichText; font.pixelSize: 8; text: root.markup }

    function say() {
        const size = item => item.implicitWidth + "x" + item.implicitHeight
        return ["Image " + image.status + " " + size(image), "VectorImage " + size(vector), "Text " + size(rich), "TextEdit " + size(edit)].join(", ")
    }
}
