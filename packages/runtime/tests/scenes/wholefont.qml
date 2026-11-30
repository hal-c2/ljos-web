import QtQuick

// A font is a value. Given whole, by a binding or an assignment, it is all
// of what the property has: no member of the font that was there before is
// left. `read` says what `wholefont.spec.js` compares with `qml6`.
Item {
    id: root
    width: 200
    height: 100

    property font face: Qt.font({ pixelSize: 18 })
    property font source
    property font saved
    property bool big: true
    property font chosen: big ? Qt.font({ pixelSize: 40, bold: true }) : Qt.font({ italic: true })

    Text { id: label; text: "x"; font: root.chosen }
    WholeFontCaption { id: caption; font: root.chosen }

    Text { id: heavy; text: "x"; font.pixelSize: 30; font.bold: true }
    Text { id: slanted; text: "x"; font.italic: true }
    Text { id: written; text: "x" }
    Text { id: declared; text: "x"; font.pixelSize: 22; font.weight: Font.Black }
    Text { id: itself; text: "x" }
    Text { id: again; text: "x" }

    function bound(item) {
        return [item.font.pixelSize, item.font.bold, item.font.italic, item.font.underline].join(" ")
    }

    function members(item) {
        return [item.font.pixelSize, item.font.bold, item.font.italic, item.font.weight, item.font.underline].join(" ")
    }

    // A font assigned whole over a member written before it.
    function assigned() {
        face.pixelSize = 20
        face = Qt.font({ pixelSize: 30 })
        return face.pixelSize
    }

    // A font assigned from another is a copy of it.
    function copied() {
        source.pixelSize = 18
        saved = source
        source.pixelSize = 24
        return saved.pixelSize
    }

    // Fonts bound whole, as the font they are bound to changes and back.
    function followed() {
        const said = [bound(label), bound(caption)]
        root.big = false
        said.push(bound(label), bound(caption))
        root.big = true
        said.push(bound(label), bound(caption))
        return said
    }

    // An item's font assigned whole, over members written or declared on
    // their own before it, and then a member written after it.
    function replaced() {
        written.font.pixelSize = 20
        written.font.underline = true
        written.font = Qt.font({ italic: true })
        const said = [members(written)]
        written.font = heavy.font
        said.push(members(written))
        written.font = slanted.font
        written.font.underline = true
        said.push(members(written))
        declared.font = Qt.font({ italic: true })
        said.push(members(declared))
        return said
    }

    // A font assigned itself, and a font assigned again after a member of
    // it was written: each is the font as it was given.
    function reassigned() {
        itself.font.pixelSize = 24
        itself.font = itself.font
        const plain = Qt.font({ pixelSize: 16 })
        again.font = plain
        again.font.underline = true
        again.font = plain
        return [itself.font.pixelSize, again.font.pixelSize, again.font.underline]
    }

    // For the spec, which puts a layer over a member of `layered`'s font.
    function layered() { return again }
    function sized(pixels) { return Qt.font({ pixelSize: pixels }) }
}
