.pragma library
.import "../dressed.js" as Dress
// The shells a reader picks, each a module of its own that comes the
// first time it is picked: every page is written in Elegant, and a
// page's first load carries only that one (tests/payload.spec.js).
// Each is one function, the same each time it is asked for, so the
// loader is not given a new source on every read. The two drawn with
// Ljós's own controls come with the look for them on (dressed.js).

function cyberpunk() {
    return import("./Cyberpunk.ljos");
}

function workbench() {
    return Dress.dressed(import("./Workbench.ljos"));
}

function desktop() {
    return Dress.dressed(import("./Desktop.ljos"));
}
