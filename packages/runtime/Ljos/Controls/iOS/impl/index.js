// What the web has of Ljos.Controls.iOS.impl in code, beside its QML:
// `IOSLook`, whose `scheme` is the IOSScheme a control of the look draws
// with (ljos-ui's `ljos_styles::ios`, through `../../look.js`).
import { IOSScheme, IOSTheme } from "ljos-web/Ljos/Controls/iOS";
import { lookScope } from "../../look.js";

export const IOSLook = lookScope("IOSLook", {
  theme: () => IOSTheme,
  Scheme: () => IOSScheme,
  accent: "tint",
  surface: "systemGroupedBackground",
  onSurface: "label",
});
