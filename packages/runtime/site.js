// A static site from a directory that says what it is: `ljos-site.json`, the
// site contract (format "ljos-site", version 1, target "web"). Whoever wrote
// the directory (a designer's export, a script) chose its files; this holds
// them to what the manifest promises, compiles the entry with `qmlc` through
// the Vite plugin with the directory as the project's root, and has Vite
// write `index.html` and its assets. Nothing of whoever wrote it is needed.
//
// Everything the manifest rules out is refused before anything is compiled
// or written: a field it does not have, a file it does not list or lists
// wrong, a path out of the directory, a link, a module without its qmldir,
// an import ljos-web does not provide.
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { build } from "vite";
import { findTheme } from "./find-theme.ts";
import { rightToLeft } from "./QtQml/direction.ts";
import { provided } from "./modules.js";
import qml, { compilerAt, hasControls, installed, kernelNamed, runCompiler } from "./vite.js";
import { CLIENT_CONDITIONS } from "./server/conditions.js";
import { askedJobs, deadline, endedBy, fittingJobs, pooled } from "./pool.js";

export { askedJobs, pooled };

const runtime = import.meta.dirname;

export const MANIFEST = "ljos-site.json";
// A site this wrote says so, and only such a site is replaced.
export const STAMP = ".ljos-site-build";

// A refusal: the bundle is not what its manifest promises, or the build
// lacks what the bundle needs.
export class SiteError extends Error {
  constructor(message) {
    super(message);
    this.name = "SiteError";
  }
}

// The manifest's fields by the contract's words. Each is required unless
// marked optional; a field that is not here is refused.
const SHAPE = {
  format: "string",
  version: "number",
  target: "string",
  entry: "string",
  theme: { optional: "string" },
  blocks: [{ block: "string", file: "string" }],
  files: [{ path: "string", bytes: "number" }],
  left_out: [{ path: "string", why: "string" }],
  modules: [{ module: "string", qmldir: "string" }],
  imports: ["string"],
  ljos_web: "string",
};

function shaped(value, shape, where) {
  if (typeof shape === "string") {
    if (typeof value !== shape) throw new SiteError(`${where} is not a ${shape}`);
    return;
  }
  if (Array.isArray(shape)) {
    if (!Array.isArray(value)) throw new SiteError(`${where} is not a list`);
    value.forEach((item, index) => shaped(item, shape[0], `${where}[${index}]`));
    return;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new SiteError(`${where} is not an object`);
  for (const key of Object.keys(value)) {
    if (!Object.hasOwn(shape, key)) throw new SiteError(`${where} has a field the contract does not: ${key}`);
  }
  for (const [key, field] of Object.entries(shape)) {
    const optional = typeof field === "object" && !Array.isArray(field) && Object.hasOwn(field, "optional");
    if (!Object.hasOwn(value, key)) {
      if (optional) continue;
      throw new SiteError(`${where} has no ${key}`);
    }
    shaped(value[key], optional ? field.optional : field, `${where}.${key}`);
  }
}

// A path the contract allows: plain names below the bundle, none of them a
// designer's own (its mock modules, its state) or types written in Rust,
// which have no face on the web.
function plain(path) {
  const parts = path.split("/");
  if (path === "" || path.includes("\\") || isAbsolute(path) || parts.some((part) => part === "" || part === "." || part === "..")) {
    throw new SiteError(`${path} is not a plain path below the bundle`);
  }
  if (parts[0] === "mocks" || parts.includes(".studio")) throw new SiteError(`${path} is a designer's, not the site's`);
  if (parts.at(-1) === "ljostypes.json") throw new SiteError(`${path} declares types written in Rust, which have no face on the web`);
  if (path === MANIFEST) throw new SiteError(`${MANIFEST} lists itself`);
}

// Every file below `directory`, by its path from it; a link is refused, as
// a site keeps none and its hosts do not either.
function present(directory, prefix = "", found = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = `${prefix}${entry.name}`;
    if (entry.isSymbolicLink()) throw new SiteError(`${path} is a link`);
    if (entry.isDirectory()) present(join(directory, entry.name), `${path}/`, found);
    else found.push(path);
  }
  return found;
}

// What a qmldir says: the module it declares and the files its types are.
function qmldir(text) {
  let module = null;
  const files = [];
  for (const line of text.split("\n")) {
    // A comment to Qt, a type of the module to the compiler: its file counts.
    const block = line.match(/^\s*#\s*block\s+[A-Z]\S*\s+\S+\s+(\S+\.(?:qml|ljos))(\s|$)/);
    if (block) files.push(block[1]);
    const words = line.split("#")[0].trim().split(/\s+/);
    if (words[0] === "module" && words[1]) module ??= words[1];
    if (words[0] === "singleton" || words[0] === "internal") words.shift();
    if (/^[A-Z]/.test(words[0] ?? "") && /\.(qml|ljos|js)$/.test(words.at(-1))) files.push(words.at(-1));
  }
  return { module, files };
}

// The files of a bundle the preflight reads for what they import: every
// document and script the compiler compiles, and every other kind of module
// the bundler reads as it is (`.mjs`, `.cjs`, `.mts`, `.cts`, `.jsx`,
// `.tsx`). A declaration file (`.d.ts`, `.d.mts`) is an editor's, which
// neither ever reads.
export const readsImports = (path) => /\.(?:qml|ljos|js|ts|lts|mjs|cjs|mts|cts|jsx|tsx)$/.test(path) && !/\.d\.[cm]?ts$/.test(path);

// What `qmlc --imports` says each of `paths` in `dir` imports, as the
// preflight holds it to the bundle. It is the compiler's reading, not one of
// ours: ours would differ from its parser somewhere, and what it let past
// would be what the compiler reads from outside the bundle. A site's builder
// writes its manifest's imports from the same reading, so a file that does
// not parse stops it too, rather than reading as one that imports nothing.
export function importsOf(dir, paths, qmlc = process.env.QMLC ?? "qmlc") {
  qmlc = compilerAt(qmlc);
  const ran = runCompiler(qmlc, ["--imports", ...paths], { cwd: dir, encoding: "utf8", maxBuffer: 1 << 28 });
  if (ran.error) throw new SiteError(`could not run ${qmlc}: ${ran.error.message}`);
  if (ran.status !== 0) throw new SiteError(`${qmlc} could not read what the bundle imports:\n${ran.stderr.trim()}`);
  const said = JSON.parse(ran.stdout);
  const errors = said.flatMap((file) => file.errors ?? []);
  if (errors.length) throw new SiteError(errors.join("\n"));
  return said;
}

// Where `to`, written in the file `from`, lands among the bundle's paths;
// null outside the bundle.
function within(from, to) {
  if (to.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(to)) return null;
  // `parts/` is the directory `parts`, as the compiler reads it.
  const path = posix.normalize(posix.join(posix.dirname(from), to)).replace(/\/+$/, "") || ".";
  return path === ".." || path.startsWith("../") ? null : path;
}

// Every pattern `glob` stands for once its braces, extglobs and escapes are
// read as the text they can spell, or null past `limit` of them. A climb can
// hide in that text (`{..,x}`, `{.,x}{.,y}`, `@(..|x)`, `\\.\\.`), and what the
// bundler's matcher makes of it is its own to say, so each pattern is read
// as though it were written out: more than it can match, never less. What
// stays a matcher (`*`, `?`, a class) matches only names a directory lists,
// and none of those is `..`. A bundle is no one's to trust, so the reading
// stops as soon as it passes `limit` patterns or `depth` groups one inside
// another: what it has read is never more than that, and never deeper than
// the stack holds.
export function expanded(glob, limit = 1024, depth = 64) {
  let at = 0;
  let inside = 0;
  // Where a group is never closed: read once, not again from each group
  // around it.
  const open = new Set();
  const product = (left, right) => {
    const out = new Set();
    for (const a of left) {
      for (const b of right) {
        out.add(a + b);
        if (out.size > limit) throw expanded;
      }
    }
    return [...out];
  };
  // The patterns from here to one of `stops`, or to the end.
  const sequence = (stops) => {
    let out = [""];
    while (at < glob.length && !stops.includes(glob[at])) out = product(out, piece());
    return out;
  };
  // The alternatives of a group opened by `opener` and closed by `close`, or
  // null when it is never closed and so is text.
  const group = (opener, separator, close) => {
    const start = at;
    if (open.has(start)) return null;
    if (++inside > depth) throw expanded;
    at += opener.length;
    // Each alternative once: `{a,a}` is one pattern, and a group is held to
    // `limit` as it grows, not once a product of it has been made.
    const alternatives = new Set();
    for (;;) {
      for (const one of sequence([separator, close])) {
        alternatives.add(one);
        if (alternatives.size > limit) throw expanded;
      }
      if (at >= glob.length) {
        open.add(start);
        at = start;
        inside -= 1;
        return null;
      }
      if (glob[at++] === close) {
        inside -= 1;
        return { alternatives: [...alternatives], many: glob.slice(start, at).includes(separator) };
      }
    }
  };
  const piece = () => {
    const c = glob[at];
    if (c === "\\" && at + 1 < glob.length) {
      at += 2;
      return [glob[at - 1]];
    }
    if (c === "{") {
      const brace = group("{", ",", "}");
      if (brace) return brace.many ? brace.alternatives : [...brace.alternatives, ...brace.alternatives.map((one) => `{${one}}`)];
    } else if ("?*+@!".includes(c) && glob[at + 1] === "(") {
      const extglob = group(`${c}(`, "|", ")");
      if (extglob) {
        const { alternatives } = extglob;
        const none = "?*!".includes(c) ? [""] : [];
        const twice = "*+".includes(c) ? product(alternatives, alternatives) : [];
        return [...new Set([...none, ...alternatives, ...twice])];
      }
    }
    at += 1;
    return [c];
  };
  try {
    return sequence([]);
  } catch (error) {
    if (error === expanded) return null;
    throw error;
  }
}

const controls = (module) => module === "QtQuick.Controls" || module.startsWith("QtQuick.Controls.");

// Holds the bundle at `dir` to its manifest; what it says, when it does.
export function check(dir, qmlc = process.env.QMLC ?? "qmlc") {
  qmlc = compilerAt(qmlc);
  const at = join(dir, MANIFEST);
  if (!existsSync(at)) throw new SiteError(`${dir} holds no ${MANIFEST}: it is no site bundle`);
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(at, "utf8"));
  } catch (error) {
    throw new SiteError(`${MANIFEST} is not JSON: ${error.message}`);
  }
  shaped(manifest, SHAPE, MANIFEST);
  const { format, version, target, entry, theme, files, modules, imports, ljos_web } = manifest;
  if (format !== "ljos-site" || version !== 1 || target !== "web") {
    throw new SiteError(`a ${format} ${version} for ${target} is not a site bundle this builds (ljos-site 1, web)`);
  }
  if (!/^[0-9a-f]{40}$/.test(ljos_web)) throw new SiteError(`${ljos_web} is not an ljos-web commit`);

  const listed = new Set();
  for (const { path, bytes } of files) {
    plain(path);
    if (listed.has(path)) throw new SiteError(`${path} is listed twice`);
    listed.add(path);
    const stat = lstatSync(join(dir, path), { throwIfNoEntry: false });
    if (!stat) throw new SiteError(`${path} is listed but is not there`);
    if (!stat.isFile()) throw new SiteError(`${path} is listed but is not a plain file`);
    if (stat.size !== bytes) throw new SiteError(`${path} is ${stat.size} bytes; the manifest says ${bytes}`);
  }
  for (const path of present(dir)) {
    if (path !== MANIFEST && !listed.has(path)) throw new SiteError(`${path} is in the bundle but not in its manifest`);
  }
  if (!/\.(?:qml|ljos)$/.test(entry) || !listed.has(entry)) throw new SiteError(`the entry ${entry} is not a listed document`);
  if (theme !== undefined && !listed.has(theme)) throw new SiteError(`the theme ${theme} is not a listed file`);

  // The project's own modules, each once and each where its qmldir says,
  // and none of a name ljos-web provides: `ljos-web/QtQuick/Shapes` is the
  // runtime's module whatever the bundle holds, so one name would be two
  // modules and the manifest could leave the runtime's out.
  const offered = new Map(provided().modules.map((entry) => [entry.module, entry]));
  const own = new Set();
  const named = new Set();
  for (const { module, qmldir: file } of modules) {
    if (posix.basename(file) !== "qmldir" || !listed.has(file)) throw new SiteError(`${module}'s qmldir ${file} is not a listed qmldir`);
    const said = qmldir(readFileSync(join(dir, file), "utf8"));
    if (said.module !== module) throw new SiteError(`${file} declares ${said.module ?? "no module"}; the manifest says ${module}`);
    for (const type of said.files) {
      const path = within(file, type);
      if (path === null) throw new SiteError(`${file} names ${type}, which is outside the bundle`);
      if (!listed.has(path)) throw new SiteError(`${file} names ${path}, which is not listed`);
    }
    if (own.has(module)) throw new SiteError(`${module} is in modules twice: two directories would claim it`);
    if (offered.has(module)) throw new SiteError(`${module} is the project's own and a module ljos-web provides: one name would be two modules`);
    own.add(module);
    named.add(file);
  }
  // The compiler finds modules by the qmldirs below the root: one the
  // manifest does not name would be a module it hides.
  for (const file of listed) {
    if (posix.basename(file) !== "qmldir" || named.has(file)) continue;
    const { module } = qmldir(readFileSync(join(dir, file), "utf8"));
    if (module) throw new SiteError(`${file} declares module ${module}, which modules does not name`);
  }

  for (const { block, file } of manifest.blocks ?? []) {
    if (!listed.has(file)) throw new SiteError(`the block ${block}'s file ${file} is not a listed file`);
  }
  for (const { path } of manifest.left_out ?? []) {
    if (listed.has(path)) throw new SiteError(`${path} is said to be left out but is in the bundle`);
  }

  // What it takes from ljos-web, sorted and once, each provided by it.
  imports.forEach((module, index) => {
    if (index > 0 && imports[index - 1] >= module) throw new SiteError(`imports is not sorted, each once: ${imports[index - 1]} before ${module}`);
    if (own.has(module)) throw new SiteError(`${module} is in imports and is the project's own`);
    if (!offered.has(module)) throw new SiteError(`it imports ${module}, which ljos-web does not provide (\`ljos-web modules\` lists what it does)`);
  });
  // What the compiler would read for a path import is the bundle's too: the
  // manifest's promise holds only if it never reads past what is listed, and
  // so is what the bundler reads as it is (`readsImports`).
  const read = importsOf(dir, [...listed].filter(readsImports), qmlc);
  const hold = (path, target) => {
    // Vite reads a `?` or `#` and what follows (`./types.json?raw`) as how
    // to load the file before it, as its own `cleanUrl` does. Its CSS
    // resolvers can still read the whole target as a path, so what climbs
    // past one (`mark.svg?/../../secret.png`) is outside the bundle too.
    const file = target.replace(/[?#].*$/s, "") || target;
    const at = within(path, file);
    if (at === null || within(path, target) === null) throw new SiteError(`${path} imports ${target}, which is outside the bundle`);
    const directory = at === "." || [...listed].some((file) => file.startsWith(`${at}/`));
    if (!listed.has(at) && !directory) throw new SiteError(`${path} imports ${target}, which is not listed`);
  };
  for (const { file: path, paths } of read) {
    for (const target of paths) hold(path, target);
  }
  // A stylesheet a module imports is the bundler's to read too: it inlines
  // what an `@import` names and copies what a `url()` or an `image-set()`
  // names into the site.
  for (const path of listed) {
    if (!/\.(?:css|pcss|postcss)$/.test(path)) continue;
    for (const target of stylesheetTargets(readFileSync(join(dir, path), "utf8"))) hold(path, target);
  }
  // A bare specifier a module names is a package's, which the bundler
  // finds outside the bundle, never a listed file or directory of its name.
  for (const { file: path, packages = [] } of read) {
    if (packages.length) throw new SiteError(`${path} imports the package ${packages[0]}; a site imports only its own files and the modules ljos-web provides`);
  }
  // A glob the bundler expands when it builds (`` import(`./pages/${name}.js`) ``,
  // `import.meta.glob`) reads every file it matches: what it is written out
  // to before its first wildcard has to stay in the bundle, and what follows
  // may not climb back out.
  for (const { file: path, globs } of read) {
    if (!Array.isArray(globs)) throw new SiteError(`${qmlc} does not list what the bundler expands: it is older than this ljos-web`);
    for (const glob of globs) {
      const patterns = expanded(glob);
      if (patterns === null) throw new SiteError(`${path} imports ${glob}, which has more alternatives than the preflight reads, or nests deeper`);
      for (const pattern of patterns) {
        // A scheme is no path, wherever the wildcard after it starts: in
        // `https:*` its head would read as the importer's own directory.
        if (/^[a-z][a-z0-9+.-]*:/i.test(pattern)) throw new SiteError(`${path} imports ${glob}, which is outside the bundle`);
        const parts = pattern.split("/");
        const wild = parts.findIndex((part) => /[*?[\]{}()]/.test(part));
        const head = wild < 0 ? pattern : parts.slice(0, wild).join("/") || (pattern.startsWith("/") ? "/" : ".");
        const at = within(path, head);
        if (at === null || (wild >= 0 && parts.slice(wild).includes(".."))) throw new SiteError(`${path} imports ${glob}, which is outside the bundle`);
        const directory = at === "." || [...listed].some((file) => file.startsWith(`${at}/`));
        if (!listed.has(at) && !directory) throw new SiteError(`${path} imports ${glob}, which is not listed`);
      }
    }
  }
  for (const { file: path, modules: taken } of read) {
    for (const module of taken) {
      if (!own.has(module) && !imports.includes(module)) throw new SiteError(`${path} imports ${module}, which the manifest neither lists as a module nor imports`);
    }
  }
  return { manifest, needs: imports.map((module) => offered.get(module)).filter((entry) => entry.needs.length > 0) };
}

// What a stylesheet names that the bundler reads from disk, as Vite 8.3.6
// reads it and again as CSS does.
//
// Vite's own PostCSS parses the stylesheet (one it cannot parse fails the
// build, so it names nothing), and in what it finds:
//
// - an `@import`'s target is the first string or `url()` of its prelude as
//   postcss-import, which Vite inlines imports with, reads it through
//   postcss-value-parser (`postcssImportUri`); what follows (`layer()`,
//   `supports()`, a media query) is a condition, not a file;
// - in a declaration's value, the only place Vite's url rewrite looks
//   (PostCSS's `walkDecls`), a target is what its `cssUrlRE` matches
//   (`viteUrls`) and each candidate its `cssImageSetRE` and `parseSrcset`
//   find (`viteImageSets`), in the value's text, its strings too, held as
//   its `doUrlReplace` hands it on: trimmed of every space JavaScript trims,
//   unquoted, `\` before a non-word character unescaped, then decoded as a
//   URL, `%20` a space, as its `decodeURIIfPossible` does.
//
// Each reader leaves what it leaves, as it tests it: the url rewrite an
// address (`https://`, in lower case, `//host`, `data:`), a fragment
// (`#gradient`) and what starts like a function call (`var(--mark)`,
// `logo(1).png`), before it unescapes (`urlLeft`); postcss-import an address
// in any case, a target with a query and a stylesheet in a `data:` URL
// (`importLeft`). A bare `@import "base.css"` is relative, as CSS has it and
// as Vite tries first.
//
// The stylesheet is also read as CSS Syntax Level 3 reads it (`cssTokens`),
// into rules, at-rules and declarations, and what its `url()`s and
// `@import`s name as CSS reads their escapes is held too, as a path only:
// where the two readings could differ this one names more. An escaped name
// (`\75 rl(`) counts as the one it spells, and an `@import` counts wherever
// it is, though postcss-import inlines only those at the top.
export function stylesheetTargets(text) {
  const found = new Set();
  const asset = (written) => {
    if (!urlLeft(written)) found.add(decodedUri(written.replace(/\\(\W)/g, "$1")));
  };
  const imported = (uri) => {
    if (!importLeft(uri)) found.add(uri);
  };
  // What CSS reads where Vite may read something else is held only as a
  // path: never an address, a fragment or a function, in any case.
  const path = (target) => !(target === "" || target.startsWith("#") || target.startsWith("//") || /^[a-z][a-z0-9+.-]*:/i.test(target) || /^[A-Z_][.\w-]*\(/i.test(target));
  // A value's strings are read again, as text, for what they name; each
  // pass reads a string strictly inside the one before.
  const valued = (tokens, close, from, to) => {
    const values = [[tokens, close, from, to]];
    while (values.length > 0) {
      const [all, ends, start, end] = values.pop();
      for (const target of urlsIn(all, ends, start, end)) if (path(target) && !urlLeft(target)) found.add(decodedUri(target));
      for (let at = start; at < end; at++) {
        if (all[at].type !== "string" && all[at].type !== "bad-string") continue;
        const held = cssTokens(all[at].inner, false);
        values.push([held, blocksOf(held), 0, held.length]);
      }
    }
  };
  const tokens = cssTokens(text, true);
  const close = blocksOf(tokens);
  for (const [kind, from, to] of statementsOf(tokens, close)) {
    if (kind === "declaration") {
      valued(tokens, close, from, to);
      continue;
    }
    const first = significant(tokens, from, to);
    const target = first < to ? resource(tokens, first, close) : null;
    if (target && path(target.value)) imported(target.value);
  }
  for (const [kind, written] of postcssStatements(text)) {
    if (kind === "import") {
      const uri = postcssImportUri(written);
      if (uri !== null) imported(uri);
      continue;
    }
    const own = cssTokens(written, false);
    valued(own, blocksOf(own), 0, own.length);
    for (const [from, to] of viteUrls(written)) asset(unquoted(written.slice(from, to).trim()));
    for (const [image, rewritten] of viteImageSets(written)) {
      const urls = [...viteUrls(image)];
      if (urls.length === 0) {
        if (!/(?:gradient|element|cross-fade|image)\(/.test(image)) asset(unquoted(image));
        continue;
      }
      // Vite matches a candidate's `url()` again, its spaces folded, once
      // the value's own `url()`s are rewritten: what it reads then is what
      // the value's match left or passed by (a `\` and a line end, which
      // folding makes an escaped space). One it took and could not resolve
      // it reads again folded, but that one is held as written, and a
      // target the bundle does not list is refused.
      if (rewritten) for (const [from, to] of urls) asset(unquoted(image.slice(from, to).trim()));
    }
  }
  return [...found];
}

// A target without the quotes Vite takes off: the first and last character,
// when the first is a quote, as its `doUrlReplace` takes them.
const unquoted = (target) => (target[0] === '"' || target[0] === "'" ? target.slice(1, -1) : target);

// What Vite's url rewrite leaves as written, as its `skipUrlReplacer` tests
// the target unquoted, before it unescapes. Its address is a scheme of lower
// case letters or none and `//` (`HTTPS://h` and `x:/h` it resolves as
// paths), and its function call any name and `(` (`logo(1).png`, but not
// `logo\(1\).png`). An empty target names no file.
const urlLeft = (target) => target === "" || /^([a-z]+:)?\/\//.test(target) || /^\s*data:/i.test(target) || target[0] === "#" || /^[A-Z_][.\w-]*\(/i.test(target);

// What postcss-import leaves to the browser, as its `isProcessableURL`
// tests it: an address of a scheme of letters or none and `//`, in any case,
// and a target with a query, as a URL reads one; and what it inlines without
// reading a file, a stylesheet in a `data:` URL (its `isValidDataURL`).
const importLeft = (uri) => {
  if (uri === "" || /^(?:[a-z]+:)?\/\//i.test(uri) || /^data:text\/css(?:;(?:base64|plain))?,/i.test(uri)) return true;
  try {
    return new URL(uri, "https://example.com").search !== "";
  } catch {
    return false;
  }
};

// Vite's PostCSS, the one its CSS plugin parses stylesheets with.
let postcss;
const vitePostcss = () => (postcss ??= createRequire(import.meta.resolve("vite"))("postcss"));

// The declarations' values (`["declaration", value]`, its comments taken
// out, as Vite's url rewrite reads `declaration.value`) and the `@import`s'
// preludes (`["import", params]`) of a stylesheet as PostCSS parses it. One
// PostCSS cannot parse fails Vite's build, so it names nothing. The nodes
// are kept on a list, not recursed into, so no nesting is too deep to walk.
function* postcssStatements(text) {
  let root;
  try {
    root = vitePostcss().parse(text);
  } catch {
    return;
  }
  const nodes = [root];
  while (nodes.length > 0) {
    const node = nodes.pop();
    if (node.type === "decl") yield ["declaration", node.value];
    else if (node.type === "atrule" && node.name.toLowerCase() === "import") yield ["import", node.params];
    for (const child of node.nodes ?? []) nodes.push(child);
  }
}

// Where what Vite 8.3.6's `cssUrlRE` matches in `text` has its group, as
// `[from, to]` (its quotes and spaces kept):
//
//   /(?<!@import\s+)(?<=^|[^\w\-\u0080-\uffff])url\((\s*('[^']+'|"[^"]+")\s*|(?:\\.|[^'")\\])+)\)/
//
// matched again after each match, as its `asyncReplace` does. The pattern
// takes time to the square of a run of unclosed `url(`s; here where each
// kind of run ends is found once, from the right, so it is one pass.
// Neither alternative can backtrack to another end: a quoted one ends at
// its first closing quote, an unquoted one at the first quote, `)`, or `\`
// before a line end or the end, that no escape takes.
function* viteUrls(text) {
  const n = text.length;
  const space = (c) => /\s/.test(c);
  const stop = new Int32Array(n + 2).fill(n);
  const nextSingle = new Int32Array(n + 2).fill(n);
  const nextDouble = new Int32Array(n + 2).fill(n);
  const nextSolid = new Int32Array(n + 2).fill(n);
  for (let i = n - 1; i >= 0; i--) {
    const c = text[i];
    if (c === "'" || c === '"' || c === ")") stop[i] = i;
    else if (c === "\\") stop[i] = i + 1 < n && !/[\n\r\u2028\u2029]/.test(text[i + 1]) ? stop[i + 2] : i;
    else stop[i] = stop[i + 1];
    nextSingle[i] = c === "'" ? i : nextSingle[i + 1];
    nextDouble[i] = c === '"' ? i : nextDouble[i + 1];
    nextSolid[i] = space(c) ? nextSolid[i + 1] : i;
  }
  const word = (c) => /[\w-]/.test(c) || c.charCodeAt(0) >= 0x80;
  for (let at = text.indexOf("url("); at >= 0; at = text.indexOf("url(", at + 1)) {
    if (at > 0 && word(text[at - 1])) continue;
    let before = at;
    while (before > 0 && space(text[before - 1])) before--;
    if (before < at && before >= 7 && text.slice(before - 7, before) === "@import") continue;
    const from = at + 4;
    let end = -1;
    const quote = nextSolid[from];
    if (text[quote] === "'" || text[quote] === '"') {
      const closing = (text[quote] === "'" ? nextSingle : nextDouble)[quote + 1];
      const after = closing < n ? nextSolid[closing + 1] : n;
      if (closing > quote + 1 && after < n && text[after] === ")") end = after;
    } else if (stop[from] > from && stop[from] < n && text[stop[from]] === ")") end = stop[from];
    if (end < 0) continue;
    yield [from, end];
    at = end;
  }
}

// What Vite 8.3.6's `cssImageSetRE` matches in `text`,
//
//   /(?<=image-set\()((?:[\w-]{1,256}\([^)]*\)|[^)])*)(?=\))/
//
// matched again after each match, as its `asyncReplace` does, each match's
// candidates' images as its `parseSrcset` reads them (`srcsetImages`), as
// `[image, rewritten]`. The
// pattern can backtrack; here each match is walked once. At each character
// it takes a name of at most 256 word characters, its `(` and all to the
// next `)` where it can, and otherwise the one character, and it ends at a
// `)` it did not take; with none left, the pattern backs off to the last
// `)` it took. With no `)` after an `image-set(` no match is left at all.
//
// The value is read as written and again with each `url()` Vite rewrites
// put as the name it rewrites it to: a `url()` with a `)` in its quotes ends
// a match there as written, and past that once rewritten.
function* viteImageSets(text) {
  for (const [value, rewritten] of [[text, false], [viteRewritten(text), true]]) {
    const n = value.length;
    const nameEnd = new Int32Array(n + 1).fill(n);
    const nextClose = new Int32Array(n + 1).fill(n);
    for (let i = n - 1; i >= 0; i--) {
      nameEnd[i] = /[\w-]/.test(value[i]) ? nameEnd[i + 1] : i;
      nextClose[i] = value[i] === ")" ? i : nextClose[i + 1];
    }
    for (let at = value.indexOf("image-set("); at >= 0; ) {
      const from = at + "image-set(".length;
      let end = -1;
      let taken = -1;
      for (let p = from; p < n; ) {
        if (value[p] === ")") {
          end = p;
          break;
        }
        const name = nameEnd[p];
        if (name > p && name - p <= 256 && value[name] === "(" && nextClose[name] < n) {
          taken = nextClose[name];
          p = taken + 1;
        } else p++;
      }
      if (end < 0) end = taken;
      if (end < 0) break;
      for (const image of srcsetImages(value.slice(from, end))) yield [image, rewritten];
      at = value.indexOf("image-set(", end);
    }
  }
}

// `text` with each `url()` Vite's url rewrite takes put as `url(#)`, which
// stands for the name it rewrites it to (`__VITE_ASSET__…__`, without a
// quote, `)` or space) and which it leaves.
function viteRewritten(text) {
  let out = "";
  let last = 0;
  for (const [from, to] of viteUrls(text)) {
    if (urlLeft(unquoted(text.slice(from, to).trim()))) continue;
    out += `${text.slice(last, from)}#`;
    last = to;
  }
  return out + text.slice(last);
}

// The images of an `image-set()`'s candidates in `text` as Vite 8.3.6's
// `parseSrcset` reads them, each trimmed: what its spaces (and a `\t`, `\n`,
// `\f` or `\r` written out) fold to one, then its `imageCandidateRegex`.
const imageCandidates = /(?:^|\s|(?<=,))(?<url>[\w-]+\([^)]*\)|"[^"]*"|'[^']*'|[^,]\S*[^,])\s*(?:\s(?<descriptor>[\w.][^,]+))?(?:,|$)/g;
function srcsetImages(text) {
  const folded = text
    .trim()
    .replace(/(?: |\\t|\\n|\\f|\\r)+/g, " ")
    .replace(/,\s+/, ", ")
    .replaceAll(/\s+/g, " ");
  return Array.from(folded.matchAll(imageCandidates), ({ groups }) => groups.url.trim()).filter((url) => url !== "");
}

// The target postcss-import 16 takes from an `@import`'s prelude, or null
// where it takes none: the prelude's first node as postcss-value-parser 4
// reads it, a string's text as written (no escape read, over a line end
// too), or a `url()`'s first node. Value-parser calls each character up to
// U+0020 a space, U+000B too, and reads a lower case `url(` not followed by
// a quote to its first `)` no odd run of `\` escapes, trimmed of those
// spaces; any other `url(` holds nodes, the first of them its target.
function postcssImportUri(params) {
  const n = params.length;
  const space = (at) => params.charCodeAt(at) <= 32;
  // Where the string or `url(` opened before `from` closes with `close`:
  // its first `close` not escaped, else the end.
  const closing = (from, close) => {
    for (let end = params.indexOf(close, from); end >= 0; end = params.indexOf(close, end + 1)) {
      let escapes = 0;
      while (params[end - 1 - escapes] === "\\") escapes++;
      if (escapes % 2 === 0) return end;
    }
    return n;
  };
  // Where a word from `from` ends: at a space, a quote, `,`, `:`, `/`, `(`
  // and, in a function, `)`; a `\` takes the character after it.
  const word = (from, inside) => {
    let end = from;
    do {
      if (params[end] === "\\") end++;
      end++;
    } while (end < n && !(space(end) || "'\",:/(".includes(params[end]) || (inside && params[end] === ")")));
    return end;
  };
  let at = 0;
  for (;;) {
    while (at < n && space(at)) at++;
    if (!params.startsWith("/*", at)) break;
    const end = params.indexOf("*/", at + 2);
    if (end < 0) return null;
    at = end + 2;
  }
  if (at >= n) return null;
  if (params[at] === '"' || params[at] === "'") return params.slice(at + 1, closing(at + 1, params[at])) || null;
  if ("/,:(".includes(params[at])) return null;
  const name = params.slice(at, word(at, false));
  const open = at + name.length;
  if (params[open] !== "(" || !/^url$/i.test(name)) return null;
  let first = open + 1;
  while (first < n && space(first)) first++;
  if (first >= n) return null;
  const c = params[first];
  if (name === "url" && c !== '"' && c !== "'") {
    let last = closing(first, ")") - 1;
    while (last > open && space(last)) last--;
    return last > open ? params.slice(first, last + 1) : null;
  }
  if (c === '"' || c === "'") return params.slice(first + 1, closing(first + 1, c)) || null;
  if (params.startsWith("/*", first)) {
    const end = params.indexOf("*/", first + 2);
    return params.slice(first + 2, end < 0 ? n : end) || null;
  }
  if ("/,:".includes(c)) return c;
  if (c === "(" || c === ")") return null;
  return params.slice(first, word(first, true));
}

const decodedUri = (text) => {
  try {
    return decodeURI(text);
  } catch {
    return text;
  }
};

// The index of the first token from `from` that is not whitespace.
function significant(tokens, from, to) {
  while (from < to && tokens[from].type === "ws") from++;
  return from;
}

// The string or `url()` token at `at`, or the string a `url(` function holds
// first, else null.
function resource(tokens, at, close) {
  const token = tokens[at];
  if (token.type === "string" || token.type === "url") return token;
  if (token.type === "function" && token.value.toLowerCase() === "url") {
    const first = significant(tokens, at + 1, close[at]);
    if (first < close[at] && tokens[first].type === "string") return tokens[first];
  }
  return null;
}

// What the `url()`s of a declaration's value from `from` to `to` name as
// CSS reads them: an unquoted one trimmed as Vite trims it, a quoted one as
// it is. An `image-set()`'s candidates are read only as Vite reads them
// (`viteImageSets`): the text it matches them in is not CSS's.
function* urlsIn(tokens, close, from, to) {
  for (let at = from; at < to; at++) {
    const token = tokens[at];
    if (token.type === "url") yield token.value.trim();
    else if (token.type === "function" && token.value.toLowerCase() === "url") {
      const target = resource(tokens, at, close);
      if (target) yield target.value;
    }
  }
}

// The statements of a stylesheet, its blocks found as CSS Syntax Level 3
// consumes a block's contents: `["import", from, to]` for an `@import`'s
// prelude and `["declaration", from, to]` for a declaration. A run of tokens
// up to its `;`, or to a `{}` block, is a rule when it has the block (a
// selector, nested or not, or an at-rule) and otherwise, when it is no
// at-rule, a declaration, as PostCSS, which Vite walks declarations with,
// takes it: whatever its name starts with (`*background:`, `#color:`, the
// old hacks) and wherever its colon is. One PostCSS would refuse for having
// no colon fails Vite's build, so it is read too, whole. A custom
// property's value may hold a `{}` block once its colon is passed; PostCSS
// knows one by its first word starting `--`, `-->x` too. The blocks are
// kept on a list, not recursed into, so no nesting is too deep to read.
function* statementsOf(tokens, close) {
  const blocks = [[0, tokens.length]];
  while (blocks.length > 0) {
    let [at, end] = blocks.pop();
    while (at < end) {
      const token = tokens[at];
      if (token.type === "ws" || token.type === ";") {
        at++;
        continue;
      }
      const custom = token.type === "cdc" || (token.type === "ident" && token.value.startsWith("--"));
      let stop = at;
      let colon = false;
      while (stop < end && tokens[stop].type !== ";" && !(tokens[stop].type === "{" && !(custom && colon))) {
        colon ||= tokens[stop].type === ":";
        stop = (close[stop] ?? stop) + 1;
      }
      const block = stop < end && tokens[stop].type === "{";
      if (token.type === "at") {
        if (token.value.toLowerCase() === "import") yield ["import", at + 1, stop];
      } else if (!block) yield ["declaration", at, Math.min(stop, end)];
      if (block) {
        blocks.push([stop + 1, close[stop]]);
        at = close[stop] + 1;
      } else at = stop + 1;
    }
  }
}

// For each token that opens a block (`(`, `[`, `{` or a function), the index
// of the token that closes it, or the end where it is never closed. A closer
// that does not close the innermost open block is a token like any other,
// as CSS reads it.
function blocksOf(tokens) {
  const close = [];
  const open = [];
  const closes = { ")": ["(", "function"], "]": ["["], "}": ["{"] };
  for (let at = 0; at < tokens.length; at++) {
    const type = tokens[at].type;
    if (type === "(" || type === "[" || type === "{" || type === "function") open.push(at);
    else if (open.length > 0 && closes[type]?.includes(tokens[open.at(-1)].type)) close[open.pop()] = at;
  }
  for (const at of open) close[at] = tokens.length;
  return close;
}

const isNewline = (c) => c === "\n" || c === "\r" || c === "\f";
const isSpace = (c) => c === " " || c === "\t" || isNewline(c);
const isDigit = (c) => c >= "0" && c <= "9";
const isHex = (c) => isDigit(c) || (c >= "a" && c <= "f") || (c >= "A" && c <= "F");
const isNameStart = (c) => c !== undefined && ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_" || c.charCodeAt(0) >= 0x80);
const isName = (c) => isNameStart(c) || isDigit(c) || c === "-";
const isNonPrintable = (c) => {
  const code = c.charCodeAt(0);
  return code <= 0x08 || code === 0x0b || (code >= 0x0e && code <= 0x1f) || code === 0x7f;
};

// A stylesheet's tokens, as CSS Syntax Level 3 §4 consumes them, in one
// pass: no token reads past where it ends, so a text of any shape is read
// in time linear in its length. Each token keeps where it is (`from`,
// `to`); a string's and a `url()`'s also keep what is inside as written
// (`inner`) beside its `value` as CSS reads it. `comments` false reads `/*`
// as text, as what a string holds is. A comment is dropped, and so are
// numbers' parts this has no use for.
export function cssTokens(css, comments = true) {
  const tokens = [];
  const n = css.length;
  const validEscape = (at) => css[at] === "\\" && !isNewline(css[at + 1]);
  const startsIdent = (at) => {
    if (css[at] === "-") return isNameStart(css[at + 1]) || css[at + 1] === "-" || validEscape(at + 1);
    return isNameStart(css[at]) || validEscape(at);
  };
  const startsNumber = (at) => {
    let c = css[at];
    if (c === "+" || c === "-") c = css[++at];
    return isDigit(c) || (c === "." && isDigit(css[at + 1]));
  };
  // The escape at `at` (its `\`): what it reads as, and where it ends.
  const escape = (at) => {
    at++;
    if (at >= n) return ["�", at];
    if (isHex(css[at])) {
      let end = at;
      while (end < n && end - at < 6 && isHex(css[end])) end++;
      let code = Number.parseInt(css.slice(at, end), 16);
      if (code === 0 || (code >= 0xd800 && code <= 0xdfff) || code > 0x10ffff) code = 0xfffd;
      if (css[end] === "\r" && css[end + 1] === "\n") end += 2;
      else if (isSpace(css[end])) end++;
      return [String.fromCodePoint(code), end];
    }
    const code = css.codePointAt(at);
    return [String.fromCodePoint(code), at + (code > 0xffff ? 2 : 1)];
  };
  const name = (at) => {
    let out = "";
    for (;;) {
      if (isName(css[at])) out += css[at++];
      else if (validEscape(at)) {
        const [char, end] = escape(at);
        out += char;
        at = end;
      } else return [out, at];
    }
  };
  const string = (at) => {
    const quote = css[at];
    let value = "";
    let end = at + 1;
    for (;;) {
      if (end >= n) return { type: "string", value, inner: css.slice(at + 1, end), to: end };
      const c = css[end];
      if (c === quote) return { type: "string", value, inner: css.slice(at + 1, end), to: end + 1 };
      if (isNewline(c)) return { type: "bad-string", value, inner: css.slice(at + 1, end), to: end };
      if (c === "\\") {
        if (end + 1 >= n) end++;
        else if (isNewline(css[end + 1])) end += css[end + 1] === "\r" && css[end + 2] === "\n" ? 3 : 2;
        else {
          const [char, next] = escape(end);
          value += char;
          end = next;
        }
        continue;
      }
      value += c;
      end++;
    }
  };
  // An unquoted `url(`, from after its `(`.
  const url = (open) => {
    let end = open;
    let value = "";
    while (isSpace(css[end])) end++;
    for (;;) {
      if (end >= n) return { type: "url", value, inner: css.slice(open, end), to: end };
      const c = css[end];
      if (c === ")") return { type: "url", value, inner: css.slice(open, end), to: end + 1 };
      if (isSpace(c)) {
        const spaces = end;
        while (isSpace(css[end])) end++;
        if (end >= n) return { type: "url", value, inner: css.slice(open, spaces), to: end };
        if (css[end] === ")") return { type: "url", value, inner: css.slice(open, spaces), to: end + 1 };
        break;
      }
      if (c === '"' || c === "'" || c === "(" || isNonPrintable(c)) break;
      if (c === "\\") {
        if (!validEscape(end)) break;
        const [char, next] = escape(end);
        value += char;
        end = next;
        continue;
      }
      value += c;
      end++;
    }
    // A bad url: what is left of it, to its `)`, names nothing.
    while (end < n && css[end] !== ")") end = validEscape(end) ? escape(end)[1] : end + 1;
    return { type: "bad-url", value: "", inner: "", to: Math.min(end + 1, n) };
  };
  const identLike = (at) => {
    const [value, end] = name(at);
    if (css[end] !== "(") return { type: "ident", value, to: end };
    if (value.toLowerCase() === "url") {
      let quote = end + 1;
      while (isSpace(css[quote])) quote++;
      if (css[quote] !== '"' && css[quote] !== "'") return url(end + 1);
    }
    return { type: "function", value, to: end + 1 };
  };
  const numeric = (at) => {
    let end = at;
    if (css[end] === "+" || css[end] === "-") end++;
    while (isDigit(css[end])) end++;
    if (css[end] === "." && isDigit(css[end + 1])) {
      end++;
      while (isDigit(css[end])) end++;
    }
    if ((css[end] === "e" || css[end] === "E") && (isDigit(css[end + 1]) || ((css[end + 1] === "+" || css[end + 1] === "-") && isDigit(css[end + 2])))) {
      end += 2;
      while (isDigit(css[end])) end++;
    }
    if (startsIdent(end)) end = name(end)[1];
    else if (css[end] === "%") end++;
    return { type: "number", to: end };
  };
  for (let at = 0; at < n; ) {
    const c = css[at];
    let token;
    if (comments && c === "/" && css[at + 1] === "*") {
      const end = css.indexOf("*/", at + 2);
      at = end < 0 ? n : end + 2;
      continue;
    }
    if (isSpace(c)) {
      let end = at + 1;
      while (isSpace(css[end])) end++;
      token = { type: "ws", to: end };
    } else if (c === '"' || c === "'") token = string(at);
    else if (c === "#" && (isName(css[at + 1]) || validEscape(at + 1))) token = { type: "hash", to: name(at + 1)[1] };
    else if ("()[]{},:;".includes(c)) token = { type: c, to: at + 1 };
    else if ((c === "+" || c === "." || c === "-") && startsNumber(at)) token = numeric(at);
    else if (c === "-" && css.startsWith("-->", at)) token = { type: "cdc", to: at + 3 };
    else if (c === "<" && css.startsWith("<!--", at)) token = { type: "cdo", to: at + 4 };
    else if (c === "@" && startsIdent(at + 1)) {
      const [value, end] = name(at + 1);
      token = { type: "at", value, to: end };
    } else if (isDigit(c)) token = numeric(at);
    else if (startsIdent(at)) token = identLike(at);
    else token = { type: "delim", to: at + 1 };
    token.from = at;
    tokens.push(token);
    at = token.to;
  }
  return tokens;
}

// Where Qt's QML modules are, as the Vite plugin looks for them.
function qtRoots(qt) {
  if (qt) return [qt].flat();
  const elsewhere = process.env.QML_IMPORT_PATH?.split(":") ?? [];
  return [...elsewhere, process.env.QT_INSTALL_QML ?? installed().qml].filter(Boolean);
}

// The theme the site reads, as ljos-ui's `docs/theme.md` has it: the
// manifest's `theme` is the named file; without one, the `theme.json`
// nearest the entry among the listed files, up to the bundle's top. Checked
// before anything is built: a refused theme refuses the site, with each of
// its mistakes as `file:line:column: message`.
function themeOf(dir, manifest, qmlc) {
  const listed = new Set(manifest.files.map(({ path }) => path));
  const file = manifest.theme ?? findTheme(listed, manifest.entry);
  if (!file) return null;
  const ran = runCompiler(qmlc, ["--theme", file], { cwd: dir, encoding: "utf8" });
  if (ran.error) throw new SiteError(`could not run ${qmlc}: ${ran.error.message}`);
  if (ran.status !== 0) throw new SiteError(`the theme ${file} is refused:\n${ran.stderr.trim()}`);
  return file;
}

// The commit of the ljos-web that `directory` is the runtime of, if it is a
// checkout of ljos-web. Installed in a host's `node_modules`, the repository
// git finds around it is the host's, whose commit says nothing of ljos-web.
export function builtWith(directory = runtime) {
  const git = (...args) => spawnSync("git", ["-C", directory, ...args], { encoding: "utf8" });
  const top = git("rev-parse", "--show-toplevel");
  if (top.status !== 0) return null;
  const own = join(top.stdout.trim(), "packages/runtime");
  if (!existsSync(own) || realpathSync(own) !== realpathSync(directory)) return null;
  const head = git("rev-parse", "HEAD");
  return head.status === 0 ? head.stdout.trim() : null;
}

// Puts the built site at `from` where `out` is, whole: copied beside it and
// renamed, so that whatever serves `out`, or a copy that fails, never meets
// half a site. A sibling, since a rename stays on one file system.
export function replaceSite(from, out, rename = renameSync) {
  mkdirSync(dirname(out), { recursive: true });
  const fresh = `${out}.new-${randomUUID()}`;
  const old = `${out}.old-${randomUUID()}`;
  try {
    cpSync(from, fresh, { recursive: true });
    const there = existsSync(out);
    if (there) rename(out, old);
    try {
      rename(fresh, out);
    } catch (error) {
      if (there) {
        try {
          rename(old, out);
        } catch {
          // It is the only copy of the last good site, so it stays, and is said.
          throw new SiteError(`${out} could not be replaced (${error.message}) or put back: the last good site is at ${old}`);
        }
      }
      throw error;
    }
    rmSync(old, { recursive: true, force: true });
  } finally {
    rmSync(fresh, { recursive: true, force: true });
  }
}

// Builds the site the bundle at `dir` describes into `out` (default: the
// bundle's path with `-site`). `qmlc` is the compiler (default `$QMLC`, then
// `qmlc` on the path), `qt` where Qt's QML modules are when not where Qt
// says, `with` the directories of QML modules that stand in for what ljos-web
// compiles from elsewhere (Ljos.Design's, from ljos-ui's
// `crates/ljos_design_qml/qml`), `styles` whose QML the controls are:
// Ljós's (`"ljos"`) unless Qt's (`"qt"`) are asked for. `liveShell`: true
// (or `{ site }`, the name a visitor's shell is kept under) for a site whose
// visitors may drop a shell of their own over its blocks (docs/LJOS_WEB.md
// A9); its compiler is written beside the page and fetched only on a drop.
// `offerModules` (default true): a part a ShellLoader fetches is compiled
// against the site's own modules (the plugin's option of the name, #452);
// false for a site whose parts need only the runtime's.
// `compat`: "keep" (the default) compiles the bundle's QML as written;
// "lower" lowers its Qt QML to Ljós's API first, each file with the files
// it names or none of them (docs/LJOS_WEB.md A35). Each file the pass kept
// as it is written is a warning, and the result's `kept`
// (`[{ file, cause }]`, by its path in the bundle).
// `prerender`: true (or `{ width, height }`, the page size it is made at)
// writes the page's HTML at build time — its text, links and structure in
// `index.html`, for a reader or a crawler with no script — and the page's
// script hydrates it, taking those elements over rather than making the
// page again (docs/LJOS_WEB.md, the prerender section). A live shell's
// page is its own host's to make, so the two are refused together. With
// `pages` (`[{ route, title, props }]`), the one entry is prerendered
// once per page — at its route (`/` is `index.html`, `/docs/` is
// `docs/index.html`), under its title, made with its `props` as the
// entry's own properties — and each page's script hydrates it with the
// same props, which its HTML carries. One build, one set of assets,
// every page's own HTML: a site of many pages is one shell that shows
// the page its route names. A page's `description` is its
// `<meta name="description">`. `prerender.sizes`
// (`[{ width, height, from }]`, narrowest first) makes each page once
// per window size, the stylesheet showing the one a browser of the
// reader's width is, and `prerender.schemes` (`["light", "dark"]`) once
// per colour scheme, shown as the browser asks or as the page's root
// says (`data-ljos-scheme`); the page hydrates the render shown;
// `prerender.inlineCode` says how the site's sheet sets rich text's inline
// `<code>`, if not as the runtime does (below). `head`
// is HTML put at the end of every page's `<head>`: a site's icons,
// metadata, and a script that says the reader's own scheme before the
// body is read. A prerendered page's script is asked for once its HTML
// has been painted. `css`: stylesheets the page carries after the
// runtime's own (`ljos-web/code.css`, whose `tok-*` rules colour the
// code a site's rich text holds through its `--ljos-code-*` theme).
// `metadata` (`{ origin, name, image, imageAlt, locale, twitter }`) is
// what a site says of itself to a search engine and to a link's preview,
// written into each page's HTML (prerendered or not) rather than by a
// script: with `origin` (`https://example.org`, the site's home, which a
// preview of it at another address names too), each page's canonical
// address and `og:url` (origin + route), a `sitemap.xml` of every page
// and a `robots.txt` that names it; with or without, each page's Open
// Graph title, description, type and image, the Twitter card, and a
// JSON-LD `WebPage`. A page of `prerender.pages` may say its own `image`,
// `imageAlt`, `type` (`"article"`) and `jsonLd` (what is written in place
// of the `WebPage`, or false for none). A `robots.txt` or `sitemap.xml`
// the bundle carries is the site's own, and is kept.
// `inspect`: a function of a file's path in the bundle (`Pantry/Basket.ljos`),
// true for each file compiled with where its objects are written, for a site
// whose readers look into one of its apps (an Observer on it); its places
// name each file by that path. Otherwise no file carries them.
// `defaultFamily`: the name of a face the site ships (in its `css` or its
// `head`) that Qt's default font, "Sans Serif", is drawn in, on the page and
// in its prerender: text that names no family is then set in the site's own
// face rather than in the reader's machine's sans-serif, which differs from
// one machine to the next. Without it the default family is the browser's.
// `compileCache`: a directory where the compiles of Qt's and Ljós's own QML
// are kept for the next build that names it, in this process or another
// (vite.js's option of that name); `$LJOS_WEB_COMPILE_CACHE` otherwise.
// What it wrote, and its size.
//
// A site's controls are Ljós's whether or not the machine that builds it
// has a Qt: the site is a Ljós application, which draws with Ljós's style
// natively, and a bundle builds to the same site on any machine. A style
// Ljós has none of (Imagine) is still the installed Qt's.
// The pages a prerender is asked for, held to their shape before
// anything is compiled: a route is a plain path below the site's root
// and names a directory (`/`, `/docs/`), each once.
function pagesOf(prerender) {
  if (typeof prerender !== "object" || prerender === null || prerender.pages === undefined) return null;
  const { pages } = prerender;
  if (!Array.isArray(pages) || pages.length === 0) throw new SiteError("prerender.pages is a list of pages, one at least");
  const seen = new Set();
  for (const page of pages) {
    if (typeof page !== "object" || page === null || typeof page.route !== "string" || !/^\/([A-Za-z0-9._~-]+\/)*$/.test(page.route) || page.route.split("/").some((part) => /^\.+$/.test(part))) {
      throw new SiteError(`a page's route is a plain path below the site ending in /, not ${JSON.stringify(page?.route)}`);
    }
    if (seen.has(page.route)) throw new SiteError(`the route ${page.route} is in prerender.pages twice`);
    seen.add(page.route);
    if (page.title !== undefined && typeof page.title !== "string") throw new SiteError(`the route ${page.route}'s title is not a string`);
    if (page.props !== undefined && (typeof page.props !== "object" || page.props === null || Array.isArray(page.props))) throw new SiteError(`the route ${page.route}'s props are not an object`);
    if (page.description !== undefined && typeof page.description !== "string") throw new SiteError(`the route ${page.route}'s description is not a string`);
    for (const key of ["image", "imageAlt", "type"]) {
      if (page[key] !== undefined && (typeof page[key] !== "string" || !page[key])) throw new SiteError(`the route ${page.route}'s ${key} is a string that says something, not ${JSON.stringify(page[key])}`);
    }
    if (page.type !== undefined && !/^[a-z][a-z0-9._:-]*$/.test(page.type)) throw new SiteError(`the route ${page.route}'s type is an Open Graph type such as "article", not ${JSON.stringify(page.type)}`);
    if (page.jsonLd !== undefined && page.jsonLd !== false && (typeof page.jsonLd !== "object" || page.jsonLd === null)) {
      throw new SiteError(`the route ${page.route}'s jsonLd is the JSON-LD written for it (an object or a list of them), or false for none, not ${JSON.stringify(page.jsonLd)}`);
    }
    if (page.centred !== undefined && page.centred !== false) throw new SiteError(`the route ${page.route}'s centred is false (a page that fills its window at every size) or not said, not ${JSON.stringify(page.centred)}`);
  }
  return pages;
}

// The sizes a page is prerendered at, narrowest first: each is the page a
// browser at least `from` wide is shown (its own width when not said; the
// narrowest is shown below its `from` too), picked by the stylesheet, so
// a reader's first paint is laid out for a window like theirs with no
// script, and the page hydrates the one shown. One size is a page of one.
// A size that is `centred` is a page whose content stands in a column
// that wide in the middle of the window: shown in a window wider or
// narrower than it was made at, its render stands in the middle too,
// where the page will put that column as it hydrates, rather than at the
// window's left — and, in a window narrower than the column, with the
// column's left edge at the window's. A page that fills its window at
// every size instead (a docs page, whose sidebar meets the window's
// edge) says `centred: false`, and its renders stand at the left.
function sizesOf(prerender) {
  if (typeof prerender !== "object" || prerender === null) return [{}];
  const { width, height, sizes } = prerender;
  const plain = (value, what) => {
    if (value !== undefined && !(typeof value === "number" && Number.isFinite(value) && value > 0)) throw new SiteError(`${what} is a number of pixels above 0, not ${JSON.stringify(value)}`);
  };
  plain(width, "prerender.width");
  plain(height, "prerender.height");
  if (sizes === undefined) return [{ ...(width !== undefined ? { width } : {}), ...(height !== undefined ? { height } : {}) }];
  if (width !== undefined || height !== undefined) throw new SiteError("prerender has sizes or a width and height, not both");
  if (!Array.isArray(sizes) || sizes.length === 0) throw new SiteError("prerender.sizes is a list of sizes, one at least");
  let last = -Infinity;
  return sizes.map((size, index) => {
    if (typeof size !== "object" || size === null) throw new SiteError(`prerender.sizes[${index}] is not a size`);
    plain(size.width, `prerender.sizes[${index}].width`);
    plain(size.height, `prerender.sizes[${index}].height`);
    if (size.width === undefined || size.height === undefined) throw new SiteError(`prerender.sizes[${index}] has no width or height`);
    if (size.from !== undefined && !(typeof size.from === "number" && Number.isFinite(size.from) && size.from >= 0)) throw new SiteError(`prerender.sizes[${index}].from is a width in pixels, not ${JSON.stringify(size.from)}`);
    const from = size.from ?? size.width;
    if (from <= last) throw new SiteError(`prerender.sizes are narrowest first: sizes[${index}] is shown from ${from}px, not past ${last}px`);
    if (size.centred !== undefined && !(typeof size.centred === "number" && Number.isFinite(size.centred) && size.centred > 0 && size.centred <= size.width)) throw new SiteError(`prerender.sizes[${index}].centred is the width in pixels of the column the page centres, at most the size's width, not ${JSON.stringify(size.centred)}`);
    last = from;
    return { width: size.width, height: size.height, from, ...(size.centred === undefined ? {} : { centred: size.centred }) };
  });
}

// The colour schemes a page is prerendered in: the page made as a
// browser asking for each would have it, so a reader asking for dark is
// first shown the dark page and no light one flashes before it. Light,
// where it is one of them, is shown to a browser that asks for neither.
// None said is one render, made as a browser asking for nothing.
function schemesOf(prerender) {
  if (typeof prerender !== "object" || prerender === null || prerender.schemes === undefined) return [undefined];
  const { schemes } = prerender;
  if (!Array.isArray(schemes) || schemes.length === 0 || schemes.some((scheme) => scheme !== "light" && scheme !== "dark") || new Set(schemes).size !== schemes.length) {
    throw new SiteError(`prerender.schemes is a list of "light" and "dark", each once, not ${JSON.stringify(schemes)}`);
  }
  return schemes.includes("light") ? ["light", ...schemes.filter((scheme) => scheme !== "light")] : schemes;
}

// Which of a page's renders the browser shows, as a stylesheet: each size
// from its `from` up to the next one's, and in each the scheme the reader
// asks for — the browser's, or the page's own where its root says one
// (`<html data-ljos-scheme="dark">`, set before the body is read by a
// page that lets its reader choose).
function rendersSheet(renders, sizes, centring) {
  const rules = [];
  for (const [index, { size, scheme }] of renders.entries()) {
    const { from } = sizes[size];
    const up = sizes[size + 1]?.from;
    // Up to the next size's start and not including it, so no width
    // between two whole pixels (a zoomed window's) falls between them.
    const below = up === undefined ? "" : `(width < ${up}px)`;
    const above = size === 0 ? "" : `(min-width: ${from}px)`;
    const when = [above, below].filter(Boolean);
    const at = (media, rule) => (media.length ? `@media ${media.join(" and ")} { ${rule} }` : rule);
    const shown = `[data-ljos-render="${index}"]`;
    // A render holds its root item (it is the item's containing block),
    // so a size wider than the window clips at the window's right edge
    // rather than scrolling the page sideways before it hydrates.
    // The render's root item is as wide as the size: in the middle of a
    // window of another width, by half of what the window is wider, and
    // never further left than puts the column at the window's left edge.
    const { centred, width } = sizes[size];
    if (centring && centred !== undefined) rules.push(at(when, `${shown} > .qq { left: max(calc(50% - ${width / 2}px), ${(centred - width) / 2}px); }`));
    if (scheme === undefined || renders.every((other) => other.size !== size || other.scheme === scheme)) {
      rules.push(at(when, `${shown} { display: block; }`));
    } else if (scheme === "light") {
      rules.push(at(when, `:root:not([data-ljos-scheme="dark"]) ${shown} { display: block; }`));
    } else {
      // Later than light's, and as specific: where both match, this wins.
      const light = `[data-ljos-render="${renders.findIndex((other) => other.size === size && other.scheme === "light")}"]`;
      rules.push(at([...when, "(prefers-color-scheme: dark)"], `:root:not([data-ljos-scheme]) ${light} { display: none; } :root:not([data-ljos-scheme]) ${shown} { display: block; }`));
      rules.push(at(when, `:root[data-ljos-scheme="dark"] ${shown} { display: block; }`));
    }
  }
  return `<style>\n      [data-ljos-render] { display: none; position: relative; width: 100%; height: 100%; overflow-x: clip; }\n      ${rules.join("\n      ")}\n    </style>`;
}

// A page's light and dark renders at one size that differ only in how
// the scheme draws it are one render: each colour that differs is a
// custom property, the light one where the reader is shown light and the
// dark one where they are shown dark (as `rendersSheet` decides it, so a
// reader's own pick on the root wins the same way), and so is an item
// shown in one scheme and not the other (a theme toggle's sun and moon).
// What an element says that differs (a toggle's "Use the dark theme") is
// the light one, with the dark one beside it for the page's script to say
// before it hydrates. A render is about as large as a page's reading, and
// two of a page do not share gzip's window: two renders a page need not
// carry are most of what it would first load. Anything else that differs
// (a word, a size, an element) keeps the two renders, each shown in its
// own scheme. Once hydrated, the page's own bindings write every colour
// and every item's visibility as they always did.
const COLOUR = /#[0-9a-fA-F]{3,8}\b|(?:rgb|hsl)a?\([^)]*\)/g;
const TAG = /(<[^>]*>)/;
const ATTRIBUTE = /\s([^\s="'>/]+)(?:="([^"]*)")?/g;
// What an element says rather than draws: the light words stand in a page
// with no script, which cannot switch the scheme either.
const SAID = /^(aria-[a-z]+|title|alt)$/;
// What a shape is painted in, said as an attribute of its own rather
// than in its style (`<path fill="#222">`): a custom property stands in
// one as it does in a style, so an icon drawn in the page's ink keeps
// the page one render.
const PAINT = /^(fill|stroke|stop-color|flood-color|lighting-color)$/;
const HIDDEN = "display: none";

// A name for what is `light` in the light scheme and `dark` in the dark.
function schemeName(named, light, dark) {
  const key = `${light}\n${dark}`;
  if (!named.has(key)) named.set(key, { name: `--ljos-scheme-${named.size}`, light, dark });
  return `var(${named.get(key).name})`;
}

// Two texts that match outside their colours as one, or null.
function shareColours(light, dark, named) {
  if (light === dark) return light;
  const words = light.split(COLOUR);
  const theirs = dark.split(COLOUR);
  if (words.length !== theirs.length || words.some((word, index) => word !== theirs[index])) return null;
  const ours = light.match(COLOUR);
  const other = dark.match(COLOUR);
  return words.reduce((shared, word, index) => shared + word + (index < ours.length ? (ours[index] === other[index] ? ours[index] : schemeName(named, ours[index], other[index])) : ""), "");
}

// An item's style in both schemes as one, or null: its colours, and its
// being hidden in one only. Only a positioned item (`.qq`) is shown by
// any display that is not none, so `block` stands for its own.
function shareStyle(light, dark, item, named) {
  const shared = shareColours(light, dark, named);
  if (shared !== null || !item) return shared;
  const ours = light.split(/;\s*/).filter(Boolean);
  const theirs = dark.split(/;\s*/).filter(Boolean);
  if (Math.abs(ours.length - theirs.length) !== 1) return null;
  const [longer, shorter] = ours.length > theirs.length ? [ours, theirs] : [theirs, ours];
  const drawn = (declaration) => declaration?.replace(COLOUR, "");
  const at = longer.findIndex((declaration, index) => drawn(declaration) !== drawn(shorter[index]));
  if (longer[at] !== HIDDEN) return null;
  // Light first, whichever scheme is the one that hides the item: else
  // the colours of an item shown in the light scheme alone would be the
  // dark scheme's in the light.
  const rest = longer.toSpliced(at, 1).join("; ");
  const both = ours.length > theirs.length ? shareColours(rest, shorter.join("; "), named) : shareColours(shorter.join("; "), rest, named);
  if (both === null) return null;
  const parts = both.split("; ");
  const display = ours.length > theirs.length ? schemeName(named, "none", "block") : schemeName(named, "block", "none");
  return `${parts.toSpliced(at, 0, `display: ${display}`).join("; ")};`;
}

// One start tag in both schemes as one, or null.
function shareTag(light, dark, named) {
  const name = /^<([^\s>/]+)/.exec(light)?.[1];
  if (!name || name !== /^<([^\s>/]+)/.exec(dark)?.[1]) return null;
  const ours = [...light.matchAll(ATTRIBUTE)];
  const theirs = [...dark.matchAll(ATTRIBUTE)];
  const end = (tag, found) => tag.slice(found.length ? found.at(-1).index + found.at(-1)[0].length : name.length + 1);
  if (ours.length !== theirs.length || end(light, ours) !== end(dark, theirs)) return null;
  const item = ours.some(([, key, value]) => key === "class" && value?.split(" ").includes("qq"));
  const said = [];
  let tag = `<${name}`;
  for (const [index, [, key, value]] of ours.entries()) {
    const [, otherKey, other] = theirs[index];
    if (key !== otherKey || (value === undefined) !== (other === undefined)) return null;
    let shared = value;
    if (value !== other) {
      if (key === "style") shared = shareStyle(value, other, item, named);
      else if (PAINT.test(key)) shared = shareColours(value, other, named);
      else if (SAID.test(key)) said.push([key, other]);
      else shared = null;
      if (shared === null) return null;
    }
    tag += value === undefined ? ` ${key}` : ` ${key}="${shared}"`;
  }
  if (said.length) tag += ` data-ljos-dark="${said.map(([key]) => key).join(" ")}"${said.map(([key, other]) => ` data-ljos-dark-${key}="${other}"`).join("")}`;
  return tag + end(light, ours);
}

// The one render the light and dark ones are, with what differs named in
// `named` (light and dark, by name), or null where they differ in more.
function shareSchemes(light, dark, named) {
  const ours = light.split(TAG);
  const theirs = dark.split(TAG);
  if (ours.length !== theirs.length) return null;
  let shared = "";
  let styleSheet = false;
  for (const [index, part] of ours.entries()) {
    const other = theirs[index];
    let both = part;
    if (part !== other) {
      if (index % 2 === 1) both = shareTag(part, other, named);
      else both = styleSheet ? shareColours(part, other, named) : null;
      if (both === null) return null;
    }
    if (index % 2 === 1) styleSheet = /^<style[\s>]/.test(part);
    shared += both;
  }
  return shared;
}

// The colours `shareSchemes` named, as the scheme shown says them.
function schemesSheet(named) {
  if (named.size === 0) return "";
  const say = (scheme) => [...named.values()].map((colour) => `${colour.name}: ${colour[scheme]};`).join(" ");
  return `<style>\n      :root { ${say("light")} }\n      @media (prefers-color-scheme: dark) { :root:not([data-ljos-scheme]) { ${say("dark")} } }\n      :root[data-ljos-scheme="dark"] { ${say("dark")} }\n    </style>`;
}

// The head a page is written with: what the site gives every page, and
// the page's own description.
const escapeText = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const escapeAttribute = (text) => escapeText(text).replaceAll('"', "&quot;");

// What `metadata` may say, held to its shape before anything is built.
// An origin is a scheme and a host, with no path: a page's address is
// the origin and its route, whatever base the site is served below, so
// a preview of it at another address still names its one home.
const METADATA = ["origin", "name", "image", "imageAlt", "locale", "twitter"];
const ORIGIN = /^https?:\/\/[A-Za-z0-9.-]+(?::\d+)?$/;
function metadataOf(metadata) {
  if (metadata === undefined || metadata === null) return null;
  if (typeof metadata !== "object" || Array.isArray(metadata)) throw new SiteError(`metadata is { ${METADATA.join(", ")} }, not ${JSON.stringify(metadata)}`);
  for (const [key, value] of Object.entries(metadata)) {
    if (!METADATA.includes(key)) throw new SiteError(`metadata has no ${key}: it is { ${METADATA.join(", ")} }`);
    if (value !== undefined && (typeof value !== "string" || !value)) throw new SiteError(`metadata.${key} is a string that says something, not ${JSON.stringify(value)}`);
  }
  if (metadata.origin !== undefined && !ORIGIN.test(metadata.origin)) {
    throw new SiteError(`metadata.origin is a scheme and host with no path or trailing "/" (such as "https://example.org"), not ${JSON.stringify(metadata.origin)}`);
  }
  if (metadata.locale !== undefined && !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(metadata.locale)) throw new SiteError(`metadata.locale is as Open Graph writes one ("en_US"), not ${JSON.stringify(metadata.locale)}`);
  if (metadata.twitter !== undefined && !/^@\w{1,15}$/.test(metadata.twitter)) throw new SiteError(`metadata.twitter is the site's account, "@name", not ${JSON.stringify(metadata.twitter)}`);
  return metadata;
}

// An image's address as a preview asks for it: from wherever the link
// is shared, so a whole address. A path from the site's root is at its
// origin; one with none to stand at is refused, as is a relative one,
// which a preview has no page to read it from.
function imageAddress(image, origin, where) {
  if (/^https?:\/\//.test(image)) return image;
  if (!image.startsWith("/")) throw new SiteError(`${where} is a whole address or a path from the site's root ("/og.png"), not ${JSON.stringify(image)}`);
  if (!origin) throw new SiteError(`${where} ${JSON.stringify(image)} is a path, and a preview asks for it from anywhere: give metadata.origin, or a whole address`);
  return `${origin}${image}`;
}

// The head a page is given by `metadata`, one element a line, after the
// site's own head: its address, what a link to it shows (Open Graph, and
// the Twitter card, which reads Open Graph's title, description and
// image where it has none of its own), and what it is (JSON-LD).
function metadataHead(metadata, page) {
  const { origin, name, locale, twitter } = metadata;
  const address = origin ? `${origin}${page.route}` : null;
  const image = page.image ?? metadata.image;
  const imageAlt = page.image !== undefined ? page.imageAlt : (page.imageAlt ?? metadata.imageAlt);
  const where = page.image !== undefined ? `the route ${page.route}'s image` : "metadata.image";
  const shown = image ? imageAddress(image, origin, where) : null;
  const meta = (attribute, key, value) => (value ? [`<meta ${attribute}="${key}" content="${escapeAttribute(value)}" />`] : []);
  const lines = [
    ...(address ? [`<link rel="canonical" href="${escapeAttribute(address)}" />`] : []),
    ...meta("property", "og:url", address),
    ...meta("property", "og:type", page.type ?? "website"),
    ...meta("property", "og:title", page.title),
    ...meta("property", "og:description", page.description),
    ...meta("property", "og:site_name", name),
    ...meta("property", "og:locale", locale),
    ...meta("property", "og:image", shown),
    ...meta("property", "og:image:alt", shown && imageAlt),
    ...meta("name", "twitter:card", shown ? "summary_large_image" : "summary"),
    ...meta("name", "twitter:site", twitter),
    ...meta("name", "twitter:image:alt", shown && imageAlt),
  ];
  const described =
    page.jsonLd === false
      ? null
      : (page.jsonLd ?? {
          "@context": "https://schema.org",
          "@type": "WebPage",
          ...(address ? { url: address } : {}),
          ...(page.title ? { name: page.title } : {}),
          ...(page.description ? { description: page.description } : {}),
          ...(name || origin ? { isPartOf: { "@type": "WebSite", ...(name ? { name } : {}), ...(origin ? { url: `${origin}/` } : {}) } } : {}),
        });
  // Every `<` escaped, as the props are, so no text in it ends the element.
  if (described) lines.push(`<script type="application/ld+json">${JSON.stringify(described).replaceAll("<", "\\u003c")}</script>`);
  return lines.map((line) => `    ${line}\n`).join("");
}

// What a crawler reads at the site's root: every page's address, and
// that it may read them all. The sitemap's addresses are XML's text,
// escaped as XML's.
const escapeXml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
function writeCrawled(site, origin, routes) {
  const map = join(site, "sitemap.xml");
  if (!existsSync(map)) {
    writeFileSync(
      map,
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${routes.map((route) => `  <url><loc>${escapeXml(`${origin}${route}`)}</loc></url>\n`).join("")}</urlset>\n`,
    );
  }
  const robots = join(site, "robots.txt");
  if (!existsSync(robots)) writeFileSync(robots, `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`);
}

// The page a reader is shown first is the prerendered one: its script is
// asked for once that has been painted, so that nothing the page will run
// stands before what the reader came to read, and the module graph's
// preloads are asked for with it. A tab opened behind others asks when it
// is first shown, as a frame is only painted then.
const STARTER =
  '{const s=document.currentScript,main=new URL(s.dataset.ljosStart,document.baseURI);requestAnimationFrame(()=>setTimeout(()=>{for(const name of s.dataset.ljosPreload.split(" ").filter(Boolean)){const link=document.createElement("link");link.rel="modulepreload";link.crossOrigin="";link.href=new URL(name,main).href;document.head.append(link)}import(main.href)}))}';

// The bundler may write the chunks the entry imports as module scripts of
// their own, before the entry's: it does on the wasm kernel, for Solid's
// chunk and the kernel's loader. Left there, the parser would run each,
// and so the entry, before the page is painted. The entry is merged into
// the `site` group, so no file of the build is marked as it: the start is
// the one module script none of the others imports, read from the build's
// files (`made`), and every other one is asked for with the preloads. A
// page whose scripts are not so is refused: more than one start, as a
// script the start does not import would run before the paint, or a
// start that does not import every other one, however far down, as
// those it does not would never run.
export function startAfterPaint(html, made) {
  const chunks = [made].flat().flatMap((output) => output.output ?? []).filter((file) => file.type === "chunk");
  const named = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const reach = (from) => {
    const seen = new Set();
    const stack = [...(named.get(from)?.imports ?? [])];
    while (stack.length) {
      const name = stack.pop();
      if (seen.has(name)) continue;
      seen.add(name);
      stack.push(...(named.get(name)?.imports ?? []));
    }
    return seen;
  };
  const scripts = [...html.matchAll(/[ \t]*<script type="module" crossorigin src="\.\/([^"]+)"><\/script>\n?/g)];
  if (!scripts.length) throw new SiteError("the built page has no module script to start once it is painted");
  const imported = new Set(scripts.flatMap(([, src]) => [...reach(src)]));
  const roots = scripts.filter(([, src]) => !imported.has(src));
  if (roots.length !== 1) throw new SiteError(`the built page's module scripts ${scripts.map(([, src]) => src).join(", ")} have ${roots.length} that none of the others imports; one is started once it is painted`);
  const [script] = roots;
  const others = scripts.filter((other) => other !== script);
  const started = reach(script[1]);
  const unstarted = others.filter(([, src]) => !started.has(src));
  if (unstarted.length) throw new SiteError(`the built page's module script ${script[1]} does not import ${unstarted.map(([, src]) => src).join(", ")}; started once it is painted, it would leave them never run`);
  const preloads = [...html.matchAll(/[ \t]*<link rel="modulepreload" crossorigin href="\.\/([^"]+)">\n?/g)];
  const from = posix.dirname(script[1]);
  let page = html;
  for (const [whole] of [...scripts, ...preloads]) page = page.replace(whole, "");
  const names = [...new Set([...others, ...preloads].map(([, href]) => posix.relative(from, href)))].join(" ");
  return page.replace("</body>", () => `  <script data-ljos-start="./${script[1]}" data-ljos-preload="${names}">${STARTER}</script>\n  </body>`);
}

// The most one render was seen to hold (ljos.dev's, 2026-11: under
// 1 GiB with its Node and the page's runtime), kept free for each.
const RENDER_MEMORY = 1024 ** 3;

// How many of a build's prerenders run at once: `LJOS_SITE_JOBS`, or as
// many as the machine runs at once and has the free memory for. Each is
// a Node process of its own that spends its time making one page, so
// one per core keeps them all busy, but 32 of them hold 12 GiB: a build
// held to less (a cgroup's limit), sharing the machine with other work,
// or on a small one runs fewer rather than being stopped.
export function siteJobs(env = process.env, machine = {}) {
  let asked;
  try {
    asked = askedJobs(env, "LJOS_SITE_JOBS");
  } catch (wrong) {
    throw new SiteError(wrong.message);
  }
  return asked ?? fittingJobs(RENDER_MEMORY, machine);
}

// How long one page's render may take, and how much HTML it may write.
const RENDER_TIMEOUT = 120_000;
const RENDER_MAX_BYTES = 1 << 28;

// One render, as spawnSync ran it but without holding the event loop:
// `input` on stdin, stdout and stderr collected, and `error` set when it
// could not be run, ran past RENDER_TIMEOUT or wrote more than
// RENDER_MAX_BYTES, as spawnSync's would be, or was stopped by something
// that is not this build.
function rendering(args, input, signal) {
  return new Promise((done) => {
    const child = spawn(process.execPath, args, { stdio: ["pipe", "pipe", "pipe"] });
    const out = [];
    const err = [];
    let size = 0;
    let said = 0;
    let error = null;
    const end = (why) => {
      error ??= why;
      child.kill("SIGKILL");
    };
    const time = deadline(child, RENDER_TIMEOUT, () => end(new Error(`it did not end within ${RENDER_TIMEOUT / 1000} s`)));
    const stopped = () => end(new Error("another render failed"));
    signal?.addEventListener("abort", stopped, { once: true });
    child.stdout.on("data", (chunk) => {
      size += chunk.length;
      if (size > RENDER_MAX_BYTES) end(new Error(`it wrote more than ${RENDER_MAX_BYTES} bytes`));
      else out.push(chunk);
    });
    // A render that logs without end is stopped too, not held in memory
    // until its timeout: spawnSync's maxBuffer bounded both streams.
    child.stderr.on("data", (chunk) => {
      said += chunk.length;
      if (said > RENDER_MAX_BYTES) end(new Error(`it wrote more than ${RENDER_MAX_BYTES} bytes to stderr`));
      else err.push(chunk);
    });
    child.on("error", (why) => (error ??= why));
    // A render that ends before it has read its options says why on
    // stderr; the pipe it closed is not that reason.
    child.stdin.on("error", () => {});
    child.on("close", (status, killed) => {
      time.clear();
      signal?.removeEventListener("abort", stopped);
      const stderr = Buffer.concat(err).toString("utf8");
      if (killed) error ??= new Error(endedBy(killed, stderr));
      done({ error, status, stdout: Buffer.concat(out).toString("utf8"), stderr });
    });
    child.stdin.end(input);
  });
}

// The files of a client build that something a `site-*` file imports,
// however far down, imports it back through. The entry's file imports
// `site-*`, so any of them makes a cycle, and its files run out of order.
function backTo(made) {
  const chunks = [made].flat().flatMap((output) => output.output ?? []).filter((file) => file.type === "chunk");
  const named = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
  const back = new Set();
  for (const site of chunks.filter((chunk) => chunk.name === "site")) {
    const seen = new Set();
    const stack = [...site.imports];
    while (stack.length) {
      const chunk = named.get(stack.pop());
      if (!chunk || seen.has(chunk)) continue;
      seen.add(chunk);
      if (chunk.imports.includes(site.fileName)) back.add(chunk);
      stack.push(...chunk.imports);
    }
  }
  return [...back];
}

// A file is named with its first few modules: the entry's file in a
// small site holds all of the runtime.
const NAMED_MODULES = 5;

// What a client build's files ask of it before they can be served: the
// modules tree shaking left in the entry's file beside the entry, for
// the group to take in a build made once more, when the entry's file is
// the only one that imports `site-*` back; none when no file does. Any
// other file that does is a cut the build does not expect, and the
// build made once more (`again`) mends nothing further: both fail, and
// say which files.
export function mendOf(made, { again = false } = {}) {
  const back = backTo(made);
  if (!back.length) return [];
  const left = back.flatMap((chunk) => (chunk.isEntry ? chunk.moduleIds.filter((id) => id !== chunk.facadeModuleId) : []));
  if (!again && left.length && back.every((chunk) => chunk.isEntry)) return left;
  const told = (chunk) => {
    const shown = chunk.moduleIds.slice(0, NAMED_MODULES);
    const more = chunk.moduleIds.length - shown.length;
    return `${chunk.fileName} (${shown.join(", ")}${more ? `, and ${more} more` : ""})`;
  };
  throw new Error(`the site's files import \`site-*\` back through ${back.map(told).join("; ")}`);
}

export async function buildSite({ dir, out, qmlc = process.env.QMLC ?? "qmlc", qt, styles = "ljos", with: standins = [], liveShell = false, offerModules = true, compat = "keep", prerender = false, css = [], head = "", metadata: given = undefined, logLevel = "warn", jobs, inspect, timings = {}, languages = {}, defaultFamily, compileCache } = {}) {
  if (!dir) throw new SiteError("which bundle? buildSite({ dir })");
  if (defaultFamily !== undefined && (typeof defaultFamily !== "string" || !defaultFamily.trim() || /[,"'\\]/u.test(defaultFamily))) {
    throw new SiteError(`defaultFamily is the name of one family the site ships (Inter), not ${JSON.stringify(defaultFamily)}`);
  }
  if (languages === null || typeof languages !== "object" || Object.entries(languages).some(([name, value]) => !["source", "key"].includes(name) || typeof value !== "string" || !value)) {
    throw new SiteError(`languages is { source, key }: the language the bundle is written in and where a reader's pick is kept, not ${JSON.stringify(languages)}`);
  }
  if (!Array.isArray(css) || css.some((path) => typeof path !== "string" || !path.endsWith(".css") || !existsSync(path))) {
    throw new SiteError(`css is a list of .css files that exist, not ${JSON.stringify(css)}`);
  }
  if (prerender && liveShell) throw new SiteError("a site with a live shell is not prerendered: its page is the shell host's to make (choose one of prerender and liveShell)");
  if (typeof head !== "string") throw new SiteError("head is the HTML every page's head is given, a string");
  const metadata = metadataOf(given);
  if (inspect !== undefined && typeof inspect !== "function") {
    throw new SiteError(`inspect is a function of a file's path in the bundle, true for those compiled with their places, not ${JSON.stringify(inspect)}`);
  }
  if (timings === null || typeof timings !== "object") throw new SiteError(`timings is an object the build fills as it goes, not ${JSON.stringify(timings)}`);
  // One build's own: a second would overwrite the first's parts, or report
  // its renders as its own. The first writes before it awaits anything, so
  // a second started beside it finds the object taken too.
  if (Object.keys(timings).length) {
    throw new SiteError(`timings is an empty object for one build to fill, and this one already holds ${Object.keys(timings).join(", ")}: give each build its own`);
  }
  if (jobs !== undefined && (!Number.isInteger(jobs) || jobs < 1)) throw new SiteError(`jobs is how many renders may run at once, a whole number from 1, not ${JSON.stringify(jobs)}`);
  // Only a prerendered site runs renders, so only it asks how many: a
  // live shell's build is not refused over a setting it never uses.
  if (prerender) jobs ??= siteJobs();
  if (prerender && prerender.measure !== undefined && typeof prerender.measure !== "function") {
    throw new SiteError("prerender.measure is an async function that answers a list of a render's questions of a browser (server/dom.js), not " + JSON.stringify(prerender.measure));
  }
  if (prerender && prerender.measured !== undefined && !(Array.isArray(prerender.measured) && prerender.measured.every((pair) => Array.isArray(pair) && pair.length === 2 && typeof pair[0] === "string"))) {
    throw new SiteError("prerender.measured is what a build gave back as `measured`, a list of [question, answer] pairs");
  }
  // How the site's sheet sets rich text's inline `<code>`, where it sets
  // it otherwise than the runtime's (`monospace`, at the text's size, no
  // padding): `{ family, scale, padding }`, the face (a CSS family list),
  // its size as a part of the text's (`0.875em` is 0.875), and the
  // padding at each end in its own ems. A render sets a paragraph's
  // `<code>` so, and breaks its lines where the page will; `<kbd>`,
  // `<samp>` and `<tt>` stay as the runtime sets them.
  const inlineCode = prerender?.inlineCode;
  if (inlineCode !== undefined) {
    const { family, scale, padding, ...rest } = typeof inlineCode === "object" && inlineCode !== null ? inlineCode : { rest: true };
    const part = (value) => value === undefined || (typeof value === "number" && Number.isFinite(value) && value >= 0);
    if (Object.keys(rest).length || !(family === undefined || (typeof family === "string" && family.trim())) || !part(scale) || !(scale ?? 1) || !part(padding)) {
      throw new SiteError(`prerender.inlineCode is { family, scale, padding }: a CSS family list, a size above 0 as a part of the text's, padding in its own ems; not ${JSON.stringify(inlineCode)}`);
    }
  }
  // How long each part of the build took, in milliseconds, for whoever
  // builds a site to say where its time goes. A part under way is null,
  // so a caller that gave `timings` and stops waiting (a test's time ran
  // out) can say which part the build was in.
  const timed = (part, work) => {
    const from = performance.now();
    timings[part] = null;
    const took = () => (timings[part] = Math.round(performance.now() - from));
    let made;
    try {
      made = work();
    } catch (error) {
      took();
      throw error;
    }
    if (typeof made?.then !== "function") {
      took();
      return made;
    }
    return made.finally(took);
  };
  const pages = prerender ? pagesOf(prerender) : null;
  // Each page's metadata made once before anything is built, so an image
  // it cannot give a whole address is refused before the build, not after.
  if (metadata) for (const page of pages ?? [{ route: "/" }]) metadataHead(metadata, page);
  const sizes = prerender ? sizesOf(prerender) : null;
  const schemes = prerender ? schemesOf(prerender) : null;
  dir = resolve(dir);
  out = resolve(out ?? `${dir}-site`);
  qmlc = compilerAt(qmlc);
  const { manifest, needs } = timed("check", () => check(dir, qmlc));
  const theme = timed("theme", () => themeOf(dir, manifest, qmlc));

  // ADR 0004's `--compat`, as the qml plugin takes it (docs/LJOS_WEB.md A35).
  if (compat !== "keep" && compat !== "lower") throw new SiteError(`compat is "keep" or "lower", not ${JSON.stringify(compat)}`);
  if (styles !== "ljos" && styles !== "qt") throw new SiteError(`styles is "ljos" or "qt", not ${JSON.stringify(styles)}`);
  for (const { module, needs: wanted } of needs) {
    const ofQt = wanted.includes("qt") || (styles === "qt" && (module === "QtQuick.Controls" || module.startsWith("QtQuick.Controls.")));
    if (ofQt && !qtRoots(qt).some(hasControls)) {
      throw new SiteError(
        wanted.includes("qt")
          ? `it imports ${module}, which is compiled from an installed Qt 6's own QML (Ljós has no style of it), and there is no Qt 6 here: none found by qtpaths6, qtpaths, qmake6, QT_INSTALL_QML or QML_IMPORT_PATH (give its qml directory with --qt)`
          : `it imports ${module} and asks for Qt's styles, and there is no Qt 6 here: none found by qtpaths6, qtpaths, qmake6, QT_INSTALL_QML or QML_IMPORT_PATH (give its qml directory with --qt)`,
      );
    }
    if (wanted.includes("with") && !standins.some((root) => existsSync(join(root, ...module.split("."), "qmldir")))) {
      throw new SiteError(
        `it imports ${module}, which is QML ljos-web compiles but does not hold: give the directory with ${module.replaceAll(".", "/")}/qmldir below it with --with${module === "Ljos.Design" ? " (ljos-ui's crates/ljos_design_qml/qml)" : ""}`,
      );
    }
  }
  if (out === dir || out.startsWith(`${dir}/`)) throw new SiteError(`${out} is inside the bundle; choose another out`);
  if (existsSync(out) && !existsSync(join(out, STAMP)) && readdirSync(out).length > 0) {
    throw new SiteError(`${out} holds something other than a site this built; choose another out`);
  }
  const at = builtWith();
  if (at && at !== manifest.ljos_web) console.warn(`note: the bundle was checked against ljos-web ${manifest.ljos_web}; building with ${at}`);

  // What Vite builds from: a page that mounts the entry, made apart from
  // the bundle, which holds only what its manifest lists.
  const stage = mkdtempSync(join(tmpdir(), "ljos-site-"));
  // What the browser measured for the renders, given back to be kept.
  let measuredOut;
  // What the pass kept as written under compat lower, by path, with why:
  // the plugin warns of each, and the result gives them back.
  const kept = new Map();
  // What the compiler warned of, said once between the site's builds.
  const warned = new Map();
  try {
    const source = languages.source ?? "en";
    writeFileSync(join(stage, "index.html"), PAGE.replace('<html lang="en">', `<html lang="${source.replace(/[^A-Za-z0-9_-]/gu, "")}"${rightToLeft(source) ? ' dir="rtl"' : ""}>`));
    const sheets = css.map((_, at) => `import "ljos-site:sheet-${at}";\n`).join("");
    // After the runtime's sheet, so a site's rules win over its defaults.
    let main = (liveShell ? LIVE : prerender ? PRERENDERED : MAIN).replace('import "ljos-site:css";\n', (own) => own + sheets);
    // A bundle's catalogues (`i18n/<language>.po`, as a native project
    // keeps them), each its own module that the page asks for when its
    // language is first wanted, so none is in a page's first load. A
    // bundle written in a language it names, though it has no catalogue,
    // is read in that language all the same (its direction too).
    const catalogs = manifest.files.map(({ path }) => /^i18n\/([A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})*)\.po$/u.exec(path)?.[1]).filter(Boolean).sort();
    const languagesStarted = catalogs.length > 0 || languages.source !== undefined;
    if (languagesStarted) {
      if (catalogs.includes(source)) throw new SiteError(`i18n/${source}.po is a catalogue of the language the bundle is written in (languages.source); a source has no translations`);
      const loaders = catalogs.map((tag) => `    ${JSON.stringify(tag)}: () => import(${JSON.stringify(`${join(dir, "i18n", `${tag}.po`)}?raw`)}).then((it) => it.default),`).join("\n");
      writeFileSync(
        join(stage, "languages.js"),
        `import { startInSource, startLanguages } from "ljos-site:languages";\n\nstartInSource(${JSON.stringify(source)});\n\nexport const startPageLanguages = (after) =>\n  startLanguages({\n    source: ${JSON.stringify(source)},\n    key: ${JSON.stringify(languages.key ?? "ljos-site:language")},\n    after,\n    catalogs: {\n${loaders}\n    },\n  });\n`,
      );
      main = `${main.replace('import "ljos-site:css";\n', (own) => `${own}import { startPageLanguages } from "./languages.js";\n`)}${STARTS_LANGUAGES[liveShell ? "live" : prerender ? "prerendered" : "main"]}`;
    }
    // The face the default family is drawn in, set before the entry's
    // first text is measured: first among the page's imports after the runtime's
    // stylesheet, and first in the render's.
    const fontStarted = defaultFamily !== undefined;
    if (fontStarted) {
      writeFileSync(join(stage, "font.js"), `import { setDefaultFamily } from "ljos-site:font";\n\nsetDefaultFamily(${JSON.stringify(defaultFamily.trim())});\n`);
      main = main.replace('import "ljos-site:css";\n', (own) => `${own}import "./font.js";\n`);
    }
    writeFileSync(join(stage, "main.js"), main);
    // The kernel the page's graph is: Solid's own, or Ljós's compiled
    // to wasm where `LJOS_KERNEL=wasm` (behind the page's WebAssembly
    // check, `kernel/checked.js`), as everywhere else in this
    // repository. The prerender below is made with the same one, so
    // what it writes is what the page would make.
    const kernel = kernelNamed() === "wasm" ? join(runtime, "kernel/checked.js") : join(runtime, "kernel/solid.js");
    // The bundle as a module's id names it, through a link or not.
    const bundled = [...new Set([dir, realpathSync(dir)])].map((at) => at + sep);
    const shared = {
      configFile: false,
      root: stage,
      // The bundle's scripts are each `qmlc`'s to compile to JavaScript
      // (`?qml`): Vite's TypeScript pass, which goes by a file's name and not
      // by that mark, is kept off them, as it would only read them again,
      // and with them the bundle's tsconfig.json, whose `extends` may name
      // the file ljos-ui's `ljos check` writes into `.ljos/`, which a fresh
      // checkout has not got.
      oxc: { exclude: [/\.js$/, ...bundled.map((at) => new RegExp(`^${at.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}`))] },
      base: "./",
      logLevel,
      cacheDir: join(runtime, "node_modules/.vite/ljos-site"),
      resolve: {
        alias: {
          "ljos-site:entry": join(dir, manifest.entry),
          "ljos-site:object": join(runtime, "object.ts"),
          "ljos-site:server": join(runtime, "server.js"),
          "ljos-site:css": join(runtime, "style.css"),
          ...Object.fromEntries(css.map((path, at) => [`ljos-site:sheet-${at}`, resolve(path)])),
          "ljos-site:live": join(runtime, "Ljos/Blocks/live.js"),
          "ljos-site:languages": join(runtime, "site-languages.js"),
          "ljos-site:font": join(runtime, "QtQuick/font.ts"),
          "#kernel": kernel,
        },
        dedupe: ["solid-js", "@solidjs/web", "@solidjs/signals"],
      },
    };
    // What the compiler said of the bundle's files, for both builds: it
    // says the same to each, so each thing is asked once.
    const answers = new Map();
    // A bundle's file is named by its path there; what is not the bundle's
    // (a module of the runtime's) is never inspected.
    const placed = inspect
      ? (file) => {
          const path = relative(dir, file).split(sep).join("/");
          return !path.startsWith("../") && !isAbsolute(path) && inspect(path) ? path : false;
        }
      : false;
    // What the entry's own file would hold: the modules the entry imports,
    // however far down, that no module imported later reaches. A module
    // imported later that the entry already imports is loaded with it,
    // so what it reaches is not later.
    const firstOnly = new Set();
    const first = {
      name: "ljos-site:first-only",
      buildEnd() {
        const ids = [...this.getModuleIds()];
        const info = (id) => this.getModuleInfo(id);
        const reached = (roots) => {
          const seen = new Set();
          const stack = [...roots];
          while (stack.length) {
            const id = stack.pop();
            if (seen.has(id)) continue;
            seen.add(id);
            stack.push(...(info(id)?.importedIds ?? []));
          }
          return seen;
        };
        const entry = reached(ids.filter((id) => info(id)?.isEntry));
        const later = reached(ids.filter((id) => info(id)?.dynamicImporters.length && !entry.has(id)));
        firstOnly.clear();
        for (const id of entry) if (!later.has(id)) firstOnly.add(id);
      },
    };
    const plugin = () => qml({ qmlc, args: ["--root", dir], qt, styles, compat, standins, theme: theme ? join(dir, theme) : false, liveShell, offerModules, answers, compileCache, inspect: placed, kept, warned });
    // The page's build and, for a prerender, the server bundle of the same
    // entry, at once: neither reads what the other writes, and each has a
    // plugin of its own. A file's compile runs beside the others
    // (`compilerRun`, as many as there are cores), and what one build asked
    // of the compiler, or is asking, the other is told (`answers`).
    // What a dynamic import is preloaded with, named in the file that
    // imports it (`__vite__mapDeps`): Vite names every file the imported
    // one imports, where those the importing file imports itself were
    // loaded before it ran. Naming them loads nothing and costs each page
    // that loads the importing file their names (tests/payload.spec.js),
    // so they are left out; a list left with only the imported file is no
    // list, as Vite makes none for one. The files are read from the
    // bundle, which this plugin is given before Vite's own asks
    // (`preloaded`).
    let output = null;
    const keepOutput = { name: "ljos-site-output", generateBundle: (_, bundle) => void (output = bundle) };
    const preloaded = (file, deps, { hostId, hostType }) => {
      if (hostType !== "js" || !output?.[hostId]) return deps;
      const loaded = new Set();
      const stack = [hostId];
      while (stack.length) {
        const at = stack.pop();
        if (loaded.has(at)) continue;
        loaded.add(at);
        stack.push(...(output[at]?.imports ?? []));
      }
      const left = deps.filter((dep) => !loaded.has(dep));
      return left.length === 1 && left[0] === file ? [] : left;
    };
    // What tree shaking leaves in the entry's file beyond the entry itself,
    // which the graph does not tell (`firstOnly`): read from the files a
    // build made, when the entry's imports `site-*` back (`mendOf`).
    const leftOver = new Set();
    const client = timed("client", async () => {
      const made = await clientBuild();
      const left = mendOf(made);
      if (!left.length) return made;
      for (const id of left) leftOver.add(id);
      const again = await timed("client again", clientBuild);
      mendOf(again, { again: true });
      return again;
    });
    function clientBuild() {
      return build({
        ...shared,
        plugins: [plugin(), first, keepOutput],
        // Each file is compiled by qmlc in the plugin's load, so nearly all
        // of a build's time is in callbacks; that is expected, not a warning.
        //
        // The bundle's own files that the entry imports statically, which
        // every page loads before it runs, are one file (`site-*`). Left to
        // itself, rolldown cuts them into a file per set of later modules
        // (a page of its own, a demo) that import a part of them, as a
        // top-level await in the graph (QtQuick's LocalStorage, say) turns
        // off the merging that would join them again (its
        // `chunkOptimization`): each cut costs every page a file and gzip a
        // shared context (tests/payload.spec.js). Only the bundle's files,
        // not what they import: the runtime's are reached through whole
        // namespaces (`ljos-web:QtQuick`), so all of QtQuick counts as
        // imported statically, and its chunks stay as rolldown cuts them
        // to what each page uses. A group without its modules'
        // dependencies keeps the order they run in only while no chunk
        // it imports imports it back (tests/payload.spec.js,
        // site-tests/site.spec.js). A module that only the entry reaches
        // would stay in the entry's file, which imports `site-*`: in a
        // small site that is all of the runtime, and its classes would be
        // extended before they are made. So the group takes those as
        // well (`firstOnly`, and what a build shows tree shaking left
        // there, `leftOver`, built once more); what later modules reach is
        // in their chunks, which never import the bundle's files, and a
        // build whose files still import `site-*` back fails and says
        // which (`mendOf`). That holds only while
        // rolldown cuts files by which entries reach a module: its merging
        // would move what later modules share into the entry's file too.
        // A top-level await turns the merging off in any site that has
        // one; it is off in every site, so each is cut the same way.
        //
        // DECISION: the hash in a file's name is eight hex digits, not eight of
        // rolldown's 64 characters: 32 bits, to tell a build's file from the
        // next build's of the same name. A page's first load names many files
        // (ljos.dev's `/` has 886 such names in it) and random characters do
        // not compress: a hex digit is half a byte of gzip, 1 kB less there.
        build: {
          outDir: join(stage, "dist"),
          emptyOutDir: true,
          target: "esnext",
          chunkSizeWarningLimit: 4000,
          modulePreload: { resolveDependencies: preloaded },
          rollupOptions: {
            output: {
              hashCharacters: "hex",
              codeSplitting: { groups: [{ name: "site", test: (id) => firstOnly.has(id) || leftOver.has(id) || bundled.some((at) => id.startsWith(at)), tags: ["$initial"], includeDependenciesRecursively: false }] },
            },
            checks: { bundlerTimings: false },
            experimental: { chunkOptimization: false },
          },
        },
        // The live shell's compiler runs in a module worker.
        worker: { format: "es" },
      });
    }
    // The same entry made where there is no browser: a server bundle of
    // the entry over this runtime, rendered in a Node process of its own
    // into the page the client build wrote.
    // The render lays the page out in the language it is written in, as
    // the client starts in it before taking the page over: a source read
    // from right to left is then mirrored in what is written, not only
    // once the page is taken over. Setting it is a signal's write, with no
    // document needed, so it is safe before the render installs its own.
    const serverEntry = `${fontStarted ? 'import "./font.js";\n' : ""}${languagesStarted ? `import { startInSource } from "ljos-site:languages";\n\nstartInSource(${JSON.stringify(source)});\n\n${SERVER}` : SERVER}`;
    if (prerender) writeFileSync(join(stage, "server-entry.js"), serverEntry);
    const server = prerender
      ? timed("server", () =>
          build({
            ...shared,
            plugins: [plugin()],
            build: {
              ssr: join(stage, "server-entry.js"),
              outDir: join(stage, "server"),
              emptyOutDir: true,
              target: "esnext",
              chunkSizeWarningLimit: 4000,
              rollupOptions: { output: { format: "es", entryFileNames: "server-entry.mjs" }, checks: { bundlerTimings: false } },
            },
            // The browser's builds of what the page is made with: Node's own
            // build of solid-js renders once and never again, so a root sized
            // by the element it is put in would keep the size it had before it
            // was put there, and every binding what it first read.
            ssr: { noExternal: true, resolve: { conditions: CLIENT_CONDITIONS } },
            environments: { ssr: { resolve: { noExternal: true, conditions: CLIENT_CONDITIONS } } },
          }),
        )
      : null;
    // Both ended before either's failure is thrown: the stage they write
    // into is removed once this throws.
    const settled = await Promise.allSettled([client, server]);
    const [failed] = settled.filter(({ status }) => status === "rejected");
    if (failed) throw failed.reason;
    const clientMade = settled[0].value;
    const site = join(stage, "dist");
    // What the site gives every page's head (its icon, its colours, what a
    // link to it shows) names files the site puts beside its pages, as it
    // wrote them: a relative one is asked for from each page's own depth.
    if (head.trim()) {
      const page = join(site, "index.html");
      writeFileSync(page, readFileSync(page, "utf8").replace("  </head>", () => `    ${head.trim()}\n  </head>`));
    }
    // A page made by its script alone is the site's one page, at `/`.
    if (metadata && !prerender) {
      const page = join(site, "index.html");
      writeFileSync(page, readFileSync(page, "utf8").replace("  </head>", () => `${metadataHead(metadata, { route: "/" })}  </head>`));
    }
    if (prerender) {
      // One render per page, each in a process of its own, as a render
      // takes the globals over. A site of one page is the entry made
      // with no props at `/`, as it always was.
      let shell = readFileSync(join(site, "index.html"), "utf8");
      if (!shell.includes('<div id="app"></div>')) throw new SiteError("the built page has no empty #app to prerender into");
      shell = startAfterPaint(shell, clientMade);
      // Every size in every scheme, narrowest first and light before dark.
      const made = sizes.flatMap((_, size) => schemes.map((scheme) => ({ size, scheme })));
      const listed = pages ?? [{ route: "/" }];
      // Every page's renders, several at once (`jobs`), given back in this
      // order: each page is then written from its own, as one at a time
      // wrote it.
      const asked = listed.flatMap((page) => made.map(({ size, scheme }) => ({ page, size, scheme })));
      // With a browser to measure for it (`measure`), a render's text is
      // set as a browser sets it, in the fonts the page shows: each render
      // says what it asked that was not yet known, the browser is asked
      // all of it at once, and those renders are made again with the
      // answers, until none asks anything new (the lines a text breaks
      // into decide what is asked next) or ROUNDS have been made.
      const measuring = typeof prerender.measure === "function";
      const table = new Map(measuring ? prerender.measured ?? [] : []);
      const answers = join(stage, "measured.json");
      const rendered = new Array(asked.length);
      let pending = [...asked.keys()];
      for (let round = 0; pending.length; round++) {
        if (measuring) writeFileSync(answers, JSON.stringify([...table]));
        const misses = new Map();
        const ran = await timed(round === 0 ? "prerender" : `prerender ${round + 1}`, () =>
          pooled(
            pending.map((index) => async (signal) => {
              const { page, size, scheme } = asked[index];
              const { width, height } = sizes[size];
              const missed = join(stage, `misses-${index}.json`);
              const loaded = join(stage, `loaded-${index}.json`);
              const options = {
                ...(width !== undefined ? { width } : {}),
                ...(height !== undefined ? { height } : {}),
                ...(scheme !== undefined ? { scheme } : {}),
                ...(page.props ? { props: page.props } : {}),
                // A site that lists its pages has a page per route: a
                // router on it shows the route the page is at.
                ...(pages ? { route: page.route, loaded } : {}),
                ...(measuring ? { measures: answers, misses: missed } : {}),
                ...(prerender.inlineCode ? { inlineCode: prerender.inlineCode } : {}),
              };
            // On stdin, not as an argument: a page's props are as large as
            // its reading, and one argument has a limit of its own (E2BIG).
              const ran = await rendering([join(runtime, "server/prerender.js"), join(stage, "server/server-entry.mjs"), "-"], JSON.stringify(options), signal);
              const at = [sizes.length > 1 ? ` at ${width}×${height}` : "", schemes.length > 1 ? ` in ${scheme}` : ""].join("");
              if (ran.error) throw new SiteError(`could not prerender ${page.route}${at}: ${ran.error.message}`);
              if (ran.status !== 0) throw new SiteError(`${page.route} could not be prerendered${at}:\n${(ran.stderr || ran.stdout).trim()}`);
              if (measuring) {
                const asks = JSON.parse(readFileSync(missed, "utf8")).filter((key) => !table.has(key));
                if (asks.length) misses.set(index, asks);
              }
              const carried = pages ? JSON.parse(readFileSync(loaded, "utf8")) : null;
              return { index, render: { size, scheme, html: ran.stdout, said: ran.stderr, carried } };
            }),
            jobs,
          ),
        );
        for (const { index, render } of ran) rendered[index] = render;
        if (misses.size === 0 || round + 1 >= ROUNDS) break;
        const keys = [...new Set([...misses.values()].flat())];
        const said = await timed(round === 0 ? "measure" : `measure ${round + 1}`, () => prerender.measure(keys));
        if (!Array.isArray(said) || said.length !== keys.length) throw new SiteError(`prerender.measure gives an answer for each of the ${keys.length} questions it is asked, in order, not ${Array.isArray(said) ? said.length : JSON.stringify(said)}`);
        // A question the browser has no answer for is answered by the
        // guess from then on, and not asked again.
        for (const [index, key] of keys.entries()) table.set(key, said[index]);
        pending = [...misses.keys()];
      }
      if (measuring) timings.measured = table.size;
      measuredOut = measuring ? [...table].filter(([, answer]) => answer !== null) : undefined;
      timings.renders = rendered.length;
      timings.jobs = Math.min(jobs, rendered.length);
      // What the renders said, in the order they are listed in, whichever
      // ended first.
      for (const { said } of rendered) if (said) console.warn(said.trimEnd());
      for (const [index, page] of listed.entries()) {
        const each = rendered.slice(index * made.length, (index + 1) * made.length);
        // A size's light and dark renders made one where only their
        // colours differ, each size on its own.
        const named = new Map();
        const kept = [];
        for (const [size] of sizes.entries()) {
          const own = each.filter((render) => render.size === size);
          const light = own.find((render) => render.scheme === "light");
          const dark = own.find((render) => render.scheme === "dark");
          const shared = light && dark ? shareSchemes(light.html, dark.html, named) : null;
          if (shared === null) kept.push(...own);
          else kept.push({ size, scheme: undefined, html: shared });
        }
        const renders = kept.map((render) => render.html);
        const centring = page.centred !== false && sizes.some((size) => size.centred !== undefined);
        const sheet = [kept.length > 1 || centring ? rendersSheet(kept, sizes, centring) : "", schemesSheet(named)].filter(Boolean).join("\n    ");
        // The rules every render gives the page by a sheet are said once,
        // before the sizes, however many sizes say them.
        const sheets = [];
        const bodies = renders.map((html) => {
          const sheet = /^<style>[\s\S]*?<\/style>/.exec(html)?.[0] ?? "";
          if (sheet && !sheets.includes(sheet)) sheets.push(sheet);
          return html.slice(sheet.length);
        });
        // Widest first in the page, each still named by its index: with
        // no script, a fragment's address goes to the first element of
        // that name, and the browser scrolls to it only where it is
        // shown, so the one first is where a deep link lands. A desktop
        // reader is the one who opens a heading's link with script off;
        // a phone's lands at the top of the page.
        const order = [...kept.keys()].sort((a, b) => kept[b].size - kept[a].size || a - b);
        const written = renders.length > 1 || centring ? sheets.join("") + order.map((index) => `<div data-ljos-render="${index}">${bodies[index]}</div>`).join("") : renders[0];
        // The page at its route asks for the one build's assets from
        // its own depth, carries the props it was made with for its
        // script to hydrate it by, and is titled as its own page.
        const depth = page.route.split("/").filter(Boolean).length;
        let html = sheet ? shell.replace("  </head>", () => `    ${sheet}\n  </head>`) : shell;
        // Any attribute the shell or the site's head gives as `./` (the
        // start script's own `data-ljos-start` too), in either quotes.
        if (depth > 0) html = html.replace(/(=["'])\.\//g, `$1${"../".repeat(depth)}`);
        if (page.title !== undefined) html = html.replace("<title>Ljós site</title>", () => `<title>${escapeText(page.title)}</title>`);
        if (page.description !== undefined) html = html.replace(/(<title>[^<]*<\/title>)/, (title) => `${title}\n    <meta name="description" content="${escapeAttribute(page.description)}" />`);
        if (metadata) html = html.replace("  </head>", () => `${metadataHead(metadata, page)}  </head>`);
        if (page.props) {
          // Every `<` escaped, so no text in the props (`</script`, a
          // `<!--` before a `<script`) ends or reopens the element.
          const carried = JSON.stringify(page.props).replaceAll("<", "\\u003c");
          html = html.replace('<div id="app"></div>', () => `<script type="application/json" id="ljos-props">${carried}</script>\n    <div id="app"></div>`);
        }
        // What its router loaded where it was made (every render loads the
        // same), for its script to take over instead of loading again.
        // Every `<` escaped, as the props' are.
        const loads = each[0]?.carried;
        if (loads?.data.some((one) => one !== null)) {
          const json = JSON.stringify(loads).replaceAll("<", "\\u003c");
          html = html.replace('<div id="app"></div>', () => `<script type="application/json" id="ljos-loaded">${json}</script>\n    <div id="app"></div>`);
        }
        // The route it is at, for a router on it to start there and
        // to know the site's address from the page's.
        const routed = pages ? ` data-ljos-route="${escapeAttribute(page.route)}"` : "";
        html = html.replace('<div id="app"></div>', () => `<div id="app"${routed}>${written}</div>`);
        const at = join(site, page.route.slice(1), "index.html");
        mkdirSync(dirname(at), { recursive: true });
        writeFileSync(at, html);
      }
    }
    if (metadata?.origin) writeCrawled(site, metadata.origin, (pages ?? [{ route: "/" }]).map(({ route }) => route));
    // Carried as it is too, for whatever reads it beside the page.
    if (theme) {
      mkdirSync(dirname(join(site, theme)), { recursive: true });
      cpSync(join(dir, theme), join(site, theme));
    }
    writeFileSync(join(site, STAMP), `${manifest.ljos_web}\n`);
    replaceSite(site, out);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
  const written = present(out).filter((path) => path !== STAMP);
  const bytes = written.reduce((sum, path) => sum + lstatSync(join(out, path)).size, 0);
  const home = realpathSync(dir);
  const keptFiles = [...kept]
    .map(([path, cause]) => ({ file: relative(home, path).split(sep).join("/"), cause }))
    .sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  return { out, files: written.sort(), bytes, timings, kept: keptFiles, ...(measuredOut ? { measured: measuredOut } : {}) };
}

const PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Ljós site</title>
    <style>
      html, body { margin: 0; height: 100%; }
      #app { width: 100vw; height: 100vh; }
    </style>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="./main.js"></script>
  </body>
</html>
`;

const MAIN = `import "ljos-site:css";
import { mount } from "ljos-site:object";
import Entry from "ljos-site:entry";

mount(Entry, document.getElementById("app"));
`;

// How many times the renders are made at most, each with what a browser
// measured for the ones before: the lines a text breaks into decide what
// it measures next, so a few, and a build's own measures kept, one.
const ROUNDS = 6;

// How long a prerendered page waits for the fonts its text is set in
// before it is taken over, in milliseconds: long enough for a font the
// page preloads, short of holding a slow connection's reader for long.
const FONTS_WAIT = 2500;

// The page of a prerendered site: its HTML is in the page already, and
// is taken over — with the props its page of the site was made with,
// where the build wrote them beside it.
const PRERENDERED = `import "ljos-site:css";
import { hydrate, settleMaking } from "ljos-site:object";
import Entry from "ljos-site:entry";

const carried = document.getElementById("ljos-props");
const app = document.getElementById("app");
// The text was set by the fonts the page shows, measured as they are
// (the build's prerender), so the page is taken over once they are in:
// measured in a fallback, every line would be laid out again as each
// came. A font that is slow does not hold the page for long; the page
// lays its text out again when it comes, as it does for any font.
if (document.fonts && document.fonts.status !== "loaded") {
  await Promise.race([document.fonts.ready, new Promise((done) => setTimeout(done, FONTS_WAIT))]);
}
// A page prerendered at more than one size or in more than one scheme
// hydrates the render the reader is shown, and is then that one alone,
// whatever size the window becomes and whichever scheme is asked for.
const renders = [...app.querySelectorAll(":scope > [data-ljos-render]")];
const shown = renders.find((render) => getComputedStyle(render).display !== "none") ?? renders[0];
for (const render of renders) if (render !== shown) render.remove();
// What a render says in the dark scheme where it is one render for both
// (site.js's shareSchemes), said before it is hydrated, as the sheet
// decides the scheme: the root's own pick, or else the browser's.
const root = document.documentElement.dataset.ljosScheme;
const dark = root ? root === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
for (const element of (shown ?? app).querySelectorAll("[data-ljos-dark]")) {
  for (const key of element.dataset.ljosDark.split(" ")) {
    if (dark) element.setAttribute(key, element.getAttribute(\`data-ljos-dark-\${key}\`));
    element.removeAttribute(\`data-ljos-dark-\${key}\`);
  }
  element.removeAttribute("data-ljos-dark");
}
// Hydration takes the page over in turns, and waits between them for
// the parts it loads: the browser paints between, and what it would
// paint is a page half taken over, its parts moving as each is made.
// So the page as written is shown, over the one being taken over, until
// the page is live, and is then taken away in one go. It is a picture:
// out of the reader's way (inert, so a press or a scroll reaches the
// page under it, which is the page as written too, its links followed
// with no script) and of no one's reading (aria-hidden). A reader who
// presses, scrolls or types meanwhile is shown the page they act on.
const written = shown ?? app;
// A page its head says will not be shown as written (\`data-ljos-fresh\`
// on the root: it is held back unseen for something the build did not
// write, and is made in that) is made afresh rather than taken over:
// taking it over would make the written page only for it to be made
// again. The page as written still stands over it, as over one taken
// over, until the page says it is made by taking the attribute away:
// held back too long, the page is shown, and what is shown is then the
// page as written, not one half made.
const fresh = "ljosFresh" in document.documentElement.dataset;
const cover = written.cloneNode(true);
const held = () => document.documentElement.dataset.ljosFresh === "held";
// What puts the cover over a held page once its head shows it.
let whenShown = null;
const acts = ["pointerdown", "wheel", "touchstart", "keydown"];
// The watch that puts a held-back page's cover over it, let go with the
// cover: uncovered before the page is laid out, it has nothing to watch.
let placing;
const uncover = () => {
  whenShown = null;
  placing?.disconnect();
  cover.remove();
  for (const kind of acts) removeEventListener(kind, uncover, true);
};
{
  for (const element of [cover, ...cover.querySelectorAll("[data-hk], [id]")]) {
    element.removeAttribute("data-hk");
    element.removeAttribute("id");
  }
  cover.inert = true;
  cover.setAttribute("aria-hidden", "true");
  // On the page's own ground: where a render stands narrower than the
  // window, the page being taken over is not seen past its sides.
  const lay = (at, top) => {
    cover.style.cssText = \`position:absolute;left:\${at.left + scrollX}px;top:\${top + scrollY}px;width:\${at.width}px;height:\${at.height}px;margin:0;z-index:2147483647;pointer-events:none;background:\${getComputedStyle(document.body).backgroundColor}\`;
  };
  // Where the reader scrolled the page as written to before the script came.
  const put = () => {
    const from = [written, ...written.querySelectorAll("*")];
    const to = [cover, ...cover.querySelectorAll("*")];
    const scrolled = from.flatMap((element, index) => (element.scrollTop || element.scrollLeft ? [[to[index], element.scrollTop, element.scrollLeft]] : []));
    const at = written.getBoundingClientRect();
    lay(at, at.top);
    written.after(cover);
    for (const [element, top, left] of scrolled) element.scrollTo({ top, left, behavior: "instant" });
  };
  // A page its head holds back unseen (\`data-ljos-fresh="held"\`, left
  // out of layout as \`content-visibility\` does) has no cover until the
  // head shows it (the attribute's value no longer \`held\`): a cover
  // put in the flow beside it would be laid out with the page being made
  // (its first measure, object.ts \`mount\`), on a slow phone most of a
  // second of the main thread before the page is made (#264), for a
  // picture nobody sees when the page is made in time. Shown while still
  // being made, the page was not scrolled, and is not laid out to find
  // where it stands: the cover finds that once it is laid out to be
  // shown, in the flow, unseen, after the page, as wide and as high as
  // the page was (it is a copy of it), and is moved over it before that
  // frame is drawn (a ResizeObserver is told between layout and paint).
  const placeShown = () => {
    if (placing) return;
    cover.style.cssText = "visibility:hidden;pointer-events:none";
    written.after(cover);
    placing = new ResizeObserver(() => {
      const at = cover.getBoundingClientRect();
      if (!at.width && !at.height) return;
      placing.disconnect();
      lay(at, written.getBoundingClientRect().top);
    });
    placing.observe(cover);
  };
  if (held()) whenShown = placeShown;
  else put();
  for (const kind of acts) addEventListener(kind, uncover, { capture: true, passive: true });
}
// What a page made afresh empties out, for it to be put back should
// the making fail.
const asWritten = fresh ? [...written.childNodes] : [];
// What the making set going in a promise of its own (a Loader's module
// come, and the part it makes) fails as a promise that nobody hears
// fail: one that does before the page says it is made is the making's.
// What a handler throws is told of and the making goes on (\`heard\`),
// as in Qt, so that is no failure of the page's.
const unheard = () => unmade();
if (fresh) {
  written.replaceChildren();
  addEventListener("unhandledrejection", unheard);
  new MutationObserver((_, watching) => {
    if ("ljosFresh" in document.documentElement.dataset) {
      if (!held()) whenShown?.();
      return;
    }
    watching.disconnect();
    removeEventListener("unhandledrejection", unheard);
    uncover();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-ljos-fresh"] });
}
if (shown) {
  shown.removeAttribute("data-ljos-render");
  shown.style.cssText = "width:100%;height:100%";
}
// A page made afresh that fails, as it is made or as what that set
// going settles or loads, before it said it was made, is the page as written
// again, and uncovered: what a reader is shown and presses is then the
// page as written (its links followed with no script), not one half
// made, nor one held under a cover nothing will take away.
const unmade = () => {
  removeEventListener("unhandledrejection", unheard);
  if (!("ljosFresh" in document.documentElement.dataset)) return;
  written.replaceChildren(...asWritten);
  delete document.documentElement.dataset.ljosFresh;
  uncover();
};
let hydrated;
try {
  ({ hydrated } = hydrate(Entry, written, carried ? JSON.parse(carried.textContent) : {}));
} catch (error) {
  if (fresh) unmade();
  uncover();
  throw error;
}
// Nothing written is taken over in a page made afresh, so its
// \`hydrated\` has nothing to wait for: what the making set going is
// settled here, at once (as a hydration settles it, before what it was
// told of is told on its own and a failure there is no one's), and a
// failure there is the making's.
if (fresh)
  settleMaking().catch((error) => {
    unmade();
    throw error;
  });
else hydrated.then(uncover, uncover);
if (shown) hydrated.finally(() => app.setAttribute("data-ljos-hydrated", "true"));
`.replace("FONTS_WAIT", String(FONTS_WAIT));

// How each page starts its languages, after what it does already: a
// prerendered page once it has been taken over, as it was written.
const STARTS_LANGUAGES = {
  main: "startPageLanguages();\n",
  prerendered: "startPageLanguages(hydrated);\n",
  live: "startPageLanguages();\n",
};

// What the prerender renders: the entry, made by the runtime's server
// renderer (one runtime in the bundle, the entry's and the renderer's
// together).
const SERVER = `import { renderToString } from "ljos-site:server";
import Entry from "ljos-site:entry";

export default (options) => renderToString(Entry, options);
`;

// The page of a site with a live shell: the entry, under what lets a visitor
// drop another.
const LIVE = `import "ljos-site:css";
import { liveShell } from "ljos-site:live";
import Entry from "ljos-site:entry";

liveShell(Entry, document.getElementById("app"));
`;
