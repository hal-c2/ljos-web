// Ljos.Controls.LiquidGlass's Glass over a picture (dialectstyles.spec.js):
// stripes of 4 pixels, black and white, that the glass frosts.
import Ljos.Ui
import Ljos.Controls.LiquidGlass

Item {
    width: 200
    height: 100

    property alias glass: glass

    Rectangle {
        width: 200; height: 100; fill: "#000000"; clip: true
        Repeater {
            model: 25
            Rectangle { x: index * 8; width: 4; height: 100; fill: "#ffffff" }
        }
    }
    Glass { id: glass; x: 40; y: 20; width: 120; height: 60; size: LiquidGlass.medium }
}
