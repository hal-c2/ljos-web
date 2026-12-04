.pragma library
// A page's part in a module of its own, chosen by the address: a page
// made at its route waits for it before it is written.
function deep() { return import("./Deep.qml"); }
deep.awaited = true;
