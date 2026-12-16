.pragma library
// The shell a reader picked for this site, kept as their scheme is
// (scheme.js), and what a shell needs of the page around it: when the
// page has been taken over, and how long that took. The shells' source,
// and a shell the reader wrote, are the editors' (sources.js).
//
// The build prerenders every page in the default shell only: a page
// written in each of three would be three times the HTML for what the
// reader sees one of. So the shell kept is applied once the page has
// hydrated (`whenHydrated`), never while it is being taken over, which
// would be a page other than the one the build wrote.
var key = "ljos.dev:shell";
var names = ["elegant", "cyberpunk", "workbench", "desktop"];

// What a shell was called before, to the name it has now: a reader who
// picked it then keeps it.
var renamed = { marketing: "elegant" };

// The shell kept, or "" where none is or can be, as in the build.
function picked() {
    try {
        var kept = globalThis.localStorage && globalThis.localStorage.getItem(key);
        if (renamed[kept])
            kept = renamed[kept];
        return names.indexOf(kept) >= 0 ? kept : "";
    } catch (error) {
        return "";
    }
}

// The shell the page is made in: the kept one where the page is made
// afresh rather than taken over (the head held it back unseen for that
// shell, `data-ljos-fresh`, so the page as written was never what the
// reader would see, and is made once, in the shell they see), else
// Elegant, the one every page is written in, as in the build. Asked
// once, so all that start from it agree.
var began = "";
function startsIn() {
    if (!began)
        began = beginsIn();
    return began;
}
function beginsIn() {
    var document = globalThis.document;
    var app = document && document.getElementById("app");
    var agent = globalThis.navigator ? String(globalThis.navigator.userAgent) : "";
    if (!app || agent === "" || agent.indexOf("ljos-web prerender") >= 0 || app.querySelector("[data-hk]") || late())
        return "elegant";
    return picked() || "elegant";
}

// Says the page made afresh is made (`startsIn`): the page as written,
// which the runtime keeps over it until then, is taken away.
function madeFresh() {
    var document = globalThis.document;
    if (document && document.documentElement)
        delete document.documentElement.dataset.ljosFresh;
}

// Keeps the reader's pick; a browser that keeps nothing (storage off)
// still shows it on this page.
function keep(name) {
    dress(name);
    try {
        if (globalThis.localStorage)
            globalThis.localStorage.setItem(key, name);
    } catch (error) {
    }
}

// Calls `then(ms)` once the page has been taken over (the runtime says
// so on `#app`, `data-ljos-hydrated`), with the time since the page was
// asked for; at once on a page that is mounted rather than hydrated,
// and never in the build. The attribute is watched, not polled.
function whenHydrated(then) {
    var document = globalThis.document;
    var app = document && document.getElementById("app");
    var agent = globalThis.navigator ? String(globalThis.navigator.userAgent) : "";
    if (!app || agent === "" || agent.indexOf("ljos-web prerender") >= 0)
        return;
    var now = function () {
        return globalThis.performance ? Math.round(globalThis.performance.now()) : 0;
    };
    var done = function () {
        return app.getAttribute("data-ljos-hydrated") === "true" || !app.querySelector("[data-hk]");
    };
    if (done()) {
        Promise.resolve().then(function () {
            then(now());
        });
        return;
    }
    var watching = new globalThis.MutationObserver(function () {
        if (app.getAttribute("data-ljos-hydrated") !== "true")
            return;
        watching.disconnect();
        then(now());
    });
    watching.observe(app, { attributes: true, attributeFilter: ["data-ljos-hydrated"] });
}

// How many objects the item `root` holds, itself and what it has made:
// its children and its other declared objects (`resources`), all the way
// down. Counted when it is asked, never on a timer.
function alive(root) {
    var count = 0;
    var seen = new Set();
    var stack = [root];
    while (stack.length > 0) {
        var object = stack.pop();
        if (!object || seen.has(object))
            continue;
        seen.add(object);
        count++;
        var kids = object.children;
        if (kids)
            for (var i = 0; i < kids.length; i++)
                stack.push(kids[i]);
        var held = object.resources;
        if (held)
            for (var j = 0; j < held.length; j++)
                stack.push(held[j]);
    }
    return count;
}

// Swaps the shell (`change()`, which sets what the loader shows) as one
// view transition where the browser has them: the old shell's picture
// gives way to the new one's, which the page's styles move (assets/
// head.html: `kind` "rich", a rise and a scale; "glitch", Cyberpunk's
// slices and jitter; "calm", for reduced motion, a crossfade).
// The transition is let go when `arrived` says the new shell is in,
// and in any case after a second, so a shell that never comes does not
// hold the page still; at once if `change()` answers false, having
// changed nothing. Answers false where there are none, for the shell
// to fade itself in instead.
function swap(change, kind, arrived) {
    var document = globalThis.document;
    var root = document && document.documentElement;
    if (!root || typeof document.startViewTransition !== "function") {
        change();
        return false;
    }
    root.dataset.ljosSwap = kind;
    var transition = document.startViewTransition(function () {
        if (change() === false)
            return undefined;
        return new Promise(function (done) {
            var waited = globalThis.setTimeout(done, 1000);
            arrived(function () {
                var go = function () {
                    globalThis.clearTimeout(waited);
                    done();
                };
                if (dressed)
                    dressed.then(go);
                else
                    go();
            });
        });
    });
    transition.finished.then(function () {
        delete root.dataset.ljosSwap;
    }, function () {
        delete root.dataset.ljosSwap;
    });
    return true;
}

// Shown once the kept shell is in: the page the head script held back
// (assets/head.html) fades in, the shell it was waiting for in place.
// Not once the watchdog has shown it: it would fade in a second time.
function shown() {
    var document = globalThis.document;
    if (document && document.documentElement && !late()) {
        document.documentElement.dataset.ljosShellShown = "";
        unhold();
    }
}

// Calls `then()` once the browser has drawn the next frame: work that
// would hold that frame back (what is below the page's first screen,
// Running.ljos `waiting`) comes after the shell is seen. Where nothing
// is drawn (a build, a page with no window) it is called at once.
function whenDrawn(then) {
    if (!globalThis.requestAnimationFrame || !globalThis.setTimeout || !globalThis.document || globalThis.document.hidden) {
        then();
        return;
    }
    // A frame's callbacks run before it is drawn; a task they set going
    // runs after.
    globalThis.requestAnimationFrame(function () {
        globalThis.setTimeout(then, 0);
    });
}

// Whether the head's watchdog (assets/head.html) has shown the page
// already, the kept shell not yet in: it says so on the root,
// `data-ljos-shell-late`, on its timer or as its fade starts. A page
// busy for longer than the watchdog waits (a slow machine making it)
// hears neither until it is done, while its fade, which the browser
// runs, has shown the page all along: so it is late too once that fade
// shows any of the page, and says so for the head.
function late() {
    var document = globalThis.document;
    var root = document && document.documentElement;
    if (!root)
        return false;
    if ("ljosShellLate" in root.dataset)
        return true;
    if (!("ljosShell" in root.dataset) || "ljosShellShown" in root.dataset)
        return false;
    var app = document.getElementById("app");
    if (!app || !globalThis.getComputedStyle || Number(globalThis.getComputedStyle(app).opacity) === 0)
        return false;
    root.dataset.ljosShellLate = "";
    // Shown, so no longer held: a page still being made afresh is
    // covered by the page as written (site.js).
    if ("ljosFresh" in root.dataset)
        root.dataset.ljosFresh = "";
    return true;
}

// Calls `then()` once, if the watchdog shows the page before `shown`
// has: the attribute is watched, not polled.
function whenLate(then) {
    var document = globalThis.document;
    var root = document && document.documentElement;
    if (!root || !globalThis.MutationObserver)
        return;
    var watching = new globalThis.MutationObserver(function () {
        if ("ljosShellShown" in root.dataset) {
            watching.disconnect();
        } else if ("ljosShellLate" in root.dataset) {
            watching.disconnect();
            then();
        }
    });
    watching.observe(root, { attributes: true, attributeFilter: ["data-ljos-shell-late", "data-ljos-shell-shown"] });
}

// Back and forward through the reader's own history, as the browser's
// buttons are: a shell's toolbar has them too (Shells/Desktop.ljos).
function back() {
    try {
        globalThis.history.back();
    } catch (error) {
    }
}
function forward() {
    try {
        globalThis.history.forward();
    } catch (error) {
    }
}

// Which shell frames the page, on its root (`data-ljos-shell-showing`).
// While the head holds the page back for the kept shell (its
// `data-ljos-shell`), one framing it on the way is not what the reader
// will see: it is said once the page is shown (`held`), and until then
// the ground keeps the kept shell's colours (the build's `looks`).
var held = "";
function showing(name) {
    var document = globalThis.document;
    var root = document && document.documentElement;
    dress(name);
    if (!root || !name)
        return;
    var kept = root.dataset.ljosShell;
    if (kept && kept !== name && !("ljosShellShown" in root.dataset) && !late()) {
        if (!held)
            whenLate(unhold);
        held = name;
        return;
    }
    held = "";
    root.dataset.ljosShellShowing = name;
}
function unhold() {
    var document = globalThis.document;
    if (held && document && document.documentElement)
        document.documentElement.dataset.ljosShellShowing = held;
    held = "";
}

// The other shells' colours (the build's `looks`, which the head names
// in `meta[name="ljos-looks"]`) asked for as a stylesheet once a shell
// other than the default is kept or shown; `dressed` is their arrival,
// which a swap waits for as it waits for the shell. A stylesheet that
// failed to come is dropped and asked for once more; one that fails
// again is asked for at the next shell picked.
var dressed = null;
var askedAgain = false;
function dress(name) {
    var document = globalThis.document;
    if (!document || !document.head || !name || name === "elegant")
        return;
    var sheet = document.getElementById("ljos-looks");
    if (sheet) {
        if (!dressed)
            dressed = come(sheet, name);
        return;
    }
    var named = document.querySelector('meta[name="ljos-looks"]');
    if (!named)
        return;
    sheet = document.createElement("link");
    sheet.id = "ljos-looks";
    sheet.rel = "stylesheet";
    sheet.href = named.content;
    dressed = come(sheet, name);
    document.head.appendChild(sheet);
}

// Calls `then()` once the colours asked for (`dress`) have come, or at
// once if none are on their way: a page made afresh in the kept shell
// is shown in them, as a swap into it is.
function whenDressed(then) {
    if (dressed)
        dressed.then(then);
    else
        then();
}

// When `sheet` has come, or failed to and been asked for again. One the
// head asked for may have come already: its rules are then there.
function come(sheet, name) {
    if (sheet.sheet)
        return Promise.resolve();
    return new Promise(function (done) {
        sheet.addEventListener("load", function () {
            done();
        });
        sheet.addEventListener("error", function () {
            sheet.remove();
            dressed = null;
            if (askedAgain) {
                done();
                return;
            }
            askedAgain = true;
            dress(name);
            if (dressed)
                dressed.then(done);
            else
                done();
        });
    });
}

// The page loaded again: every demo as it first ran.
function reload() {
    if (globalThis.location)
        globalThis.location.reload();
}
