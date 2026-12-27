// Lines of markup with pictures on them, in the font of boxes: how tall the
// text is and where its first baseline is, with pictures shorter than a line
// of the font and taller. `I` is the picture.
import QtQuick

Item {
    id: root
    width: 400
    height: 300
    readonly property string file: Qt.resolvedUrl("../assets/flag.png")
    readonly property var alone: [
        "I", "II", "<b></b>I", "<b>I</b>", "<a href=\"x\">I</a>", "<font size=\"6\">I</font>", "<p>I</p>", "<p>\n  I\n</p>",
        "<center>I</center>", "<h1>I</h1>", "<div>I</div>", "<blockquote>I</blockquote>", "<pre>I</pre>", "<ul><li>I</li></ul>",
        "<span style=\"font-size: 40px\">I</span>"
    ]
    readonly property var beside: ["I I", "I&nbsp;", "&nbsp;I", "abI", "Iab", "I<b>ab</b>"]
    readonly property var lines: [
        "<br>I", "ab<br>I", "I<br>ab", "I<br>I", "I<br>I<br>I", "ab<br>I<br>ab", "I<p>ab</p>", "<p>ab</p><p>I</p>",
        "<p>I</p><p>ab</p>", "<p>I</p><p>I</p>", "<ul><li>I</li><li>ab</li></ul>"
    ]
    property var made: []
    property alias boxes: boxes

    function marked(text, high) {
        return text.replace(/I/g, "<img src=\"" + file + "\" width=\"30\" height=\"" + high + "\">")
    }
    // Each text of `cases`: its height and first baseline, with pictures of 6 and of 40.
    function say(cases) {
        return cases.map(text => text + ": " + [6, 40].map(high => {
            const { implicitHeight, baselineOffset } = made.find(each => each.text === marked(text, high))
            return implicitHeight + "@" + baselineOffset
        }).join(" "))
    }

    FontLoader { id: boxes; source: "../assets/boxes.ttf" }
    Component { id: rich; Text { font.family: boxes.name; font.pixelSize: 16; textFormat: Text.RichText } }
    Component.onCompleted: {
        const all = []
        for (const text of [...alone, ...beside, ...lines])
            for (const high of [6, 40])
                all.push(rich.createObject(root, { text: marked(text, high) }))
        made = all
    }
}
