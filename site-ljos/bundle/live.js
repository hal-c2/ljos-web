.pragma library
.import "host.js" as Host
.import "dressed.js" as Dress
// What a live code block compiles with: the compiler in the page
// (`ljos-web/compiler`, A15), given the page's own modules, Qt
// Quick Controls and Ljós's own controls — this page is built with
// them (ControlsHost), so
// an example that imports them compiles and reloads here as it
// prerendered at build. Nothing is fetched until the first compile.
//
// A block's stage is a ShellLoader whose source is `sourceFor(id)`:
// resolving it compiles the block's current files (assembled as
// `ljos-web/codeblocks/parse` assembles them, harness spliced), and
// ShellLoader.reload() after an edit resolves it again and carries
// the running result's state across (A21, A13).
//
// Each example is a project of only its own files (`closed`), at a
// root of its own: what it names by a relative address is among its
// fences and its harness, and what it names and does not have is not
// there, told to the block as lines it shows, never asked of a server.

var examples = {};
// The compiler and the page's modules, one load for the page
// (`loadCompiler`).
var loading = null;
// What the last compile of each block said, by display file, in the
// file's own lines (`parse.displayPosition`): the squiggles its editors
// show. A compile that worked says nothing.
var said = {};
// Blocks made on this page so far, for each its own key (`keyFor`).
var made = 0;

// The key a block's example is kept by: its code's hash, which names it
// in what the page says, and which of the page's blocks it is, so two
// blocks of the same code are two examples.
function keyFor(hash) {
    made += 1;
    return hash + "-" + made;
}

// A block that has gone: nothing asks for its example again, and the page
// lets go of its files.
function forget(id) {
    const example = examples[id];
    stopped(id);
    delete examples[id];
    delete said[id];
    if (!example)
        return;
    example.gone = true;
    // The block says so as it goes, before what it holds has: a model that
    // still reads one of the files would look for it elsewhere.
    Promise.resolve().then(function () {
        letGo(example);
    });
}

// The files go once nothing of the example compiles any more, which would
// give the page more of them. One that never compiled gave it none.
function letGo(example) {
    if (example.gone && example.release && example.compiling === 0)
        example.release(example.root, example.missing);
}

function diagnosticsFor(id, index) {
    var lists = said[id];
    return lists && lists[index] ? lists[index] : [];
}

// `told(lines)`: what the running example asked for and does not have,
// one line each, as it changes. `given`: the site's files the example
// was given, as its payload carries them (`parse.packGiven`), or a
// function answering a promise of them: files fetched only once the
// example first compiles.
// `inspected(namespace)`: the `ljos-web/inspect` this example's QML is
// compiled against (`inspect: true`), so what it logs is told as its
// own (observed.js); none, and it is the page's.
function setExample(id, display, entry, harnessTemplate, harnessFile, told, given, inspected) {
    const example = {
        root: "ljos-example://" + id + "/",
        packed: given || undefined,
        display: display,
        entry: entry,
        harnessTemplate: harnessTemplate || undefined,
        harnessFile: harnessFile || undefined,
        told: told || function () {},
        inspected: inspected || null,
        compile: null,
        release: null,
        // The same for each of its compiles: by it the page knows the
        // files are this example's to let go of.
        missing: null,
        absent: [],
        turn: 0,
        compiling: 0,
        gone: false,
        settle: null,
        first: false
    };
    examples[id] = example;
}

function setFiles(id, display) {
    if (examples[id])
        examples[id].display = display;
}

// "" where the compiler can run; else the sentence a block shows
// instead of compiling (`ljos-web/wasm-check.js`).
async function needsWasm() {
    // The check alone, not the compiler: it is asked as the page is
    // made, and the compiler comes only with the first edit.
    if (Host.desktop)
        return Host.desktop.noLive;
    const made = await import("ljos-web/wasm-check");
    return made.wasmWorks() ? "" : made.NEEDS_WASM;
}

// The compiler and the modules every example compiles against, as
// one value: blocks that ask while it loads wait on the same load, so
// none compiles against half of it, and a load that failed is tried
// again by the next compile rather than kept.
function loadCompiler() {
    if (!loading) {
        loading = Promise.all([import("ljos-web/compiler"), import("ljos-web/compiler/modules")]).then(function (both) {
            return {
                made: both[0],
                modules: Object.assign({}, both[1].modules, {
                    "ljos-web/QtQuick/Controls": function () {
                        return import("ljos-web/QtQuick/Controls");
                    },
                    // Ljós's modules that are QML come with the runtime
                    // (docs/LJOS_WEB.md A34): its controls and their
                    // design, its looks of them (Ljos.Controls.Material)
                    // and the Observer. The page has each when a
                    // reader's example first imports it, and each is its
                    // own chunk, so the page's first load holds none.
                    // A look's `impl` is its own QML's, not an example's.
                    "ljos-web/Ljos/Controls": function () {
                        return import("ljos-web/Ljos/Controls");
                    },
                    "ljos-web/Ljos/Controls/Basic": function () {
                        return import("ljos-web/Ljos/Controls/Basic");
                    },
                    "ljos-web/Ljos/Controls/Fluent": function () {
                        return import("ljos-web/Ljos/Controls/Fluent");
                    },
                    "ljos-web/Ljos/Controls/Fusion": function () {
                        return import("ljos-web/Ljos/Controls/Fusion");
                    },
                    "ljos-web/Ljos/Controls/LiquidGlass": function () {
                        return import("ljos-web/Ljos/Controls/LiquidGlass");
                    },
                    "ljos-web/Ljos/Controls/Material": function () {
                        return import("ljos-web/Ljos/Controls/Material");
                    },
                    "ljos-web/Ljos/Controls/Universal": function () {
                        return import("ljos-web/Ljos/Controls/Universal");
                    },
                    "ljos-web/Ljos/Controls/Windows": function () {
                        return import("ljos-web/Ljos/Controls/Windows");
                    },
                    "ljos-web/Ljos/Controls/iOS": function () {
                        return import("ljos-web/Ljos/Controls/iOS");
                    },
                    "ljos-web/Ljos/Controls/macOS": function () {
                        return import("ljos-web/Ljos/Controls/macOS");
                    },
                    "ljos-web/Ljos/Design": function () {
                        return import("ljos-web/Ljos/Design");
                    },
                    "ljos-web/Ljos/Observer": function () {
                        return import("ljos-web/Ljos/Observer");
                    }
                })
            };
        });
        loading.catch(function () {
            loading = null;
        });
    }
    return loading;
}

// One compiler per example, all of one wasm and one linker: an
// example's own `ljos-web/inspect` is its modules' only difference.
async function compileWith(example) {
    const loaded = await loadCompiler();
    if (!example.compile) {
        const inspected = example.inspected;
        const own = inspected ? Object.assign({}, loaded.modules, {
            "ljos-web/inspect": function () {
                return import("ljos-web/inspect").then(inspected);
            }
        }) : loaded.modules;
        example.compile = loaded.made.createCompiler({ modules: own }).compile;
        example.release = loaded.made.release;
    }
    return example.compile;
}

// Whether what the example's newest compile made runs now. Until that is
// said the example that ran before keeps its files, and has them back when
// it is the one that goes on.
function settle(example, taken) {
    if (example.settle)
        example.settle(taken);
    example.settle = null;
}

// What the stage says of the first compile it was given (`reload` answers of
// the later ones): that it shows what was made of it (`made`), or could not
// make it.
function shown(id, made) {
    const example = examples[id];
    if (example && example.first)
        settle(example, made);
}

// The stage shows nothing of the example from now on: what is compiled and
// not yet made, or still compiles, never will be shown.
function stopped(id) {
    const example = examples[id];
    if (!example)
        return;
    example.turn += 1;
    settle(example, false);
}

// `first`: nothing of the example runs yet, for this to take the place of.
async function moduleFor(id, first) {
    const example = examples[id];
    if (!example)
        throw new Error("no example " + id);
    example.compiling += 1;
    try {
        return await compiled(id, example, first);
    } finally {
        example.compiling -= 1;
        letGo(example);
    }
}

async function compiled(id, example, first) {
    // One compiled and not yet shown never will be.
    settle(example, false);
    const turn = ++example.turn;
    const compile = await compileWith(example);
    const parse = await import("ljos-web/codeblocks/parse");
    if (example.packed && !example.given)
        example.given = parse.unpackGiven(typeof example.packed === "function" ? await example.packed() : example.packed);
    const files = parse.exampleFiles(example);
    if (!example.missing) {
        example.missing = function (name, url) {
            example.absent = example.absent.concat([parse.notThereLine(example.display, example.root, name, url)]);
            example.told(example.absent.join("\n"));
        };
    }
    const made = await compile({
        files: files.files,
        entry: files.entry,
        base: example.root,
        closed: true,
        trial: true,
        inspect: example.inspected !== null,
        // What was told of another version's files goes when the example's
        // are this one's: before its scripts run, and again when a later
        // one was refused, whereupon what this one lacks is told anew.
        enclosed: function () {
            if (example.absent.length > 0) {
                example.absent = [];
                example.told("");
            }
        },
        missing: example.missing
    });
    const marks = {};
    // A block that has gone shows none.
    if (!example.gone)
        said[id] = marks;
    if (made.diagnostics) {
        made.diagnostics.forEach(function (d) {
            const at = parse.displayPosition(example, d);
            if (at.index < 0 || !at.line)
                return;
            (marks[at.index] = marks[at.index] || []).push(Object.assign({}, d, at, { file: example.display[at.index].name }));
        });
        throw new Error(made.diagnostics.map(function (d) {
            return d.line ? (d.file || files.entry) + ":" + d.line + ":" + (d.column || 1) + ": " + d.message : (d.file || files.entry) + ": " + d.message;
        }).join("\n"));
    }
    if (turn !== example.turn) {
        made.settle(false);
    } else {
        example.settle = made.settle;
        example.first = first;
    }
    return { "default": made.component };
}

// The module an example's stage shows, with the shell's look for Ljós's
// own controls on (dressed.js): any example may draw one. Asked for again,
// it is to take the place of the one before (`reload`).
function sourceFor(id) {
    let first = true;
    return function () {
        const made = moduleFor(id, first);
        first = false;
        return Dress.dressed(made);
    };
}

// The example made again of its files, on the stage it runs on; answers why
// it was not, or "", as `stage.reload()` does.
function reload(id, stage) {
    const why = stage.reload();
    const example = examples[id];
    const turn = example.turn;
    return why.then(function (why) {
        if (turn === example.turn)
            settle(example, why === "");
        return why;
    });
}

// The window a result's root is, or null: a live example may be a
// whole (Application)Window, which the stage holds where its
// picture stood rather than floating it over the page.
function windowOf(item) {
    return item && item.contentItem !== undefined && item.visibility !== undefined ? item : null;
}

// Whether a result's root draws on its stage: an item does. A window
// draws in the stage's window container (windowOf), not in what holds
// the stage, so that holder stands empty beside it. A popup at the root
// (it has a close policy) draws only while it is open, so one nothing
// opens leaves the stage as empty as it would leave a window natively.
// Nothing loaded draws nothing.
function drawsOnStage(item) {
    return !!item && windowOf(item) === null && (item.closePolicy === undefined || item.visible === true);
}

