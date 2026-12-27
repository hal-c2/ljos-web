import { packGiven } from "../codeblocks/parse.js";

// The examples examplefiles.spec.js runs: live code blocks whose QML
// names files by relative address. An example is a project of its own
// files (its fences, its harness), wherever its page is: what it names
// is looked for among them, and what is not there is said to be not
// there, at the line that names it, with nothing asked of the server.
// Written here, not taken from a site's pages, so the test holds
// whatever those pages say.

// A harness of the reader's shell, as a docs site gives one: a snippet
// stands where the marker is.
export const SHELL_HARNESS = `import QtQuick
import Ljos.Blocks

Item {
    width: 320
    height: 120
    //! snippet
}
`;

// A user's shell and the application's both not written: the loader
// shows nothing and says so of both.
export const NEITHER = `ShellLoader {
    id: shell
    anchors.fill: parent
    source: "shell.qml"
    fallback: "AppShell.qml"
}
Text {
    objectName: "said"
    text: shell.status + " " + shell.error
}`;

// The user's shell named by a path known only when the example runs:
// what the user's settings say, which the compiler never sees.
export const CHOSEN_MAIN = `import QtQuick
import Ljos.Blocks

Rectangle {
    width: 280
    height: 120
    color: "#20242e"
    property var settings: JSON.parse('{ "shell": "user/Shell.qml" }')
    ShellLoader {
        id: shell
        anchors.fill: parent
        source: settings.shell
        fallback: "Missing.qml"
    }
}
`;

export const CHOSEN_SHELL = `import QtQuick

Text {
    color: "#9ec1ff"
    text: "My shell"
}
`;

// A shell that, once shown, is moved to a source the example does not
// have and reloaded in the same turn: the reload is what reads it.
export const RELOADED = `import QtQuick
import Ljos.Blocks

Rectangle {
    width: 280
    height: 120
    color: "#20242e"
    property bool moved: false
    ShellLoader {
        id: shell
        anchors.fill: parent
        source: moved ? "Gone.qml" : "user/Shell.qml"
        onStatusChanged: {
            if (shell.status !== ShellLoader.Ready || moved) return;
            moved = true;
            shell.reload();
        }
    }
}
`;

// A picture the example names and does not have.
export const PICTURE = `import QtQuick

Rectangle {
    width: 200
    height: 80
    color: "#20242e"
    Image {
        id: logo
        source: "logo.png"
    }
    Text {
        color: "#e8eaf0"
        text: logo.status === Image.Error ? "no picture" : "picture " + logo.status
    }
}
`;

// A request for a file the example has, and for one it does not: the one
// is read from what the example was given, the other is not there.
export const READ = `import QtQuick

Rectangle {
    width: 280
    height: 80
    color: "#20242e"
    property string has: "…"
    property string lacks: "…"
    function read(name, done) {
        const request = new XMLHttpRequest();
        request.onreadystatechange = () => {
            if (request.readyState === XMLHttpRequest.DONE) done(request);
        };
        request.open("GET", name);
        request.send();
    }
    Component.onCompleted: {
        read("data.json", (r) => has = r.status + " " + JSON.parse(r.responseText).greeting);
        read("notes.json", (r) => lacks = "status " + r.status);
    }
    Text {
        color: "#e8eaf0"
        text: has + " / " + lacks
    }
}
`;

// A name with a `%` that starts no escape is its own name.
export const PERCENT = `import QtQuick

Rectangle {
    width: 200
    height: 80
    color: "#20242e"
    Image {
        id: logo
        source: "100%.png"
    }
    Text {
        color: "#e8eaf0"
        text: logo.status === Image.Error ? "no picture" : "picture " + logo.status
    }
}
`;

// A name with a `%` that starts no escape and a character the URL
// parser escapes: a file the example has, under its own name.
export const MIXED = `import QtQuick

Rectangle {
    width: 200
    height: 80
    color: "#20242e"
    Image {
        id: logo
        source: "my 100%.svg"
    }
    Text {
        color: "#e8eaf0"
        text: logo.status === Image.Ready ? "picture " + logo.implicitWidth : "picture " + logo.status
    }
}
`;

const SQUARE = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"><rect width="12" height="12" fill="#9ec1ff"/></svg>\n';

// A script that asks for a file the example does not have as it runs,
// which is while the example compiles.
export const EARLY_MAIN = `import QtQuick
import "early.js" as Early

Rectangle {
    width: 200
    height: 80
    color: "#20242e"
    Text {
        color: "#e8eaf0"
        text: "asked " + Early.asked
    }
}
`;

export const EARLY_SCRIPT = `.pragma library
const request = new XMLHttpRequest();
request.open("GET", "early.json");
request.send();
var asked = true;
`;

// EARLY_MAIN with a module of the runtime's no other example imports, so
// a test can hold the compile while it waits for that module, before the
// example's files are given and its script runs.
export const GATED_MAIN = `import QtQuick
import QtQuick.Timeline
import "early.js" as Early

Rectangle {
    width: 200
    height: 80
    color: "#20242e"
    Timeline {
        startFrame: 0
        endFrame: 10
    }
    Text {
        color: "#e8eaf0"
        text: "asked " + Early.asked
    }
}
`;

// `fetch` reads a file the example has, from a file in a directory of its
// own (the address is beside that file), and one it does not have is not
// there.
export const FETCHED_MAIN = `import QtQuick
import "lib/load.js" as Load

Rectangle {
    width: 280
    height: 80
    color: "#20242e"
    property string has: "…"
    property string lacks: "…"
    Component.onCompleted: {
        Load.rows((text) => has = text);
        fetch("notes.json").then((r) => lacks = "read " + r.status, (e) => lacks = "failed");
    }
    Text {
        color: "#e8eaf0"
        text: has + " / " + lacks
    }
}
`;

export const FETCHED_SCRIPT = `.pragma library
function rows(done) {
    fetch("rows.json").then((r) => r.json()).then((j) => done(j.rows.length + " rows"));
}
`;

// A request for a file the example has is stopped by its signal as a
// request to a server is: one aborted before it was made, and one aborted
// after it was made but before it was answered.
export const ABORTED_MAIN = `import QtQuick

Text {
    color: "#e8eaf0"
    property string before: "…"
    property string after: "…"
    text: before + " / " + after
    Component.onCompleted: {
        const told = (name) => (e) => name === "before" ? before = e.name : after = e.name;
        fetch("rows.json", { signal: AbortSignal.abort() }).then((r) => before = "read " + r.status, told("before"));
        const user = new AbortController();
        fetch("rows.json", { signal: user.signal }).then((r) => after = "read " + r.status, told("after"));
        user.abort();
    }
}
`;

// What a request for a file the example has answers stays tied to its
// signal until it is read, as a server's does; and a request given an
// explicit null signal is not stopped by the one its Request had.
export const CANCELLED_MAIN = `import QtQuick

Text {
    color: "#e8eaf0"
    property string read: "…"
    property string kept: "…"
    property string later: "…"
    // Aborted on a timer, once the body has long been ready, then read.
    property var waited: new AbortController()
    property var held: null
    Timer {
        id: wait
        interval: 50
        onTriggered: { waited.abort(); held.text().then(() => later = "read", (e) => later = e.name); }
    }
    text: read + " / " + kept + " / " + later
    Component.onCompleted: {
        const user = new AbortController();
        fetch("rows.json", { signal: user.signal }).then((r) => { user.abort(); return r.text(); }).then(() => read = "read", (e) => read = e.name);
        fetch("rows.json", { signal: waited.signal }).then((r) => { held = r; wait.start(); });
        const asked = new Request(Qt.resolvedUrl("rows.json"), { signal: AbortSignal.abort() });
        fetch(asked, { signal: null }).then((r) => r.json()).then((j) => kept = j.rows.length + " rows", (e) => kept = e.name);
    }
}
`;

// A Timer a nonvisual object holds as a property's value has that object
// for its parent, as one declared among an item's children has the item.
export const HELD_TIMER_MAIN = `import QtQuick

Text {
    color: "#e8eaf0"
    QtObject {
        id: holder
        property Timer pulse: Timer {}
    }
    text: holder.pulse.parent === holder ? "held" : "parent " + holder.pulse.parent
}
`;

// A picture given as bytes (a site's files=): its Image loads it.
export const GIVEN_MAIN = `import QtQuick
import "parts"

Rectangle {
    width: 200
    height: 80
    color: "#20242e"
    Image {
        id: photo
        source: "photo.png"
    }
    Badge {
        x: 100
        label: photo.status === Image.Ready ? "shown " + photo.sourceSize.width + "x" + photo.sourceSize.height : "status " + photo.status
    }
}
`;

export const GIVEN_BADGE = `import QtQuick

Text {
    property string label
    color: "#e8eaf0"
    text: label
}
`;

// Pictures in a text's markup, by the addresses the example has for its own
// files: a drawing, which Qt makes 40 by 10 of, one given as bytes, and one
// that is not there.
export const MARKED_MAIN = `import QtQuick

Column {
    id: root
    readonly property string drawing: "<img src=\\"" + Qt.resolvedUrl("wide.svg") + "\\">"
    Text { id: rich; textFormat: Text.RichText; font.pixelSize: 8; text: root.drawing }
    Text { id: styled; textFormat: Text.StyledText; font.pixelSize: 8; text: root.drawing }
    TextEdit { id: edit; readOnly: true; textFormat: TextEdit.RichText; font.pixelSize: 8; text: root.drawing }
    Text { id: photo; textFormat: Text.RichText; font.pixelSize: 8; text: "<img src=\\"" + Qt.resolvedUrl("photo.png") + "\\">" }
    Text { textFormat: Text.RichText; text: "<img src=\\"" + Qt.resolvedUrl("none.svg") + "\\">" }
    Text { text: [rich, styled, edit, photo].map(item => item.implicitWidth).join(" ") + ", " + rich.implicitHeight + " high" }
}
`;
export const MARKED_DRAWING = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 10"><rect width="40" height="10" fill="#0000ff"/></svg>\n';

// Drawings of 40 by 20 whose lower half is red, and a part of each that is only
// that half: one made anew at the size Qt makes of it, and one the browser
// shows as it is, as that says its size. Each whole, and that part of it.
export const PARTS_MAIN = `import QtQuick

Column {
    id: root
    width: 120; height: 80
    function markup(name) { return "<img src=\\"" + Qt.resolvedUrl(name) + "\\">" }
    Repeater {
        model: ["shaped.svg", "shaped.svg#low", "said.svg", "said.svg#low"]
        Text {
            required property string modelData
            textFormat: Text.RichText
            font.pixelSize: 8
            text: root.markup(modelData)
        }
    }
}
`;
const parted = (says) => `<svg xmlns="http://www.w3.org/2000/svg" ${says}>
  <view id="low" viewBox="0 10 40 10"/>
  <rect width="40" height="20" fill="#0000ff"/>
  <rect y="10" width="40" height="10" fill="#ff0000"/>
</svg>
`;

// A model of a folder of the example's: the files it was given are what is
// in it, as the files of Qt's resources are what is in one of their folders.
// A folder the example does not have is not there, and one named like a
// picture is a folder, not a picture. Its pictures are at hand,
// so a delegate sized by its picture is that size as it is made, and its
// files have a time.
export const FOLDER_MAIN = `import QtQuick
import Qt.labs.folderlistmodel

Text {
    id: root
    property int placed: -1
    color: "#e8eaf0"
    FolderListModel { id: here; folder: Qt.resolvedUrl(".") }
    FolderListModel { id: inside; folder: Qt.resolvedUrl("pictures"); nameFilters: ["*.png"] }
    FolderListModel { id: absent; folder: Qt.resolvedUrl("absent") }
    function names(model) {
        const shown = [];
        for (let i = 0; i < model.count; i++) shown.push(model.get(i, "fileName") + (model.isFolder(i) ? "/" : ""));
        return model.status + ": " + shown.join(" ");
    }
    Image {
        id: first
        source: inside.count > 0 ? inside.get(0, "fileUrl") : ""
    }
    Repeater {
        model: inside
        Image {
            required property url fileUrl
            source: fileUrl
            width: sourceSize.width
            Component.onCompleted: root.placed = width
        }
    }
    readonly property bool dated: inside.count > 0 && inside.get(0, "fileModified").getTime() > 0
    text: [here, inside, absent].map(names).join(" | ") + " | " + (first.status === Image.Ready ? "shown " + first.sourceSize.width + "x" + first.sourceSize.height : "status " + first.status) + " | placed " + placed + " | dated " + dated
}
`;

// An example that reads more of its files as it goes on: each click makes a
// picture, and a text whose markup has it, that were not there before. The
// widths it says are what those read. Its script is what a test breaks.
export const GOING_MAIN = `import QtQuick
import Ljos.Models
import "going.js" as Going

Column {
    id: root
    property int round: 0
    Rectangle {
        width: 60; height: 30; color: "#205020"
        Text { text: Going.word }
        MouseArea { anchors.fill: parent; onClicked: root.round++ }
    }
    JsonListModel { id: rows; source: "going.json" }
    Image { id: here; source: "going.svg" }
    Image { source: "lacking.svg" }
    Repeater {
        id: more
        model: root.round
        Row {
            Image { id: drawn; source: "going.svg" }
            Text { id: marked; textFormat: Text.RichText; font.pixelSize: 8; text: "<img src=\\"" + Qt.resolvedUrl("going.svg") + "\\">" }
            Text { text: "then " + drawn.implicitWidth + " " + marked.implicitWidth }
        }
    }
    Text { text: "first " + here.implicitWidth + ", " + rows.count + " rows" }
}
`;
export const GOING_SCRIPT = "var word = 'go on';\n";
export const goingDrawing = (width) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 10"><rect width="${width}" height="10" fill="#0000ff"/></svg>\n`;
export const goingRows = (count) => `${JSON.stringify(Array.from({ length: count }, (_, i) => ({ name: `row ${i}` })))}\n`;

// The same with each thing that keeps what it read of a file by the file's
// address: what those a click makes say of the drawing, and of the shader.
export const READERS_MAIN = `import QtQuick
import QtQuick.VectorImage

Column {
    id: root
    property int round: 0
    Rectangle {
        width: 60; height: 30; color: "#205020"
        Text { text: "go on" }
        MouseArea { anchors.fill: parent; onClicked: root.round++ }
    }
    Repeater {
        model: root.round
        Row {
            Image { id: image; source: "going.svg" }
            BorderImage { id: border; source: "going.svg" }
            VectorImage { id: vector; source: "going.svg" }
            Text { id: marked; textFormat: Text.RichText; font.pixelSize: 8; text: "<img src=\\"" + Qt.resolvedUrl("going.svg") + "\\">" }
            ShaderEffect { id: effect; width: 10; height: 10; fragmentShader: "going.frag" }
            Text { text: "then " + [image, border, vector, marked].map((one) => one.implicitWidth).join(" ") + (effect.status === ShaderEffect.Error ? " refused" : effect.status === ShaderEffect.Compiled ? " compiled" : " waiting") }
        }
    }
}
`;
export const goingShader = (color) => `#version 300 es
precision mediump float;
out vec4 fragColor;
void main() { fragColor = ${color}; }
`;

// A 2 x 1 PNG.
export const PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGP4z8DAwPAfAAcAAf9+CLHQAAAAAElFTkSuQmCC"),
  (c) => c.charCodeAt(0),
);

const figure = (display, more = {}) => ({ v: 1, entry: "Main.qml", before: false, display, prerendered: false, ...more });
const qml = (name, code) => ({ name, code, lang: "qml" });

// Each example as the build writes its payload.
export const EXAMPLES = {
  neither: figure([qml("Main.qml", NEITHER + "\n")], { harness: "shell", harnessTemplate: SHELL_HARNESS, harnessFile: "Main.qml" }),
  chosen: figure([qml("Main.qml", CHOSEN_MAIN), qml("user/Shell.qml", CHOSEN_SHELL)]),
  reloaded: figure([qml("Main.qml", RELOADED), qml("user/Shell.qml", CHOSEN_SHELL)]),
  picture: figure([qml("Main.qml", PICTURE)]),
  read: figure([qml("Main.qml", READ), { name: "data.json", code: '{ "greeting": "hello" }\n', lang: "json" }]),
  percent: figure([qml("Main.qml", PERCENT)]),
  mixed: figure([qml("Main.qml", MIXED), { name: "my 100%.svg", code: SQUARE, lang: "svg" }]),
  early: figure([qml("Main.qml", EARLY_MAIN), { name: "early.js", code: EARLY_SCRIPT, lang: "js" }]),
  gated: figure([qml("Main.qml", GATED_MAIN), { name: "early.js", code: EARLY_SCRIPT, lang: "js" }]),
  fetched: figure([
    qml("Main.qml", FETCHED_MAIN),
    { name: "lib/load.js", code: FETCHED_SCRIPT, lang: "javascript" },
    { name: "lib/rows.json", code: '{ "rows": [1, 2, 3] }\n', lang: "json" },
  ]),
  aborted: figure([qml("Main.qml", ABORTED_MAIN), { name: "rows.json", code: '{ "rows": [1, 2, 3] }\n', lang: "json" }]),
  cancelled: figure([qml("Main.qml", CANCELLED_MAIN), { name: "rows.json", code: '{ "rows": [1, 2, 3] }\n', lang: "json" }]),
  heldTimer: figure([qml("Main.qml", HELD_TIMER_MAIN)]),
  given: figure([qml("Main.qml", GIVEN_MAIN), qml("parts/Badge.qml", GIVEN_BADGE)], { given: packGiven({ "photo.png": PNG }) }),
  marked: figure([qml("Main.qml", MARKED_MAIN), { name: "wide.svg", code: MARKED_DRAWING, lang: "svg" }], { given: packGiven({ "photo.png": PNG }) }),
  parts: figure([
    qml("Main.qml", PARTS_MAIN),
    { name: "shaped.svg", code: parted('viewBox="0 0 40 20"'), lang: "svg" },
    { name: "said.svg", code: parted('width="40" height="20"'), lang: "svg" },
  ]),
  going: figure([
    qml("Main.qml", GOING_MAIN),
    { name: "going.js", code: GOING_SCRIPT, lang: "js" },
    { name: "going.svg", code: goingDrawing(40), lang: "svg" },
    { name: "going.json", code: goingRows(2), lang: "json" },
  ]),
  readers: figure([
    qml("Main.qml", READERS_MAIN),
    { name: "going.svg", code: goingDrawing(40), lang: "svg" },
    { name: "going.frag", code: goingShader("vec4(1.0)"), lang: "glsl" },
  ]),
  folder: figure([qml("Main.qml", FOLDER_MAIN), { name: "notes.json", code: "[]\n", lang: "json" }], {
    given: packGiven({ "photo.png": PNG, "pictures/a.png": PNG, "pictures/b.txt": Uint8Array.of(98), "shots.png/c.png": PNG }),
  }),
};

// What may not be asked of the server: every file the examples name.
// `fetched`'s script is lib/load.js, by its directory too: the wasm
// kernel's own kernel/load.js is asked for as it starts.
export const NAMED = /(?:^|\/)(?:(?:shell|AppShell|Shell|Missing|Gone|Badge)\.qml|(?:logo|photo)\.png|(?:wide|none|shaped|said|going|lacking)\.svg|going\.(?:js(?:on)?|frag)|100%(?:25)?\.png|my(?: |%20)100%(?:25)?\.svg|(?:data|notes|early|rows)\.json|lib\/load\.js|pictures(?:\/(?:a\.png|b\.txt)?)?|shots\.png(?:\/(?:c\.png)?)?|absent\/?)$/;
