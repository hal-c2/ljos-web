import QtQuick

// A caption that gives its label's font under another name, and declares
// members of that font on the label itself.
Item {
    property alias face: label.font
    property alias shown: label
    Text { id: label; text: "x"; font.pixelSize: 22; font.underline: true }
}
