.pragma library
// later.js as the desktop runs it (`mise run site:native`, host.js says
// how it stands in its place): Ljós on the desktop has no import() of a
// QML file yet, so each is its file's address, which a Loader makes as it
// is asked for all the same.
var orbit = Qt.resolvedUrl("Orbit.qml");
var watch = Qt.resolvedUrl("WatchDemo.qml");
var shader = Qt.resolvedUrl("Shader.qml");
var fieldGuide = Qt.resolvedUrl("FieldGuide.ljos");
var motion = Qt.resolvedUrl("Motion.ljos");
var lottie = Qt.resolvedUrl("Lottie.ljos");
var agent = Qt.resolvedUrl("AgentStage.ljos");
// The replay's card is ljos-web's alone (observing.js), so on the desktop
// there is none and the replay stays at its end result.
var inspectorSession = undefined;
