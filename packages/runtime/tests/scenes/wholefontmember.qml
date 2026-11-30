import QtQuick

// A member written beside a whole font stands on the font it is given, and
// still does once that font changes. `qml6` refuses a file that gives one
// object's font both whole and a member; Ljós lets a file do that.
Item {
    id: root
    width: 200
    height: 100

    property bool big: true
    property bool marked: true
    property font chosen: big ? Qt.font({ pixelSize: 40, bold: true }) : Qt.font({ italic: true })

    Text { id: plain; text: "x"; font: root.chosen; font.underline: true }
    Text { id: bound; text: "x"; font: root.chosen; font.underline: root.marked }

    function read(item) {
        return [item.font.pixelSize, item.font.bold, item.font.italic, item.font.underline].join(" ")
    }

    function both() {
        const said = [read(plain), read(bound)]
        root.big = false
        said.push(read(plain), read(bound))
        root.big = true
        said.push(read(plain), read(bound))
        return said
    }
}
