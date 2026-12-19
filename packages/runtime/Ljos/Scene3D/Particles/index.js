// `import Ljos.Scene3D.Particles`: QtQuick3D.Particles3D's types as they are.
// Through the module `ljos-web/QtQuick3D/Particles3D` and not its file, so
// that it has what `import QtQuick3D.Particles3D` gives of the runtime's,
// its QML too; `?present` leaves out the stand-ins of Qt's types the runtime
// has not, which no Ljós name has.
export * from "ljos-web/QtQuick3D/Particles3D?present";
// What ljos-ui's table names that the web's Particles3D has none of yet.
import { absent } from "../../../object.ts";
export const ParticleSystem3DLogging = /* @__PURE__ */ absent("Ljos.Scene3D.Particles", "ParticleSystem3DLogging");
export const ParticleTable = /* @__PURE__ */ absent("Ljos.Scene3D.Particles", "ParticleTable");
