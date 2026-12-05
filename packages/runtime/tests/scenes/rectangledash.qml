import QtQuick

// Rectangles whose borders are dashed (`border.dash`, Ljós's own): each
// box is ljos-ui's of features/items/rectangle-border-dash.feature, 120
// by 40 with a 4 pixel border unless it says, placed in its own place
// in a black window.
Rectangle {
    id: root
    width: 400; height: 300
    color: "#000000"

    property int dashes: plain.border.dash.length
    property real dashOffset: plain.border.dashOffset
    property real dash: written.border.dash[0]
    property real gap: written.border.dash[1]

    function setDash(pattern) {
        changing.border.dash = pattern
    }

    Rectangle { id: plain; visible: false }
    Rectangle { id: written; visible: false; border.dash: [3, 1.5] }

    Rectangle {
        x: 10; y: 20; width: 120; height: 40
        color: "transparent"
        border.width: 4; border.color: "#ff0000"
    }
    Rectangle {
        x: 140; y: 20; width: 120; height: 40
        color: "transparent"
        border.width: 4; border.color: "#ff0000"
        border.dash: [2, 2]
    }
    Rectangle {
        x: 270; y: 20; width: 120; height: 40
        color: "#0000ff"
        border.width: 4; border.color: "#ff0000"
        border.dash: [2, 2]
    }
    Rectangle {
        x: 10; y: 100; width: 120; height: 40
        color: "transparent"
        border.width: 4; border.color: "#ff0000"
        border.dash: [2, 2]
        border.dashOffset: 1
    }
    Rectangle {
        id: changing
        x: 140; y: 100; width: 120; height: 40
        color: "transparent"
        border.width: 4; border.color: "#ff0000"
    }
    Rectangle {
        x: 270; y: 100; width: 120; height: 40
        color: "transparent"
        radius: 12
        border.width: 4; border.color: "#ff0000"
        border.dash: [1, 1]
    }
    Rectangle {
        x: 10; y: 180; width: 120; height: 40
        color: "transparent"
        border.width: 40; border.color: "#ff0000"
        border.dash: [2, 2]
    }
    Rectangle {
        x: 140; y: 180; width: 120; height: 60
        color: "transparent"
        radius: 6
        border.width: 16; border.color: "#ff0000"
        border.dash: [8, 1]
    }
    // Rounded at the top only: the line around is the top's straight,
    // the bottom's longer one, the sides and two arcs.
    Rectangle {
        x: 270; y: 180; width: 120; height: 40
        color: "transparent"
        topLeftRadius: 20; topRightRadius: 20
        border.width: 4; border.color: "#ff0000"
        border.dash: [2, 2]
    }
    // A corner rounded past what the line through the border's middle
    // has room for: 32 there, beside a left side 24 long.
    Rectangle {
        x: 10; y: 240; width: 120; height: 40
        color: "transparent"
        topLeftRadius: 40
        border.width: 16; border.color: "#ff0000"
        border.dash: [2, 2]
    }
}
