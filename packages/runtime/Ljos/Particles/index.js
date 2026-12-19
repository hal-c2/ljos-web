// `import Ljos.Particles`: the QtQuick.Particles types ljos-ui's type table
// gives Ljós's module, and only those (no `Gravity`, no `TrailEmitter`); the
// two the web has none of yet say so where one is used.
import { absent } from "../../object.ts";

export {
  Age,
  AngleDirection,
  EllipseShape,
  Emitter,
  ImageParticle,
  MaskShape,
  ParticleAffector,
  ParticlePainter,
  ParticleSystem,
  PointDirection,
  TargetDirection,
  Wander,
} from "ljos-web/QtQuick/Particles?present";
export const NullVector = /* @__PURE__ */ absent("Ljos.Particles", "NullVector");
export const ParticleExtruder = /* @__PURE__ */ absent("Ljos.Particles", "ParticleExtruder");
