// `import Ljos.Media`: QtMultimedia's types as they are, under Ljós's
// module name.
// Through the module `ljos-web/QtMultimedia` and not its file, so that it
// has what `import QtMultimedia` gives of the runtime's, its QML too;
// `?present` leaves out the stand-ins of Qt's types the runtime has not,
// which no Ljós name has.
export * from "ljos-web/QtMultimedia?present";
