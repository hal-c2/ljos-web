import QtQuick

// Two fields the code editor comes in over (`codeblock/attach`), each as
// tall as its lines: one on a page that holds more than it (a component's
// card among others), one paneField in a pane that scrolls it (a demo's code).
Item {
    id: root
    width: 640
    height: 240

    property string lines: Array.from({ length: 30 }, (_, i) => `// line ${i + 1}`).join("\n") + "\n"

    Flickable {
        id: page
        objectName: "page"
        width: 300
        height: 240
        contentHeight: column.height
        clip: true

        Column {
            id: column
            width: 300
            Rectangle { width: 300; height: 400; color: "#dde" }
            Item {
                id: pageField
                width: 300
                implicitHeight: pageLines.implicitHeight
                height: implicitHeight
                property string text: root.lines
                Text { id: pageLines; font.family: "monospace"; font.pixelSize: 14; text: pageField.text }
            }
            Rectangle { width: 300; height: 600; color: "#ede" }
        }
    }

    Flickable {
        id: pane
        objectName: "pane"
        x: 320
        width: 300
        height: 120
        contentHeight: paneField.height
        clip: true

        Item {
            id: paneField
            width: 300
            implicitHeight: paneLines.implicitHeight
            height: implicitHeight
            property string text: root.lines
            Text { id: paneLines; font.family: "monospace"; font.pixelSize: 14; text: paneField.text }
        }
    }

    // A slot too short to show the first line under the strip above its
    // editor: the editor's start is below its bottom edge.
    Flickable {
        id: slot
        objectName: "slot"
        x: 320
        y: 140
        width: 300
        height: 22
        contentHeight: slotColumn.height
        clip: true

        Column {
            id: slotColumn
            width: 300
            Item { width: 300; height: 12 }
            Item {
                id: slotField
                width: 300
                implicitHeight: slotLines.implicitHeight
                height: implicitHeight
                property string text: root.lines
                Text { id: slotLines; font.family: "monospace"; font.pixelSize: 14; text: slotField.text }
            }
        }
    }

    function fields() { return { page: pageField, pageText: pageLines, pane: paneField, paneText: paneLines, slot: slotField, slotText: slotLines } }
    function views() { return { page: page, pane: pane, slot: slot } }
}
