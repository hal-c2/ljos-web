// Markup that is one picture and nothing else, in the font of boxes: how tall
// the text is and where its first baseline is, with a picture shorter than a
// line of the font and one taller. Its address is as a site writes one, from
// where the page is.
import QtQuick

Item {
    id: root
    width: 400
    height: 300
    property alias boxes: boxes
    property alias rich: rich
    property alias styled: styled

    // What the two say of `markup`, where `I` is the picture.
    function say(markup) {
        return [rich, styled].map(text => [6, 40].map(high => {
            text.text = markup.replace("I", "<img src=\"../assets/flag.png\" width=\"30\" height=\"" + high + "\" alt=\"\">")
            return text.implicitWidth + "x" + text.implicitHeight + "@" + text.baselineOffset
        }).join(" ")).join(", ")
    }

    FontLoader { id: boxes; source: "../assets/boxes.ttf" }
    Text { id: rich; font.family: boxes.name; font.pixelSize: 16; textFormat: Text.RichText }
    Text { id: styled; y: 100; font.family: boxes.name; font.pixelSize: 16; textFormat: Text.StyledText }
}
