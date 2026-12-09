.pragma library
.import "../live.js" as Live
// What the charts page (ChartsPage.ljos) compiles each chart's code
// with: the page's compiler (live.js), given the faces of Ljos.Charts
// and the types they have (bundle/Charts, written by the build from
// the pinned ljos-charts), so a chart's code is compiled in the page
// and drawn by the charts' own wasm. Nothing of the charts is fetched
// until the first chart is compiled; the page shows each chart's
// picture-less frame and code until then.

// The charts' faces and types, one load for the page.
var charts = null;
// One compiler for every chart: its modules and faces are the same.
var compiler = null;

function loadCharts() {
    if (!charts) {
        charts = import("../Charts/charts.mjs");
        charts.catch(function () {
            charts = null;
        });
    }
    return charts;
}

async function compileWith() {
    if (!compiler) {
        const both = await Promise.all([Live.loadCompiler(), loadCharts()]);
        compiler = { compile: both[0].made.createCompiler({ modules: both[0].modules, faces: both[1].faces }).compile, types: both[1].types };
    }
    return compiler;
}

// The chart `code` makes, as a Loader's source takes it, or an Error
// saying what broke, with what was said of the code (`diagnostics`, a
// list in the code's own lines) for its editor. `key` keeps each
// chart's project at a root of its own.
async function compile(key, code) {
    const made = await compileWith();
    const result = await made.compile({
        files: { "Main.ljos": code, "charts/ljostypes.json": made.types },
        entry: "Main.ljos",
        base: "ljos-example://chart-" + key + "/",
        closed: true
    });
    if (result.diagnostics) {
        const error = new Error(result.diagnostics.map(function (d) {
            return (d.line ? "Main.ljos:" + d.line + ":" + (d.column || 1) : "Main.ljos") + ": " + d.message;
        }).join("\n"));
        error.diagnostics = result.diagnostics.filter(function (d) {
            return (d.file || "Main.ljos") === "Main.ljos" && d.line;
        });
        throw error;
    }
    const component = result.component;
    return function () {
        return Promise.resolve({ "default": component });
    };
}

// "" where the charts can run; else the sentence the page shows.
function needsWasm() {
    return Live.needsWasm();
}
