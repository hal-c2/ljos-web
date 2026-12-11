// Ljós's BackdropEffect, in a file of Ljós's API (backdrop.spec.js): one
// panel of 100 by 100 for each of ljos-ui's
// `features/items/backdrop-effect.feature` pictures.
import Ljos.Ui

Item {
    id: root
    width: 400
    height: 400

    property alias plain: plain
    property alias auto: auto
    property alias grouped: grouped
    property alias striped: striped
    property alias grey: grey
    property alias tinted: tinted
    property var qualities: [BackdropEffect.Auto, BackdropEffect.Full, BackdropEffect.BlurOnly, BackdropEffect.Opaque]

    // Nothing set: what lies beneath, unchanged.
    Rectangle {
        width: 100; height: 100; fill: "#3366cc"
        BackdropEffect { x: 20; y: 20; width: 60; height: 60 }
    }

    // Stripes of 4 pixels, black and white, under a blur of 20.
    Rectangle {
        x: 100; width: 100; height: 100; fill: "#000000"; clip: true
        Repeater {
            model: 13
            Rectangle { x: index * 8; width: 4; height: 100; fill: "#ffffff" }
        }
        BackdropEffect { id: striped; x: 10; y: 10; width: 80; height: 80; blur: 20 }
    }

    // Saturation 0 over red: red's luma, 0.299 × 255.
    Rectangle {
        x: 200; width: 100; height: 100; fill: "#ff0000"
        BackdropEffect { id: grey; x: 20; y: 20; width: 60; height: 60; saturation: 0 }
    }

    // Half white over black.
    Rectangle {
        x: 300; width: 100; height: 100; fill: "#000000"
        BackdropEffect { x: 20; y: 20; width: 60; height: 60; fill: "#80ffffff" }
    }

    // Outside its rounded corners what lies beneath shows untouched.
    Rectangle {
        y: 100; width: 100; height: 100; fill: "#ff0000"
        BackdropEffect { width: 100; height: 100; radius: 30; saturation: 0 }
    }

    // Opaque: its fallback colour, whatever lies beneath.
    Rectangle {
        x: 100; y: 100; width: 100; height: 100; fill: "#ff0000"
        BackdropEffect {
            x: 20; y: 20; width: 60; height: 60; blur: 20
            quality: BackdropEffect.Opaque; fallbackColor: "#202020"
        }
    }

    // Auto: opaque only while the reader asks for less transparency.
    Rectangle {
        x: 200; y: 100; width: 100; height: 100; fill: "#ff0000"
        BackdropEffect { id: auto; x: 20; y: 20; width: 60; height: 60; fallbackColor: "#202020" }
    }

    // The tint's hue at what lies beneath's luma.
    Rectangle {
        x: 300; y: 100; width: 100; height: 100; fill: "#808080"
        BackdropEffect { id: tinted; x: 20; y: 20; width: 60; height: 60; tint: "#3366cc" }
    }

    // A shadow cast 6 down, outside the shape (the page holds 300 down).
    Rectangle {
        y: 200; width: 200; height: 100; fill: "#ffffff"
        BackdropEffect {
            x: 60; y: 10; width: 80; height: 60
            shadowColor: "#99000000"; shadowBlur: 16; shadowOffsetY: 6
        }
    }

    // Its children draw on it.
    Rectangle {
        x: 200; y: 200; width: 100; height: 100; fill: "#ff0000"
        BackdropGroup {
            id: grouped
            anchors.fill: parent
            spacing: 12
            BackdropEffect {
                anchors.fill: parent; fill: "#ffffff"
                Rectangle { x: 10; y: 10; width: 20; height: 20; fill: "#00ff00" }
            }
        }
    }

    // Brightness is added, not a scale: 128 less 0.2 × 255.
    Rectangle {
        x: 300; y: 200; width: 100; height: 100; fill: "#808080"
        BackdropEffect { x: 20; y: 20; width: 60; height: 60; brightness: -0.2 }
    }

    // A border of 4 in its colour, inside the outline, over black.
    Rectangle {
        y: 300; width: 100; height: 100; fill: "#000000"
        BackdropEffect { x: 20; y: 20; width: 60; height: 60; borderWidth: 4; borderColor: "#00ff00" }
    }

    BackdropEffect { id: plain; x: 300; y: 300; width: 1; height: 1 }
}
