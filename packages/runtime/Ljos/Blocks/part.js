// What a part a ShellLoader fetches is compiled with: the runtime's
// modules, and what the page offers of its own (#452). Natively the loader
// resolves a part's imports against the application's import paths; on the
// web the QML that makes a ShellLoader says where the page's are
// (`vite.js`, `PAGE`): Ljós's QML modules in the page's style, and the
// project's modules, their texts for the compiler to read and their
// modules as the page runs them. A part gets the very instances the page
// has: the page's `Theme`, the page's singletons.
//
// Fetched with the compiler, when a part is first compiled: the page's
// first load has none of it.
import { createCompiler } from "../../compiler/index.js";
import { modules as runtime } from "../../compiler/modules.js";

// DECISION: of two offers of one module or file (two projects on a page),
// the first the page made is the one: a part is one project, and natively
// an import path found first wins.
async function offered() {
  const modules = { ...runtime };
  const files = {};
  const built = {};
  const imports = [];
  // One offer a project, which each of its files that makes a
  // ShellLoader registers (`vite.js`, `OFFER`).
  for (const offer of globalThis[Symbol.for("ljos-web/page")]?.values() ?? []) {
    // DECISION: an offer that does not load (a chunk gone after a deploy)
    // is passed over with a warning: a part compiles against the others,
    // and fails only if it imports what that one had.
    let page;
    try {
      page = await offer();
    } catch (error) {
      console.warn("ljos-web: a page's modules could not be loaded for a part it fetches:", error);
      continue;
    }
    for (const [specifier, load] of Object.entries(page.modules)) modules[specifier] ??= load;
    // A file's text and the module built from it come from the one offer.
    for (const [path, text] of Object.entries(page.files)) {
      if (Object.hasOwn(files, path)) continue;
      files[path] = text;
      if (Object.hasOwn(page.built, path)) built[path] = page.built[path];
    }
    for (const at of page.imports) if (!imports.includes(at)) imports.push(at);
  }
  return { modules, files, built, imports };
}

// `file`'s `text`, compiled as a project of one file at `base`, against the
// page's modules.
export async function compilePart(file, text, base) {
  const { modules, files, built, imports } = await offered();
  return createCompiler({ base, modules }).compile({ files: { ...files, [file]: text }, entry: file, imports, built, inspect: true });
}
