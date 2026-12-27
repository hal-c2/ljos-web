// What makes something of a file and keeps it, each given its file by the
// test: the files are a project's that has none but those it was given
// (`ljos-web/enclosed`), which come in versions.
import QtQuick
import QtQuick.VectorImage

Item {
    width: 200
    height: 100

    property alias one: first
    property alias two: second
    property alias drawing: vector
    property alias label: letter

    Text {
        id: letter
        x: 100
        text: "A"
        color: "black"
        font.family: first.name || "sans-serif"
        font.pixelSize: 64
    }

    FontLoader {
        id: first
    }
    FontLoader {
        id: second
    }
    VectorImage {
        id: vector
        width: 100
        height: 100
    }
}
