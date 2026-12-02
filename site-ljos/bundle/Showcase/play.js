.pragma library
// The world Snail Post runs: ljos-play's example, which the build places
// in play/snail-post/ from the commit site-ljos/ljos-play.sha pins
// (scripts/ljos-play-dir.mjs), its engine in LjosPlay/. It is not in this
// repository, so no committed file names it: it comes as an import made
// when SnailPostDemo asks for it, and `ljos check` of a checkout not yet
// built checks everything else as it is.

function snailPost() { return import("./play/snail-post/Main.qml"); }
