import QtQuick

// A font bound whole through an alias is all of what the font it names
// is: the members the label declares of its own are gone. `read` says
// what `wholefont.spec.js` compares with `qml6`.
Item {
    id: root
    width: 200
    height: 100

    property bool big: true
    property font chosen: big ? Qt.font({ pixelSize: 40, bold: true }) : Qt.font({ italic: true })

    WholeFontAliasCaption { id: caption; face: root.chosen }
    WholeFontRelay { id: relay; face: root.chosen }

    function read(item) {
        const font = item.shown.font
        return [font.pixelSize, font.bold, font.italic, font.underline].join(" ")
    }

    function followed() {
        const said = [read(caption)]
        root.big = false
        said.push(read(caption))
        root.big = true
        said.push(read(caption))
        return said
    }

    // Through an alias of an alias, as the font bound changes whole and
    // then as one of its members is written.
    function relayed() {
        const said = [read(relay)]
        root.big = false
        said.push(read(relay))
        root.chosen.pixelSize = 50
        said.push(read(relay))
        return said
    }
}
