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

// A loader given its file's offer (`vite.js`, `givesOffer`) compiles its
// part against that one: two files of a project may look for one module in
// roots of their own (#454).
// DECISION: a loader given none (one made from merged props) has every
// offer the page made, and of two offers of one module or file (two
// projects on a page), the first the page made is the one: a part is one
// project, and natively an import path found first wins.
async function offered(own) {
  const modules = { ...runtime };
  const files = {};
  const built = {};
  const imports = [];
  // The loader's own offer, else each the page registered (`vite.js`,
  // `OFFER`), once each.
  for (const offer of own ? [own] : (globalThis[Symbol.for("ljos-web/page")]?.values() ?? [])) {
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
// page's modules: `offer`'s, else all it offers.
export async function compilePart(file, text, base, offer) {
  const { modules, files, built, imports } = await offered(offer);
  const made = await createCompiler({ base, modules }).compile({ files: { ...files, [file]: text }, entry: file, imports, built, inspect: true });
  if (made.diagnostics) return made;
  // Which of the page's files are left out, its own build said.
  return { ...made, warnings: made.warnings.filter((warning) => !Object.keys(files).some((path) => warning.startsWith(`/${path} is left out: `))) };
}
