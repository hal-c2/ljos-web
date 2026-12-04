// `import QtQuick.Controls.Basic`: what the Basic style is in C++. Its
// controls are Qt's QML; its colours are these.
import { BASIC, colours, DARK_BASIC } from "../../Palette.ts";
import { themed } from "../../Templates/theme.js";
import { preferred } from "../attached.js";

// What a SplitView's handle says of itself is this module's in Qt, and what
// a program that imports the controls names it by.
export { SplitHandle } from "../../Templates/SplitView.js";
// And so is the menu a field of any style is asked for.
export { ContextMenu } from "../../Templates/ContextMenu.js";
// And the overlay: a style's dialog asks whether it is in it.
export { Overlay } from "../../Templates/Popup.js";

themed("QtQuick.Controls.Basic", {
  // The colours a palette nobody set has too, where Basic is the style or
  // none is (ljos-ui's, ljos_quick palette.rs); Basic's own in a dark scheme.
  palette: colours(BASIC.active, BASIC.disabled, DARK_BASIC),
});

preferred("QtQuick.Controls.Basic");
