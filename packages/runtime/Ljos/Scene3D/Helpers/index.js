// `import Ljos.Scene3D.Helpers`: QtQuick3D.Helpers' types as they are.
// Through the module `ljos-web/QtQuick3D/Helpers` and not its file, so that
// it has what `import QtQuick3D.Helpers` gives of the runtime's, its QML
// too; `?present` leaves out the stand-ins of Qt's types the runtime has
// not. Those of them ljos-ui's type table gives Ljós's module are here,
// saying so where one is used.
import { absent } from "../../../object.ts";

export * from "ljos-web/QtQuick3D/Helpers?present";
export const CapsuleGeometry = /* @__PURE__ */ absent("Ljos.Scene3D.Helpers", "CapsuleGeometry");
export const ExtrudedTextGeometry = /* @__PURE__ */ absent("Ljos.Scene3D.Helpers", "ExtrudedTextGeometry");
export const HeightFieldGeometry = /* @__PURE__ */ absent("Ljos.Scene3D.Helpers", "HeightFieldGeometry");
export const InfiniteGrid = /* @__PURE__ */ absent("Ljos.Scene3D.Helpers", "InfiniteGrid");
