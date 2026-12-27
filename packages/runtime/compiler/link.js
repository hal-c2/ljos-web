// The compiler's wasm and the linker that runs what it compiles.
//
// DECISION (linking): each compiled file becomes a module at a blob URL,
// with the specifiers of its imports rewritten. An import map cannot be
// added to once the page has loaded a module, and a registry the runtime
// gave would make compiled QML other code than `qmlc`'s. Files of a project
// import each other in cycles (a file may import itself), which blob URLs,
// each made from its finished text, cannot. So a file is made after those it
// imports and imports their blobs, live; an import back into a cycle goes to
// a stand-in, which exports the file's names as bindings the linker sets once
// the file has run. The runtime's modules
// are each one module that re-exports what the page loaded, so compiled QML
// and the page's own share one instance of each.
import { enclose } from "../enclosed.js";
import { provide } from "../files.js";
import { own } from "../guard.js";
import { NEEDS_WASM, wasmWorks } from "../wasm-check.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// What asks the wasm at `url`, fetched on the first request; a fetch that
// failed is tried again on the next. A panic in it aborts and leaves its
// memory as it was then, so the next compile starts a new instance. The
// compiler is Rust, and there is no other: where the page cannot run
// WebAssembly nothing is fetched, and every compile answers that it
// cannot, so what the build prerendered stays shown.
function asker(url) {
  let wasm;
  let instance;
  const fetched = () =>
    (wasm ??= WebAssembly.compileStreaming(fetch(url)).catch((error) => {
      wasm = undefined;
      throw error;
    }));
  return async (request) => {
    if (!wasmWorks()) return { diagnostics: [whole(NEEDS_WASM, request.entry)] };
    instance ??= await WebAssembly.instantiate(await fetched());
    const { memory, alloc, free, compile, answer_len } = instance.exports;
    const bytes = encoder.encode(JSON.stringify(request));
    try {
      const at = alloc(bytes.length);
      new Uint8Array(memory.buffer, at, bytes.length).set(bytes);
      const answer = compile(at, bytes.length);
      const length = answer_len();
      const text = decoder.decode(new Uint8Array(memory.buffer, answer, length));
      free(answer, length);
      return JSON.parse(text);
    } catch (error) {
      instance = undefined;
      return { diagnostics: [whole(`the compiler failed: ${error.message}`, request.entry)] };
    }
  };
}
const first = asker(new URL("./ljos_web_compiler.wasm", import.meta.url));
const full = asker(new URL("./ljos_web_compiler_schemas.wasm", import.meta.url));

// The first build writes no schemas and names the files whose tools' types
// give one (`schemas`): the full build, fetched for these only, compiles
// them again, and what comes after. What the full build does not compile,
// then or later, is the first's to: where that one does, the project runs
// without the schemas, and a warning says why.
let typing = false;
const typed = (request) => full(request).catch((error) => ({ diagnostics: [whole(`the compiler that writes them did not load: ${error.message}`)] }));
async function ask(request) {
  let written = typing ? await typed(request) : undefined;
  if (written && !written.diagnostics) return written;
  const answer = await first(request);
  if (!answer.schemas) return answer;
  written ??= await typed(request);
  if (!written.diagnostics) {
    typing = true;
    return written;
  }
  const why = written.diagnostics[0].message;
  const unwritten = answer.schemas.map((file) => `the tools in ${file} have no schemas from their types, only those written by hand: ${why}`);
  return { ...answer, warnings: [...answer.warnings, ...unwritten] };
}

// A fault of no place in a file: it has the shape the compiler's have, at
// the file's start, as the compiler says of what it cannot place.
const whole = (message, file = "") => ({ message, file, line: 1, column: 1, endLine: 1, endColumn: 1, severity: "error" });

// The QML modules a page has that are not Qt's or the runtime's own by
// name: `ljos-web/Qt5Compat/GraphicalEffects` given makes that module one
// the QML may import.
const installed = (modules) =>
  Object.keys(modules)
    .filter((specifier) => specifier.startsWith("ljos-web/Q"))
    .map((specifier) => specifier.slice("ljos-web/".length).replaceAll("/", "."));

// `types`: the project's type dumps among `files`, by path; every
// `ljostypes.json` of them when not given. `inspect`: each object says where
// it is written (`$at`), as `qmlc --inspect` does, so what tells of a fault
// in it can say the line.
// `compat`: "lower" lowers the project's Qt QML to Ljós's API before it
// compiles, as `qmlc --compat lower` does, and `style` is what `import
// QtQuick.Controls` is to that pass (docs/LJOS_WEB.md A35).
// A file given as bytes (a picture, a sound) is the project's at run time
// only: the compiler reads texts.
// `imports`: directories among `files` a module is looked for in before
// the project's own, as `qmlc -I` looks.
const asked = ({ files, entry, aliases = [], imports = [], types, inspect = false, compat, style }, modules) => ({
  files: Object.fromEntries([...(files instanceof Map ? files : Object.entries(files ?? {}))].filter(([, text]) => typeof text === "string")),
  entry,
  aliases,
  imports,
  ...(types ? { types } : {}),
  ...(compat ? { compat } : {}),
  ...(style ? { style } : {}),
  inspect,
  modules: Object.keys(modules),
  installed: installed(modules),
});

export async function translate(request, { modules }) {
  const answer = await ask(asked(request, modules));
  if (answer.diagnostics) return answer;
  return { modules: answer.modules.map(({ file, code }) => ({ file, code })), warnings: answer.warnings, kept: answer.kept };
}

// What the bridges read: each module of the page's a compile used, by a
// number of its own.
const KEY = Symbol.for("ljos-web/compiler");
const loaded = (globalThis[KEY] ??= new Map());
const bridges = new WeakMap();
const blob = (code) => URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
const LINK = "ljos-web link";
// What a compile reads itself, and nothing reads at run time.
const CODE = /(?:\.(?:qml|ljos|js|mjs|ts|lts)|(?:^|\/)qmldir)$/;

// What a file of an enclosed project (a live example's) sees of `namespace`:
// an export that names things by address (`XMLHttpRequest`, with a static
// `beside`) takes a relative one from beside the file, among the project's
// files, as a QML file's request does natively; elsewhere it is the page's.
// One per file and namespace, so an edit made again reuses its bridge.
const placed = new Map();
function placedFor(namespace, address) {
  // Asked of each export's own keys, not read off it: a type ljos-web does
  // not have yet (`absent`) throws when anything is read off it.
  const names = Object.keys(namespace).filter((name) => typeof namespace[name] === "function" && Object.hasOwn(namespace[name], "beside"));
  if (names.length === 0) return namespace;
  if (!placed.has(address)) placed.set(address, new WeakMap());
  const files = placed.get(address);
  if (!files.has(namespace)) {
    const seen = { ...namespace };
    for (const name of names) seen[name] = namespace[name].beside(address);
    files.set(namespace, seen);
  }
  return files.get(namespace);
}

// A module whose exports are those of `namespace`, which the page loaded.
function bridge(namespace) {
  let at = bridges.get(namespace);
  if (!at) {
    const number = loaded.size;
    loaded.set(number, namespace);
    const names = Object.keys(namespace);
    const lines = [`const $m = globalThis[Symbol.for("ljos-web/compiler")].get(${number});`];
    names.forEach((name, index) => lines.push(`const $${index} = $m[${JSON.stringify(name)}];`));
    lines.push(`export { ${names.map((name, index) => `$${index} as ${JSON.stringify(name)}`).join(", ")} };`);
    at = blob(lines.join("\n"));
    bridges.set(namespace, at);
  }
  return at;
}

// A file's stand-in: its exports, set by `LINK` once the file has run.
function standIn(exports) {
  const names = [...exports];
  const locals = names.map((_, index) => `$${index}`);
  return blob(
    [
      names.length > 0 ? `let ${locals.join(", ")};` : "",
      `export { ${[...names.map((name, index) => `${locals[index]} as ${JSON.stringify(name)}`), `$link as ${JSON.stringify(LINK)}`].join(", ")} };`,
      `function $link($n) { ${names.map((name, index) => `${locals[index]} = $n[${JSON.stringify(name)}];`).join(" ")} }`,
    ].join("\n"),
  );
}

// A dump's stand-in, by its path under `.ljostypes` with its face's ending:
// where `ljos-web faces` writes the type's face under `faces/`.
const STOOD_IN = /(?:^|\/)\.ljostypes\/(.+)\.qml$/;
const faceOf = (faces, file) => {
  const path = file.match(STOOD_IN)?.[1];
  return path === undefined ? undefined : faces?.[`${path}.js`];
};

export async function compile(request, { modules, base, faces: theirs }) {
  const faces = request.faces ?? theirs;
  const answer = await ask(asked(request, modules));
  if (answer.diagnostics) return answer;
  const root = new URL(request.base ?? base ?? document.baseURI, location.href);
  const files = new Map(answer.modules.map((module) => [module.file, module]));

  // The page's modules this compile needs, each loaded once.
  const specifiers = new Set(answer.modules.flatMap((module) => module.links.filter((link) => link.module).map((link) => link.module)));
  const namespaces = new Map();
  try {
    await Promise.all([...specifiers].map(async (specifier) => namespaces.set(specifier, await modules[specifier]())));
  } catch (error) {
    return { diagnostics: [whole(`a module of the page's did not load: ${error.message}`)] };
  }
  // A face is the page's own module, as the runtime's are: what imports the
  // stand-in imports a bridge to it, and the stand-in is not made. So is a
  // file the page was built with (`built`, by its path among `files`): it
  // is compiled for what it is, and the page's instance of it is the one.
  const faced = new Map();
  try {
    await Promise.all(
      answer.modules.map(async ({ file }) => {
        const face = faceOf(faces, file) ?? (file !== answer.modules[0].file && Object.hasOwn(request.built ?? {}, file) ? request.built[file] : undefined);
        if (face) faced.set(file, await face());
      }),
    );
  } catch (error) {
    return { diagnostics: [whole(`a face of the page's did not load: ${error.message}`)] };
  }

  // All that can be known of this version without running it is known: its
  // files are the project's from here on, until it is settled.
  const settle = giveFiles(request, root, { modules, base });
  let ran = false;
  try {
    const answered = await run(request, answer, root, { files, namespaces, faced });
    ran = !answered.diagnostics;
    // Whoever asked for a trial settles it, once it is shown or could not be.
    return ran && request.trial ? { ...answered, settle } : answered;
  } finally {
    if (!ran) settle(false);
    else if (!request.trial) settle(true);
  }
}

// Gives the page the files of a project's version, and answers what settles
// it: true where it is the one that runs, false where it was refused and the
// project's files are to be what they were.
function giveFiles(request, root, { modules, base }) {
  const given = [...(request.files instanceof Map ? request.files : Object.entries(request.files ?? {}))];
  // A project that is only what it was given (`closed`) has nothing else
  // where it is: what it names and does not have is not there.
  if (request.closed) {
    return enclose(
      root.href,
      given.filter(([, text]) => typeof text === "string" || text instanceof Uint8Array),
      {
        missing: request.missing,
        enclosed: request.enclosed,
        // One of its files made by address is made as these were, of these.
        compile: (entry) => compile({ ...request, entry, inspect: true, closed: false, trial: false }, { modules, base }),
      },
    );
  }
  // A part of such a project, whose files it has.
  if (own(root)) return () => {};
  // What else the project has (the JSON a model reads) is read as it was
  // given, where the project's files are, and not fetched: a compile given
  // another text of it says it changed to whatever reads it.
  const takeBack = given
    .filter(([file, text]) => typeof text === "string" && !CODE.test(file))
    .map(([file, text]) => provide(new URL(file, root).href, text));
  return (taken) => {
    for (const back of takeBack.splice(0)) if (!taken) back();
  };
}

// Makes a module of each file and runs it.
async function run(request, answer, root, { files, namespaces, faced }) {
  const standIns = new Map();
  const made = new Map();
  const make = (module) => {
    const address = new URL(module.file, root).href;
    const edits = [
      ...module.links.map(({ start, end, file, module }) => ({
        start,
        end,
        text: JSON.stringify(
          file === undefined
            ? bridge(own(address) ? placedFor(namespaces.get(module), address) : namespaces.get(module))
            : faced.has(file)
              ? bridge(faced.get(file))
              : (made.get(file) ?? standIns.get(file) ?? standIns.set(file, standIn(files.get(file).exports)).get(file)),
        ),
      })),
      // `import.meta.url` is the file's address, not the blob's, so a path
      // the file names is taken from where the file is.
      ...module.metas.map(([start, end]) => ({ start, end, text: `({ url: ${JSON.stringify(address)} })` })),
    ].sort((a, b) => b.start - a.start);
    let code = module.code;
    for (const { start, end, text } of edits) code = code.slice(0, start) + text + code.slice(end);
    made.set(module.file, blob(`${code}\n//# sourceURL=${address}\n`));
  };

  // Each file runs after those it imports, except around a cycle, and
  // its stand-in is set before the next runs: what a file does as it runs
  // (`Object.setPrototypeOf(Panel, Base)`) has the files before it.
  const order = [];
  const visited = new Set();
  const visit = (file) => {
    if (visited.has(file) || faced.has(file)) return;
    visited.add(file);
    for (const link of files.get(file).links) if (link.file !== undefined) visit(link.file);
    make(files.get(file));
    order.push(file);
  };
  visit(answer.modules[0].file);
  // What only a face imports is the page's, run already as the page runs
  // the face: not run a second time. The rest of the compile's files run
  // as they did.
  const behind = new Set();
  const mark = (file) => {
    for (const link of files.get(file)?.links ?? []) {
      if (link.file === undefined || behind.has(link.file)) continue;
      behind.add(link.file);
      mark(link.file);
    }
  };
  for (const file of faced.keys()) mark(file);
  for (const module of answer.modules) if (!behind.has(module.file)) visit(module.file);

  // A revoked blob a later file imports is in the module map by then.
  const namespacesOf = new Map();
  for (const file of order) {
    try {
      const namespace = await import(/* @vite-ignore */ made.get(file));
      if (standIns.has(file)) (await import(/* @vite-ignore */ standIns.get(file)))[LINK](namespace);
      namespacesOf.set(file, namespace);
    } catch (error) {
      return { diagnostics: [whole(error.message, file)] };
    } finally {
      URL.revokeObjectURL(made.get(file));
    }
  }
  const module = namespacesOf.get(answer.modules[0].file);
  return { component: module.default, module, warnings: answer.warnings, kept: answer.kept };
}
