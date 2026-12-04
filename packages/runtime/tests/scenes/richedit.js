// Rich text in a TextEdit that shows it and is not edited, in the font of
// boxes: a letter is 8 pixels wide at 16, a bold one 10, a space 4.
//
// Item {
//     id: root; width: 400; height: 600
//     FontLoader { id: boxes; source: "/assets/boxes.ttf" }
//     FontLoader { id: bold; source: "/assets/boxes-bold.ttf" }
//     component Boxed: TextEdit {
//         font.family: boxes.name; font.pixelSize: 16; textFormat: TextEdit.RichText; readOnly: true
//     }
//     Boxed { id: rich; text: "<p>ab</p><p>cdef</p>" }
//     Boxed {
//         id: linked; y: 60; text: "go <a href=\"there\">there</a> or <a href=\"https://example.org/\">away</a>"
//         onLinkActivated: (link) => log.push("activated " + link)
//         onLinkHovered: (link) => log.push("hovered " + link)
//     }
//     Boxed { id: auto; y: 80; text: "<b>ab</b> cd"; textFormat: TextEdit.AutoText }
//     TextEdit { id: plain; y: 100; font.family: boxes.name; font.pixelSize: 16; text: "<b>ab</b>" }
//     Boxed {
//         id: headed; y: 120
//         text: "<html><head><style>p{line-height:30px;-qt-line-height-type:fixed}.big{font-weight:bold}" +
//             "a{color:#ff0000}</style></head><body><p>ab <span class=\"big\">cd</span> <a href=\"x\">ef</a></p>" +
//             "<p>gh</p></body></html>"
//     }
//     Boxed { id: one; y: 200; text: "<p>ab cd ef</p>" }
//     Boxed { id: two; y: 240; text: "<p>gh ij</p><p></p><p>kl</p>" }
//     Boxed { id: three; y: 320; text: "<p>a</p><p>&nbsp;</p><p>b<br> c</p>" }
//     ColumnLayout {
//         id: column; x: 200; width: 120; spacing: 0
//         Boxed { id: wrapped; Layout.fillWidth: true; wrapMode: TextEdit.WordWrap; text: "<p>one two three</p>" }
//         Rectangle { id: below; Layout.fillWidth: true; implicitHeight: 10 }
//     }
//     Boxed { id: listed; x: 200; y: 100; text: "<p>ab<br>cd</p><ul><li>x</li><li>y</li></ul>" }
//     Boxed {
//         id: still; x: 200; y: 200; selectByMouse: false; text: "<a href=\"here\">here</a> it is"
//         onLinkActivated: (link) => log.push("activated " + link)
//     }
//     Boxed { id: kept; x: 300; y: 240; text: "<p>a  b</p><pre>c  d\n  e\n\nf</pre><p>g</p>" }
//     Boxed { id: spaced; x: 340; y: 240; text: "<p>a  b</p><p style=\"white-space:pre\">c  d\n  e\n\nf</p><p>g</p>" }
//     Boxed { id: least; y: 420; text: "<p style=\"line-height:30px\">ab</p><p style=\"line-height:10px\">cd</p>" }
//     Boxed { id: share; y: 500; text: "<p style=\"line-height:150%\">ab<br>cd</p><p style=\"line-height:2\">ef</p>" }
//     Boxed {
//         id: atLeast; x: 100; y: 420
//         text: "<p style=\"line-height:30px;-qt-line-height-type:minimum\">ab<br>cd</p>" +
//             "<p style=\"line-height:8px;-qt-line-height-type:minimum\">ef<br>gh</p>"
//     }
//     Boxed {
//         id: apart; x: 100; y: 540
//         text: "<p style=\"line-height:6px;-qt-line-height-type:line-distance\">ab<br>cd</p>"
//     }
//     Boxed {
//         id: part; x: 200; y: 420
//         text: "<p style=\"line-height:150%;-qt-line-height-type:proportional\">ab<br>cd</p>"
//     }
//     Boxed { id: held; x: 300; y: 200; persistentSelection: true; text: "<p>ab cd</p>" }
//     component Told: Text { font.family: boxes.name; font.pixelSize: 16; textFormat: Text.RichText }
//     Told {
//         id: toldApart; x: 200; y: 500
//         text: "<p style=\"line-height:6px;-qt-line-height-type:line-distance\">ab<br>cd</p>"
//     }
//     Told { id: toldShare; x: 260; y: 500; text: "<p style=\"line-height:150%\">ab<br>cd</p>" }
//     Told { id: toldLeast; x: 320; y: 500; text: "<p style=\"line-height:30px\">ab<br>cd</p>" }
//     TextEdit {
//         id: turning; x: 300; y: 100; font.family: boxes.name; font.pixelSize: 16
//         readOnly: true; textFormat: TextEdit.AutoText; text: "ab"
//     }
// }
import { $object } from "ljos-web/object";
import { FontLoader, Item, Rectangle, Text, TextEdit } from "ljos-web/QtQuick";
import { ColumnLayout } from "ljos-web/QtQuick/Layouts";
import { make } from "../scene.js";

export const objects = { log: [] };

export default function RichEdit() {
  const { log } = objects;
  // The props are not copied: that would read the bindings among them.
  const named = (Type, name, props, children) =>
    make(Type, Object.defineProperty(props, "$self", { value: (objects[name] = $object()), enumerable: true }), children);
  const plainly = (name, props) => {
    Object.defineProperty(props, "font$family", { get: () => objects.boxes.name, enumerable: true });
    props.font$pixelSize = 16;
    return named(TextEdit, name, props);
  };
  const boxed = (name, props) => plainly(name, { textFormat: TextEdit.RichText, readOnly: true, ...props });
  const told = (name, props) => {
    Object.defineProperty(props, "font$family", { get: () => objects.boxes.name, enumerable: true });
    Object.assign(props, { font$pixelSize: 16, textFormat: Text.RichText });
    return named(Text, name, props);
  };
  const lines = (style, text) => `<p style="line-height:${style}">${text}</p>`;
  return make(Item, { $self: (objects.root = $object()), width: 400, height: 600 }, () => [
    named(FontLoader, "boxes", { source: "/assets/boxes.ttf" }),
    named(FontLoader, "bold", { source: "/assets/boxes-bold.ttf" }),
    boxed("rich", { text: "<p>ab</p><p>cdef</p>" }),
    boxed("linked", {
      y: 60,
      text: 'go <a href="there">there</a> or <a href="https://example.org/">away</a>',
      onLinkActivated: (link) => log.push(`activated ${link}`),
      onLinkHovered: (link) => log.push(`hovered ${link}`),
    }),
    boxed("auto", { y: 80, text: "<b>ab</b> cd", textFormat: TextEdit.AutoText }),
    plainly("plain", { y: 100, text: "<b>ab</b>" }),
    boxed("headed", {
      y: 120,
      text:
        "<html><head><style>p{line-height:30px;-qt-line-height-type:fixed}.big{font-weight:bold}" +
        'a{color:#ff0000}</style></head><body><p>ab <span class="big">cd</span> <a href="x">ef</a></p>' +
        "<p>gh</p></body></html>",
    }),
    boxed("one", { y: 200, text: "<p>ab cd ef</p>" }),
    boxed("two", { y: 240, text: "<p>gh ij</p><p></p><p>kl</p>" }),
    boxed("three", { y: 320, text: "<p>a</p><p>&nbsp;</p><p>b<br> c</p>" }),
    named(ColumnLayout, "column", { x: 200, width: 120, spacing: 0 }, () => [
      boxed("wrapped", { Layout$fillWidth: true, wrapMode: TextEdit.WordWrap, text: "<p>one two three</p>" }),
      named(Rectangle, "below", { Layout$fillWidth: true, implicitHeight: 10 }),
    ]),
    boxed("listed", { x: 200, y: 100, text: "<p>ab<br>cd</p><ul><li>x</li><li>y</li></ul>" }),
    boxed("still", {
      x: 200,
      y: 200,
      selectByMouse: false,
      text: '<a href="here">here</a> it is',
      onLinkActivated: (link) => log.push(`activated ${link}`),
    }),
    boxed("kept", { x: 300, y: 240, text: "<p>a  b</p><pre>c  d\n  e\n\nf</pre><p>g</p>" }),
    boxed("spaced", { x: 340, y: 240, text: '<p>a  b</p><p style="white-space:pre">c  d\n  e\n\nf</p><p>g</p>' }),
    boxed("least", { y: 420, text: lines("30px", "ab") + lines("10px", "cd") }),
    boxed("share", { y: 500, text: lines("150%", "ab<br>cd") + lines("2", "ef") }),
    boxed("atLeast", {
      x: 100,
      y: 420,
      text:
        lines("30px;-qt-line-height-type:minimum", "ab<br>cd") +
        lines("8px;-qt-line-height-type:minimum", "ef<br>gh"),
    }),
    boxed("apart", { x: 100, y: 540, text: lines("6px;-qt-line-height-type:line-distance", "ab<br>cd") }),
    boxed("part", { x: 200, y: 420, text: lines("150%;-qt-line-height-type:proportional", "ab<br>cd") }),
    boxed("held", { x: 300, y: 200, persistentSelection: true, text: "<p>ab cd</p>" }),
    told("toldApart", { x: 200, y: 500, text: lines("6px;-qt-line-height-type:line-distance", "ab<br>cd") }),
    told("toldShare", { x: 260, y: 500, text: lines("150%", "ab<br>cd") }),
    told("toldLeast", { x: 320, y: 500, text: lines("30px", "ab<br>cd") }),
    plainly("turning", { x: 300, y: 100, readOnly: true, textFormat: TextEdit.AutoText, text: "ab" }),
  ]);
}
