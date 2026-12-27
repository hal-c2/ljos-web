// One picture, shown from wherever the test says.
import QtQuick

Rectangle {
    width: 100
    height: 100
    color: "white"

    property alias from: picture.source
    property alias kept: picture.cache
    readonly property alias status: picture.status

    Image { id: picture; width: 40; height: 20 }
}
