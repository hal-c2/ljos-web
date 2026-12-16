// What the web has of Ljos.Controls.macOS.impl in code, beside its QML:
// `MacOSLook`, whose `scheme` is the MacOSScheme a control of the look draws
// with (ljos-ui's `ljos_styles::macos`, through `../../look.js`).
import { MacOSScheme, MacOSTheme } from "ljos-web/Ljos/Controls/macOS";
import { lookScope } from "../../look.js";

export const MacOSLook = lookScope("MacOSLook", {
  theme: () => MacOSTheme,
  Scheme: () => MacOSScheme,
  accent: "accent",
  surface: "windowBackground",
  onSurface: "label",
});
