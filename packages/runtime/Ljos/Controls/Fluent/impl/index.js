// What the web has of Ljos.Controls.Fluent.impl in code, beside its QML:
// `FluentLook`, whose `scheme` is the FluentScheme a control of the look draws
// with (ljos-ui's `ljos_styles::fluent`, through `../../look.js`).
import { FluentScheme, FluentTheme } from "ljos-web/Ljos/Controls/Fluent";
import { lookScope } from "../../look.js";

export const FluentLook = lookScope("FluentLook", {
  theme: () => FluentTheme,
  Scheme: () => FluentScheme,
  accent: "accent",
  surface: "solidBase",
  onSurface: "textPrimary",
});
