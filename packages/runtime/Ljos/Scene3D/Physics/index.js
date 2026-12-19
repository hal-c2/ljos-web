// `import Ljos.Scene3D.Physics`: QtQuick3D.Physics' types as they are.
// Through the module `ljos-web/QtQuick3D/Physics` and not its file, so that
// it has what `import QtQuick3D.Physics` gives of the runtime's, its QML
// too; `?present` leaves out the stand-ins of Qt's types the runtime has
// not, which no Ljós name has.
export * from "ljos-web/QtQuick3D/Physics?present";
// The joints, which the web's physics has none of yet.
import { absent } from "../../../object.ts";
export const DistanceJoint = /* @__PURE__ */ absent("Ljos.Scene3D.Physics", "DistanceJoint");
export const FixedJoint = /* @__PURE__ */ absent("Ljos.Scene3D.Physics", "FixedJoint");
export const PhysicsJoint = /* @__PURE__ */ absent("Ljos.Scene3D.Physics", "PhysicsJoint");
export const PrismaticJoint = /* @__PURE__ */ absent("Ljos.Scene3D.Physics", "PrismaticJoint");
export const RevoluteJoint = /* @__PURE__ */ absent("Ljos.Scene3D.Physics", "RevoluteJoint");
export const SphericalJoint = /* @__PURE__ */ absent("Ljos.Scene3D.Physics", "SphericalJoint");
