import QtQuick

// What the files beside it use: read-only by its own word, by its type's,
// and by what its aliases stand for.
Item {
    id: panel
    property bool playing
    property real level: 1
    readonly property real energy: panel.playing ? 1 : 0.18
    readonly property list<Item> shown
    property alias textWidth: label.implicitWidth
    property alias told: panel.energy
    property alias whole: label
    property alias chained: holder.told
    property alias open: panel.level
    property alias corner: label.font
    Text { id: label }
    Item { id: holder; property alias told: panel.energy }
}
