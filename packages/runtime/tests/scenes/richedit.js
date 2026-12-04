// Rich text in a TextEdit that shows it and is not edited, in the font of
// boxes: a letter is 8 pixels wide at 16, a bold one 10, a space 4.
//
// Item {
//     id: root; width: 400; height: 400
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
// }
import { $object } from "ljos-web/object";
import { FontLoader, Item, Rectangle, TextEdit } from "ljos-web/QtQuick";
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
  return make(Item, { $self: (objects.root = $object()), width: 400, height: 400 }, () => [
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
  ]);
}
