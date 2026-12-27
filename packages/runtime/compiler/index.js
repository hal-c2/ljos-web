// `ljos-web/compiler`: QML compiled in the page, as `qmlc` compiles it, and
// run against the modules the page already has.
//
// Nothing of the compiler is fetched until the first compile: this module
// is a few hundred bytes, and the wasm and the linker come with a dynamic
// import. A page that never compiles pays for neither.
import { modules as runtime } from "./modules.js";
// What the page compiles may read its arguments (`QtQml/started.ts`): a
// page that compiles nothing loads neither.
import "../QtQml/started.ts";

let loading;
const compiler = () => (loading ??= import("./link.js"));

// `modules`: what an import of compiled QML may be, by specifier
// (`"ljos-web/QtQuick"`), each a function giving the module or a promise of
// it. `base`: the address the project's files are at, from which a path a
// file names (`images/logo.png`) is taken. `faces`: the faces of the types
// written in Rust the page has (`ljos-web faces`), by the path of each under
// `faces/` (`"Ljos/Charts/Chart.js"`), each a function giving its module: a
// type a dump describes is its face where the page has one, and a stand-in
// only where it has none.
export function createCompiler({ modules = runtime, base, faces } = {}) {
  return {
    // `{ files, entry, aliases, imports, types, faces, built, compat, style }` to
    // `{ component, module, warnings, kept }`,
    // or `{ diagnostics: [{ message, file, line, column, endLine, endColumn,
    // severity, code? }] }`, 1-based and spanning what `ljos check` spans
    // (docs/LJOS_WEB.md, "ERGO: compiler"). `types` names
    // the project's type dumps among `files`, whose types stand in as
    // `ljos run --types` makes them; otherwise every `ljostypes.json` there.
    // `faces`, as the compiler's, for this compile in place of them.
    // `imports`: directories among `files` a module is looked for in first,
    // as `qmlc -I`. `built`: files of `files` the page already runs, by
    // path, each a function giving its module: compiled for their types,
    // and linked to as the page has them, not made again.
    // `compat: "lower"` lowers the project's Qt QML to Ljós's API first
    // (`style`: what `import QtQuick.Controls` is to it), and `kept` is
    // each file it kept as written, `[{ file, cause }]`, as `qmlc
    // --compat-report` says them; none under the default, `"keep"`.
    // `base` is where this project's files are, in place of the
    // compiler's. `closed: true` says the project has no files but these:
    // what it names is looked for among them and never fetched, and what
    // is not among them is not there (`missing(name, url)` is told of each
    // asked for), as a live code block's example is all its files.
    // `enclosed()` is called once the project is these files, before its
    // scripts run, and again when a later version was refused: what was
    // said not there of another version's goes, and `missing` is told again
    // of what this one lacks.
    // A compile that fails, at whatever step, leaves the project the files
    // it had. `trial: true` leaves that open for one that works too: the
    // answer has `settle(taken)`, to be called with true once what was made
    // runs, or with false when it could not or is not wanted any more.
    // Until then what the version before was given is kept.
    compile: async (request) => (await compiler()).compile(request, { modules, base, faces }),
    // The same, unlinked: each file's module as `qmlc` prints it.
    translate: async (request) => (await compiler()).translate(request, { modules }),
  };
}

export const { compile, translate } = createCompiler();

// Whoever compiled a project of only its own files (`closed`) and is done
// with it says so with its `base` and the `missing` it gave: `release(base,
// missing)`. Until then the page keeps them.
export { release } from "../enclosed.js";

// Whether this page can compile at all, and what to say where it cannot:
// the compiler is wasm, so a page without WebAssembly shows what its build
// prerendered and says so.
export { NEEDS_WASM, wasmWorks } from "../wasm-check.js";
