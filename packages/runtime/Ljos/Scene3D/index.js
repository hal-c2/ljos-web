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
