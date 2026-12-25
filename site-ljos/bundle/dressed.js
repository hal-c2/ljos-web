.pragma library
// What is drawn with Ljós's own controls, fetched with the shell's look
// for them (Site/ControlsLook.ljos) and made only once that is on the
// page: a control made first is painted in Ljos.Design's own blue, and
// again in the shell's accent once the look has come (#503). So it is
// asked for here, by whatever fetches such a part (the later.js files,
// live.js, DemoFrame), and a page that shows no control fetches none of it.

// The look's module is a singleton: asking for the one object puts it on.
// A look that did not come, or that broke as it was put on, takes nothing
// from the reader: the console says why, the part is drawn without it, and
// the next one asks again.
function look() {
    return import("./Site/ControlsLook.ljos").then(function (module) { module.default(); }).catch(function (error) {
        console.error("The shell's look for the controls is not on, so they are drawn in their own:", error);
    });
}

// How long a part that is there waits for a look that is not, in ms. The two
// are asked for together and share most of what they import, so a look later
// than this is held up, and a part drawn in the controls' own look is better
// than none; it takes the shell's when that comes. A kept shell is a part
// too, and is to be in before the head's watchdog shows the page without it.
var PATIENCE = 1500;

// A part's module, once the look is on, or has been waited for.
function dressed(part) {
    var worn = look();
    return Promise.resolve(part).then(function (module) {
        return new Promise(function (give) {
            var waited = globalThis.setTimeout(done, PATIENCE);
            function done() {
                globalThis.clearTimeout(waited);
                give(module);
            }
            worn.then(done);
        });
    });
}

// A Loader's source (a function that gives a module) likewise, the same
// function each time it is asked for, so a loader is not given a new one.
var wearing = new WeakMap();
function source(from) {
    if (typeof from !== "function")
        return from;
    if (!wearing.has(from))
        wearing.set(from, function () { return dressed(from()); });
    return wearing.get(from);
}
