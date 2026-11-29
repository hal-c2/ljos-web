pragma Singleton
import QtQuick

// What stands in for Ljós's own palette here: its roles by the same names,
// each a colour a test can tell apart for each scheme and contrast.
QtObject {
    property bool dark: false
    property bool highContrast: false
    readonly property color text: dark ? (highContrast ? "#ffffff" : "#eeeeee") : (highContrast ? "#000000" : "#123456")
    readonly property color accent: "#3366cc"

    // The rest of Ljós's roles, so that what reads them (the Observer) has
    // a colour for each: greys a test need not tell apart.
    readonly property color canvas: "#808080"
    readonly property color surface: "#838383"
    readonly property color surfaceRaised: "#868686"
    readonly property color surfaceHover: "#898989"
    readonly property color surfacePressed: "#8c8c8c"
    readonly property color surfaceSelected: "#8f8f8f"
    readonly property color separator: "#929292"
    readonly property color border: "#959595"
    readonly property color borderStrong: "#989898"
    readonly property color focusRing: "#9b9b9b"
    readonly property color accentHover: "#9e9e9e"
    readonly property color accentPressed: "#a1a1a1"
    readonly property color textOnAccent: "#a4a4a4"
    readonly property color textMuted: "#a7a7a7"
    readonly property color textDisabled: "#aaaaaa"
    readonly property color link: "#adadad"
    readonly property color danger: "#b0b0b0"
    readonly property color textOnDanger: "#b3b3b3"
    readonly property color warning: "#b6b6b6"
    readonly property color textOnWarning: "#b9b9b9"
    readonly property color success: "#bcbcbc"
    readonly property color textOnSuccess: "#bfbfbf"
    readonly property color info: "#c2c2c2"
    readonly property color textOnInfo: "#c5c5c5"
    readonly property color scrim: "#c8c8c8"
    readonly property color shadow: "#cbcbcb"
}
