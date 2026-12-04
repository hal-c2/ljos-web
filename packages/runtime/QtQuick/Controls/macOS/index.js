// `import QtQuick.Controls.macOS`: what Ljós's macOS style is in C++. Qt
// ships its macOS style only on macOS, drawn by the platform; Ljós has it
// everywhere (ljos-ui's `crates/ljos_controls/qml/QtQuick/Controls/macOS`):
// it draws `Button` itself and takes every other control from Basic, where
// Qt falls back to Fusion for the controls its style does not support. Its
// colours are Basic's, as ljos-ui gives a style other than Fusion.
//
// `icon.name` names an SF Symbol here, which no browser has, so a name
// shows nothing and `icon.source` is shown instead, as in every style.
import { BASIC, colours, DARK_BASIC } from "../../Palette.ts";
import { themed } from "../../Templates/theme.js";
import { preferred } from "../attached.js";

// What Basic's module has of C++ that a program may name through this one,
// whose qmldir imports Basic for the controls it does not draw.
export { SplitHandle } from "../../Templates/SplitView.js";
export { ContextMenu } from "../../Templates/ContextMenu.js";
export { Overlay } from "../../Templates/Popup.js";

themed("QtQuick.Controls.macOS", {
  palette: colours(BASIC.active, BASIC.disabled, DARK_BASIC),
});

preferred("QtQuick.Controls.macOS");
