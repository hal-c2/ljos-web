import QtQuick

WholeFontHolder {
    property int heard: 0
    target.height: 7
    target.onWidthChanged: heard++
}
