import QtQuick

// The site's own use of a file built on a block, given a font whole.
Item {
    objectName: "titled"
    BigTitle {
        objectName: "big"
        text: "x"
        font: Qt.font({ pixelSize: 9 })
    }
}
