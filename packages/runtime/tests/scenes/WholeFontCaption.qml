import QtQuick

// A caption whose type binds members of its font: what is given the
// caption whole is all of the font, those members too.
Item {
    property real fontSize: 14
    property font font
    font.pixelSize: fontSize
    font.underline: true
}
