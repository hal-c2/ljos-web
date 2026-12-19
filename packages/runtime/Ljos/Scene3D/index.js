// `import Ljos.Scene3D`: scenes in space, in Ljós's own API. ljos-ui's type
// table has QtQuick3D's types here as they are, and QtQuick3D.AssetUtils'
// RuntimeLoader beside them, so a file of Ljós's API and the compat pass's
// lowering of a Qt one both import them from here.
// Through the module `ljos-web/QtQuick3D` and not its file, so that it has
// what `import QtQuick3D` gives of the runtime's, its QML too; `?present`
// leaves out the stand-ins of Qt's types the runtime has not, which no Ljós
// name has.
export * from "ljos-web/QtQuick3D?present";
export { RuntimeLoader } from "ljos-web/QtQuick3D/AssetUtils?present";
// What ljos-ui's table names that the web's QtQuick3D has none of yet.
import { absent } from "../../object.ts";
export const BakedLightmap = /* @__PURE__ */ absent("Ljos.Scene3D", "BakedLightmap");
export const CubeMapTexture = /* @__PURE__ */ absent("Ljos.Scene3D", "CubeMapTexture");
export const DebugSettings = /* @__PURE__ */ absent("Ljos.Scene3D", "DebugSettings");
export const Lightmapper = /* @__PURE__ */ absent("Ljos.Scene3D", "Lightmapper");
export const LightmapperOutputWindow = /* @__PURE__ */ absent("Ljos.Scene3D", "LightmapperOutputWindow");
export const Loader3D = /* @__PURE__ */ absent("Ljos.Scene3D", "Loader3D");
export const PickResult = /* @__PURE__ */ absent("Ljos.Scene3D", "PickResult");
export const QuaternionAnimation = /* @__PURE__ */ absent("Ljos.Scene3D", "QuaternionAnimation");
export const RenderStats = /* @__PURE__ */ absent("Ljos.Scene3D", "RenderStats");
export const ResourceLoader = /* @__PURE__ */ absent("Ljos.Scene3D", "ResourceLoader");
export const SkyMaterial = /* @__PURE__ */ absent("Ljos.Scene3D", "SkyMaterial");
export const SpecularGlossyMaterial = /* @__PURE__ */ absent("Ljos.Scene3D", "SpecularGlossyMaterial");
