import QtQuick

// A member written beside a font bound whole through an alias stands on
// the font it is given. `qml6` refuses a file that gives an alias both
// whole and a member; Ljós lets a file do that.
Item {
    id: root
    width: 200
    height: 100

    property bool big: true
    property bool marked: true
    property font chosen: big ? Qt.font({ pixelSize: 40, bold: true }) : Qt.font({ italic: true })

    property font plain: Qt.font({ pixelSize: 16 })

    WholeFontAliasCaption { id: caption; face: root.chosen; face.bold: root.marked }
    // The member given is what the label declares of its own, too.
    WholeFontAliasCaption { id: restated; face: root.plain; face.underline: true }

    function read(item) {
        const font = item.shown.font
        return [font.pixelSize, font.bold, font.italic, font.underline].join(" ")
    }

    function both() {
        const said = [read(caption)]
        root.big = false
        said.push(read(caption))
        root.marked = false
        said.push(read(caption))
        return said
    }

    function again() { return read(restated) }
}
