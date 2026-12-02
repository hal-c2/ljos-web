.pragma library
// Whether the site this page came from is still the one the server has.
// Every deploy replaces the site whole, and the hashed chunks a page
// asks for as the reader goes to another page with it: a tab opened
// before a deploy asks for chunks that are no longer there, and asking
// again asks for the same missing file, so it never comes. The
// build names itself in every page's head (scripts/build.mjs,
// `ljos-build`); a page that could not be fetched asks the server for
// the page at its address and, when that names another build, the
// reader's tab is behind and is reloaded, which brings the new site on
// the route the reader went to.

// Where it is kept that this tab was reloaded for a build, so a server
// that keeps naming one build while serving chunks of another (a deploy
// half done, a cache in between) reloads the tab once, not over and
// over: after that, it reloads when the reader presses Try again.
var key = "ljos.dev:reloaded-for";

function named(html) {
    var found = /<meta name="ljos-build" content="([^"]*)">/.exec(html);
    return found ? found[1] : "";
}

// The build this page came from, or "" where it names none: the desktop,
// which has no server, and a build made before builds were named.
function ours() {
    var doc = globalThis.document;
    if (!doc || typeof doc.querySelector !== "function")
        return "";
    var meta = doc.querySelector('meta[name="ljos-build"]');
    return meta ? meta.getAttribute("content") || "" : "";
}

// The build the server has now, or "" where it cannot be told: no
// connection, or a page that names none.
function theirs() {
    var fetching = globalThis.fetch;
    var location = globalThis.location;
    if (typeof fetching !== "function" || !location)
        return Promise.resolve("");
    return fetching(location.href, { cache: "no-store" })
        .then(function (answer) { return answer.ok ? answer.text() : ""; })
        .then(named, function () { return ""; });
}

// The build the server has now when it is not this page's, else "".
function newer() {
    var mine = ours();
    if (mine === "")
        return Promise.resolve("");
    return theirs().then(function (now) { return now !== mine ? now : ""; });
}

// Reloads the page when it is behind the server; true when it does, so
// the caller does not also ask again. Of itself, once for each build the
// server names; `asked` (the reader pressed Try again) reloads whenever
// the page is behind, as a reader's press cannot go round in a loop.
function reloadIfStale(asked) {
    return newer().then(function (now) {
        if (now === "")
            return false;
        try {
            var storage = globalThis.sessionStorage;
            if (!asked && (!storage || storage.getItem(key) === now))
                return false;
            if (storage)
                storage.setItem(key, now);
        } catch (error) {
            // A tab that keeps nothing cannot tell it reloaded already,
            // so it does not risk reloading over and over of itself.
            if (!asked)
                return false;
        }
        globalThis.location.reload();
        return true;
    }, function () { return false; });
}
