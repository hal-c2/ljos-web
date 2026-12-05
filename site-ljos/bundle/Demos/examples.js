.pragma library
// The apps the pro demos run: ljos-ui's own examples, which the build
// places in Cockpit/ and Watch/ from the commit site-ljos/ljos-ui.sha
// pins (scripts/ljos-ui-dir.mjs, pro.json). They are not in this
// repository, so no committed file names their types: each comes as an
// import made when its frame asks for it, and `ljos check` of a checkout
// not yet built checks everything else as it is.

function cockpit() { return import("./Cockpit/Main.ljos"); }
function watch() { return import("./Watch/Main.ljos"); }
// The watch in 3D, WatchDemo's right half.
function watchScene() { return import("./Watch/WatchScene.qml"); }
