// `import Ljos.Scene3D.Physics`: QtQuick3D.Physics' types as they are.
// Through the module `ljos-web/QtQuick3D/Physics` and not its file, so that
// it has what `import QtQuick3D.Physics` gives of the runtime's, its QML
// too; `?present` leaves out the stand-ins of Qt's types the runtime has
// not, which no Ljós name has.
export * from "ljos-web/QtQuick3D/Physics?present";
