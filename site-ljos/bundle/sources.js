.pragma library
.import "host.js" as Host
// The source the site shows of itself, as data the build wrote beside the
// pages (scripts/build.mjs): each shell's source, and the files each page is
// made of; and a shell the reader wrote from one, compiled. Only the
// panels that show them import this (Site/ShellSource, LiveSource and
// PageSource, each its own module), so no page's first load carries even
// the asking.

// The source of each shell the site ships, `{ Elegant: { text, rich } … }`,
// written by the build beside the pages (scripts/build.mjs), at the
// site's `base`. Fetched when a reader asks to see one, so no page loads
// them before. Fetched as data, not imported: a browser may keep a
// module that failed to come as failed, so a Retry would fail again,
// where a fetch is made anew. Only an answer that came, and holds the
// shells, is kept: anything else is thrown, so it is asked for again and
// the editor offers its Retry.
var catalog = null;
function sources(base) {
    if (catalog === null) {
        // On the desktop the build wrote it into the site's directory.
        var read = Host.desktop ? Host.desktop.site("shell-sources.json") : globalThis.fetch(base.slice(0, -1) + "/shell-sources.json").then(function (response) {
            if (!response.ok)
                throw new Error("shell-sources.json: " + response.status);
            return response.json();
        });
        catalog = read.then(function (all) {
            if (!all || typeof all.shells !== "object" || all.shells === null)
                throw new Error("shell-sources.json holds no shells");
            return all;
        });
        catalog.catch(function () {
            catalog = null;
        });
    }
    return catalog;
}

// The files the page at `route` is made of, `[{ file, text, rich }]`, as
// sources/<route>index.json holds them: fetched the first time a
// workbench's Source shows that page, so no page's load holds its own or
// another's. Kept and asked again as the shells' are.
var routeFiles = {};
function pageSources(base, route) {
    if (!routeFiles[route]) {
        // On the desktop the build wrote it into the site's directory.
        var path = "sources" + route + "index.json";
        var read = Host.desktop ? Host.desktop.site(path) : globalThis.fetch(base.slice(0, -1) + "/" + path).then(function (response) {
            if (!response.ok)
                throw new Error(path + ": " + response.status);
            return response.json();
        });
        routeFiles[route] = read.then(function (all) {
            if (!all || !Array.isArray(all.files) || all.files.length === 0)
                throw new Error(path + " holds no files");
            return all.files;
        });
        routeFiles[route].catch(function () {
            delete routeFiles[route];
        });
    }
    return routeFiles[route];
}

// A shell the reader wrote, compiled in the page as the Pantry demo's
// is (Demos/pantry-live.js): against the page's own modules, so the
// controls it draws with and the slots it places are the page's, and
// the site's pieces stand in them. Answers the loader's module, or
// throws with what broke and where.
var compiler = null;
function made(file, text) {
    var compile = compiler ? Promise.resolve(compiler) : Promise.all([import("ljos-web/compiler"), import("ljos-web/compiler/modules")]).then(function (made) {
        // As bundle/live.js gives an example's: Ljós's own controls
        // are QML that comes with the runtime, so the compiler is
        // told where they are; the rest is the page's module map.
        var modules = Object.assign({}, made[1].modules, {
            "ljos-web/Ljos/Controls": function () {
                return import("ljos-web/Ljos/Controls");
            },
            "ljos-web/Ljos/Controls/Basic": function () {
                return import("ljos-web/Ljos/Controls/Basic");
            },
            "ljos-web/Ljos/Design": function () {
                return import("ljos-web/Ljos/Design");
            }
        });
        compiler = made[0].createCompiler({ modules: modules });
        return compiler;
    });
    // The scripts a shell imports (Shells/logic) come with the shells'
    // sources, which the editor that asks for this has already fetched.
    var scripts = catalog ? catalog.then(function (all) { return all.scripts || {}; }, function () { return {}; }) : Promise.resolve({});
    return Promise.all([compile, scripts]).then(function (both) {
        var run = both[0];
        var files = Object.assign({}, both[1]);
        files[file] = text;
        return run.compile({ files: files, entry: file });
    });
}
// What a diagnostic says, where it is: "file:line:column: message".
function said(file, d) {
    return d.line ? (d.file || file) + ":" + d.line + ":" + (d.column || 1) + ": " + d.message : (d.file || file) + ": " + d.message;
}
// A shell the reader wrote and applied (Site/ShellSource.ljos), as the
// loader's module: what broke, and where, is thrown when it loads.
function compiled(file, text) {
    return function () {
        return made(file, text).then(function (made) {
            if (made.diagnostics)
                throw new Error(made.diagnostics.map(function (d) { return said(file, d); }).join("\n"));
            return { "default": made.component };
        });
    };
}

// Which shell's source the editor took, for the site's own test, which opts
// in as it does for `checked` below: the editor may come while another
// shell is shown, and is still of the shell that asked for it.
function editorHeld(name) {
    var probe = globalThis.__ljosTest;
    if (probe)
        probe.liveHeld = name;
}

// The same, for an editor that runs each edit as it is typed (Site/
// LiveSource.ljos): answers what is wrong with it, each with where and
// the words to show, or the shell it makes, for a loader to show. Never
// throws: a broken edit is the reader's to mend, not an error.
//
// The site's own test counts the edits asked of the compiler (`liveAsks`)
// and the answers given (`liveAnswers`), so one that is to change nothing
// can be waited for, and one asked again told from one answered: it opts in by putting
// `__ljosTest` on the page before it loads, as the Pantry demo's does
// (Demos/pantry-live.js); a visitor's page records nothing.
function checked(file, text) {
    var asking = globalThis.__ljosTest;
    if (asking)
        asking.liveAsks = (asking.liveAsks || 0) + 1;
    return made(file, text).then(function (made) {
        var probe = globalThis.__ljosTest;
        if (probe)
            probe.liveAnswers = (probe.liveAnswers || 0) + 1;
        if (made.diagnostics)
            return {
                diagnostics: made.diagnostics.map(function (d) {
                    return { file: d.file || file, line: d.line || 0, column: d.column || 0, endLine: d.endLine, endColumn: d.endColumn, message: d.message, text: said(file, d) };
                })
            };
        var module = { "default": made.component };
        return {
            shell: function () {
                return Promise.resolve(module);
            }
        };
    }, function (error) {
        return { diagnostics: [{ file: file, line: 0, column: 0, message: String(error && error.message || error), text: file + ": " + String(error && error.message || error) }] };
    });
}
