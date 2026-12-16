// What the web has of Ljos.Controls.Windows.impl in code, beside its QML:
// `WindowsLook`, whose `scheme` is the WindowsScheme a control of the look draws
// with (ljos-ui's `ljos_styles::windows`, through `../../look.js`).
import { WindowsScheme, WindowsTheme } from "ljos-web/Ljos/Controls/Windows";
import { lookScope } from "../../look.js";

export const WindowsLook = lookScope("WindowsLook", {
  theme: () => WindowsTheme,
  Scheme: () => WindowsScheme,
  accent: "highlight",
  surface: "window",
  onSurface: "windowText",
});
