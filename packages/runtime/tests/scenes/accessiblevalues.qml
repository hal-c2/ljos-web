import QtQuick
import QtQuick.Controls

// Controls that say a value and the ends it lies between.
Item {
    id: root
    width: 200
    height: 200

    property alias part: part
    property alias whole: whole
    property alias down: down

    // A quarter of the way along, of the half it can go.
    ScrollBar {
        id: part
        height: 100
        policy: ScrollBar.AlwaysOn
        size: 0.5
        position: 0.25
    }

    // All of it is shown: there is nowhere to go.
    ScrollBar {
        id: whole
        x: 20
        height: 100
        policy: ScrollBar.AlwaysOn
        size: 1
    }

    // Its most is at the start.
    Slider {
        id: down
        y: 120
        from: 9
        to: 1
        value: 3
    }
}
