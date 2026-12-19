// `import Ljos.Lottie`: Qt.labs.lottieqt's LottieAnimation as it is, under
// Ljós's module name.
// Through the module `ljos-web/Qt/labs/lottieqt` and not its file, so that
// it has what `import Qt.labs.lottieqt` gives of the runtime's, its QML too;
// `?present` leaves out the stand-ins of Qt's types the runtime has not,
// which no Ljós name has.
export * from "ljos-web/Qt/labs/lottieqt?present";
