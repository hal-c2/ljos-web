.pragma library
// The live demos, each imported once a frame asks for one
// (Site/DemoFrame.ljos's `source`). They are not in this directory's
// qmldir: a module brings every type it lists into each page that
// imports it, and what these draw with (the 3D scene's renderer, a
// shader's) would then be in the files every page loads first.

function orbit() { return import("./Orbit.ljos"); }
function watch() { return import("./WatchDemo.ljos"); }
function shader() { return import("./Shader.ljos"); }
function fieldGuide() { return import("./FieldGuide.ljos"); }
function motion() { return import("./Motion.ljos"); }
function lottie() { return import("./Lottie.ljos"); }
function agent() { return import("./AgentStage.ljos"); }
// What the replay asks the card through. By its path, as the Observer is
// (observing.js): its types are ljos-web's alone.
function inspectorSession() { return import("ljos-web/observer/InspectorSession.qml"); }
