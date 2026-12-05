// A plain item's palette where nobody above it set a colour, with no style
// imported: Basic's, the default style's, as ljos-ui gives it
// (ljos-ui's features/controls/item-palette.feature). Qt 6.11 answers with
// the platform's there (#308cc6 / #ffffff for highlight and highlightedText
// offscreen), which differs from one system to another.
import QtQuick

Item {
    id: root
    width: 200
    height: 100

    // As Studio's card is written: a fill and a text in the palette's colours.
    Rectangle {
        id: card
        width: 100
        height: 50
        color: palette.highlight
        Text { id: label; text: "Card"; color: palette.highlightedText }
    }
    Palette { id: bare }
    ColorGroup { id: group }

    function roles(names) {
        return names.map((name) => `${name}:${root.palette[name]}`).join(" ")
    }
    function disabledRoles(names) {
        return names.map((name) => `${name}:${root.palette.disabled[name]}`).join(" ")
    }
    function groupRoles(names) {
        return names.map((name) => `${name}:${group[name]}`).join(" ")
    }
    function drawn() {
        return [String(card.color), String(label.color), String(bare.highlight), String(bare.window)]
    }
}
