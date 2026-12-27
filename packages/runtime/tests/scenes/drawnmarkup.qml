// A drawing in a text's markup is as big as QtSvg makes it, as one in an
// Image is: strip.svg says no more than its `viewBox`, 40 by 10, inch.svg is
// an inch by half of one, 90 by 45, and tall.svg is a `viewBox` of 40 by 10
// stretched over 40 by 40. One side given keeps the shape of that.
// The build puts a file this small into its address (`data:`); `served` is
// one it does not see, and is asked for.
import QtQuick

Rectangle {
    id: root
    width: 400
    height: 300
    color: "white"
    readonly property var texts: [strip, wide, high, both, inch, tall, tallWide, tallHigh, inlined, styled, styledTall, edit]

    function served(name) {
        return Qt.resolvedUrl("../assets/drawn/" + name + ".svg")
    }
    function picture(source, size) {
        return "<img src=\"" + source + "\" " + size + ">"
    }
    function sizes() {
        return texts.map(text => text.implicitWidth + "x" + text.implicitHeight)
    }

    component Rich: Text {
        textFormat: Text.RichText
        font.pixelSize: 8
    }

    Rich { id: strip; text: root.picture(root.served("strip"), "") }
    Rich { id: wide; x: 100; text: root.picture(root.served("strip"), "width=\"80\"") }
    Rich { id: high; x: 200; text: root.picture(root.served("strip"), "height=\"20\"") }
    Rich { id: both; x: 300; text: root.picture(root.served("strip"), "width=\"80\" height=\"40\"") }
    Rich { id: inch; y: 50; text: root.picture(root.served("inch"), "") }
    Rich { id: tall; x: 100; y: 50; text: root.picture(root.served("tall"), "") }
    Rich { id: tallWide; x: 200; y: 50; text: root.picture(root.served("tall"), "width=\"80\"") }
    Rich { id: tallHigh; x: 300; y: 50; text: root.picture(root.served("tall"), "height=\"20\"") }
    Rich { id: inlined; y: 150; text: root.picture(Qt.resolvedUrl("../assets/drawn/strip.svg"), "width=\"80\"") }
    Text { id: styled; x: 100; y: 150; font.pixelSize: 8; textFormat: Text.StyledText; text: root.picture(root.served("strip"), "width=\"80\" height=\"20\"") }
    Text { id: styledTall; x: 200; y: 150; font.pixelSize: 8; textFormat: Text.StyledText; text: root.picture(root.served("tall"), "") }
    TextEdit { id: edit; readOnly: true; x: 300; y: 150; font.pixelSize: 8; textFormat: TextEdit.RichText; text: root.picture(root.served("tall"), "") }
}
