// One picture, shown from wherever the test says, by whichever item it says.
import QtQuick
import QtQuick.Controls.impl

Rectangle {
    id: root
    width: 200
    height: 100
    color: "white"

    property string from
    property string kind: "Image"
    property bool kept: true
    property string name
    readonly property Item shown: ({ Image: picture, BorderImage: border, NinePatchImage: patch, ColorImage: tinted, IconImage: icon })[kind]
    readonly property int status: shown.status
    // Pictures the canvas was told have come, and whether it had a pattern.
    property int told: 0
    property bool pattern: false

    function of(kind) {
        return kind === root.kind ? from : ""
    }

    function paint() {
        paper.requestPaint()
    }

    Image { id: picture; width: 40; height: 20; cache: root.kept; source: root.of("Image"); Accessible.name: root.name }
    BorderImage { id: border; width: 40; height: 20; border { left: 2; top: 2; right: 2; bottom: 2 } source: root.of("BorderImage") }
    NinePatchImage { id: patch; width: 40; height: 20; source: root.of("NinePatchImage") }
    ColorImage { id: tinted; width: 40; height: 20; color: "red"; source: root.of("ColorImage") }
    IconImage { id: icon; width: 40; height: 20; color: "red"; source: root.of("IconImage") }

    // The picture as it is, and tiled to its right.
    Canvas {
        id: paper
        x: 100
        width: 100
        height: 20
        onImageLoaded: root.told++
        onPaint: {
            const context = getContext("2d")
            context.drawImage(picture, 0, 0)
            const pattern = context.createPattern(picture, "repeat")
            root.pattern = Boolean(pattern)
            if (!pattern)
                return
            context.fillStyle = pattern
            context.fillRect(40, 0, 40, 20)
        }
    }
}
