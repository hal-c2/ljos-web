// `import Ljos.Platform.Menus`: the system's own menus (Qt.labs.platform's
// natively). A page has none of the system's menus to put anything in, so
// each says where it is used that it is not in ljos-web yet; `Ljos.Controls`'
// menus are drawn in the page.
import { absent } from "../../../object.ts";
export const Menu = /* @__PURE__ */ absent("Ljos.Platform.Menus", "Menu");
export const MenuBar = /* @__PURE__ */ absent("Ljos.Platform.Menus", "MenuBar");
export const MenuItem = /* @__PURE__ */ absent("Ljos.Platform.Menus", "MenuItem");
export const MenuSeparator = /* @__PURE__ */ absent("Ljos.Platform.Menus", "MenuSeparator");
