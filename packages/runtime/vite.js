// Vite plugin: a `.qml` import is compiled by `qmlc` as it is loaded, and so
// is a script it imports.
//
// Much of Qt is QML itself: a style of Qt Quick Controls is a directory of
// QML files over the types of QtQuick.Templates. Those are not rewritten
// here. A module of Qt's is put together from what the runtime has of it
// (the types Qt has in C++) and the QML files of the Qt that is installed,
// compiled as any other. A type Qt has in C++ and the runtime does not have
// yet is there all the same, to say so when it is used: a style names every
// control, and a program that uses three of them needs those three.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve as resolvePath, sep } from "node:path";
import { readdir } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { parseAst, searchForWorkspaceRoot } from "vite";
import { cachedRun, compilerStamp, fileState, treeDigestSince } from "./compile-cache.js";
import { CONTROLS, LOOKS } from "./controls.js";
import { heldShader } from "./QtQuick/baked.ts";
import { forBrowser } from "./QtQuick/qsb.ts";
import { QUICK3D } from "./quick3d.js";

// What marks a `.js` file as the script a QML file imports
// (`import "logic.js" as Logic`), which `qmlc` makes a module of. A `.ts`
// or `.lts` module it imports is `qmlc`'s to compile the same way.
const SCRIPT = "qml";
const SCRIPTED = /\.(?:js|ts|lts)$/;

const isScript = (id) => {
  const [file, query] = id.split("?");
  return SCRIPTED.test(file) && new URLSearchParams(query).has(SCRIPT);
};

// A component file: Qt's QML (`.qml`) or Ljós's API (`.ljos`, ljos-ui's
// docs/DIALECT.md §4.23), each the type its name is without the extension.
// A name that starts with a dot is none: `.ljos/` beside a component is
// the directory `ljos` keeps its type cache in, not a component named "".
const COMPONENT = /\.(?:qml|ljos)$/;
const COMPONENT_NAME = /(?:^|[\\/])[^.\\/][^\\/]*\.(?:qml|ljos)$/;
export const isComponentFile = (path) => COMPONENT_NAME.test(path);

// The modules the runtime has, by what they are imported as.
const runtime = import.meta.dirname;
const natives = () => JSON.parse(readFileSync(join(runtime, "package.json"), "utf8")).exports;

// The block a QML file is, as `Module/Name`, if its qmldir has a `# block`
// line naming it (ljos-ui ADR 0003). The module tells apart two blocks of
// one name.
const blockOf = (file) => {
  const qmldir = join(dirname(file), "qmldir");
  if (!existsSync(qmldir)) return null;
  const name = basename(file);
  const lines = readFileSync(qmldir, "utf8").split("\n");
  const block = lines
    .map((line) => line.trim())
    .find((line) => /^#\s*block\s/.test(line) && line.replace(/^#\s*block\s+/, "").split(/\s+/)[2] === name);
  if (!block) return null;
  const module = lines.map((line) => /^\s*module\s+(\S+)/.exec(line)?.[1]).find(Boolean) ?? "";
  return `${module}/${block.replace(/^#\s*block\s+/, "").split(/\s+/)[0]}`;
};

// A block of a page with a live shell is held (`Ljos/Blocks/held.js`).
const held = (code, component, block) =>
  code.replace(new RegExp(`^export default function ${component.replaceAll("$", "\\$")}\\(`, "m"), () => `function ${component}(`) +
  `\nimport { $held as $$held } from ${JSON.stringify(join(runtime, "Ljos/Blocks/held.js"))};\nexport default $$held(${component}, ${JSON.stringify(block)});\n`;

// `ljos-web/QtQuick/Controls`: a module of Qt's, not `ljos-web/object`.
// `ljos-web/Ljos/Controls`: one of Ljós's that is QML (`controls/`), which
// is put together as one of Qt's is; Ljós's others are the runtime's alone.
const MODULE = /^ljos-web\/((?:Qt|Ljos\/)[\w/]*)$/;
// Ljós's roots of QML modules: its controls, and its looks of them
// (`Ljos.Controls.Material`), which are a root of their own so that a page
// that imports none compiles none of them (`controls.js`).
const OURS = [CONTROLS, LOOKS];
// Where `module` is when it is one of Ljós's own of QML, held in
// `controls/` or `looks/`: undefined when it is not.
const ljosHome = (module) => (module.startsWith("Ljos/") ? OURS.map((root) => join(root, module)).find((at) => existsSync(join(at, "qmldir"))) : undefined);
const ofLjos = (module) => ljosHome(module) !== undefined;
// What the name of each module this plugin writes starts with.
const WRITTEN = "\0ljos-web";
const VIRTUAL = "\0ljos-web:";
// The theme an entry reads (ljos-ui's `docs/theme.md`): a module of its own,
// so that a change of the file is taken without the page being made again.
const THEME = "\0ljos-web-theme:";
// A QML file as something other than QML imports it, an entry: the file's
// own module, which QML that imports it has too, given its theme and what a
// dropped shell may use of it. A module of its own: the file is compiled
// once, for whichever import of it comes first, so what it was given as it
// was compiled would go by that order (#509).
const ENTRY = "\0ljos-web-entry:";
// Qt's own QML is of no program, and takes the style of the one that came
// to it: its address says which (`DebugView.qml?for=Material`), and so does
// that of each module on the way.
const FOR = "for";
const carried = (importer) => new URLSearchParams(importer?.split("?")[1]).get(FOR);
// The part of a module that is the types nothing has yet, which the QML of
// the module itself may name: it is there before they are.
const ABSENT = "absent";
// What the runtime has of a Qt module, without the stand-ins of what it
// lacks (`ljos-web/QtQuick3D?present`): what a Ljós name of the module
// (`Ljos.Scene3D`) gives, as ljos-ui's table of that name has no type
// Ljós does not.
const PRESENT = "present";
const PRESENT_OF = /^ljos-web\/(Qt[\w/]*)\?present$/;
// A module a page imports whole only later (`import("ljos-web/QtQuick/Controls")`
// for the compiler a reader edits with), when the page names some of its
// types at once: a module of its own that is the static one again
// (`export *`). Imported later as the same module, the bundler takes all
// of its types to be used at once and puts them in the page's first
// load; behind this, the types the page never names come only with it.
const WHOLE = "\0ljos-web-whole:";
// What a page offers a part its ShellLoader fetches and compiles (#452):
// the page's own modules, as natively the loader resolves a part's
// imports against the application's import paths. A module of its own per
// project and the roots and style its file is compiled with (#454), which
// the page fetches only as such a part is compiled: its first load carries
// only the line that says where it is (`OFFERS`), and what each of its
// ShellLoaders is given (`$offer`).
const PAGE = "\0ljos-web-page:";
// The one function a project's files register, which imports its `PAGE`.
const OFFER = "\0ljos-web-offer:";
// Where that line puts it, which `Ljos/Blocks/part.js` reads.
const OFFERS = 'Symbol.for("ljos-web/page")';
// Compiled QML that makes a ShellLoader: its import of the type, by name
// (`import Ljos.Blocks`) or through a namespace it then names the type
// in (`import Ljos.Blocks as Blocks`, `Blocks.ShellLoader`).
const LOADS = /^import \{[^}]*\bShellLoader\b[^}]*\} from "ljos-web\/Ljos\/Blocks";$/m;
const BLOCKS_AS = /^import \* as ([A-Za-z_$][\w$]*) from "ljos-web\/Ljos\/Blocks";$/gm;
function makesShellLoader(code) {
  if (LOADS.test(code)) return true;
  for (const [, name] of code.matchAll(BLOCKS_AS)) if (new RegExp(`(?<![\\w$.])${name.replaceAll("$", "\\$")}\\.ShellLoader\\b`).test(code)) return true;
  return false;
}
// `code` with each ShellLoader it makes given `offer`, the name of its
// file's offer, as `$offer`: each `createComponent` of the type, by the
// names its import gives it, whose props are written out. One made
// otherwise (props merged from a spread) is given none, and its part is
// compiled against every offer the page made, the first of each module
// taken (`Ljos/Blocks/part.js`).
function givesOffer(code, offer) {
  const names = [];
  for (const [, list] of code.matchAll(/^import \{([^}]*)\} from "ljos-web\/Ljos\/Blocks";$/gm)) {
    for (const part of list.split(",")) {
      const [name, as] = part.trim().split(/\s+as\s+/);
      if (name === "ShellLoader") names.push(as ?? name);
    }
  }
  for (const [, name] of code.matchAll(BLOCKS_AS)) names.push(`${name}.ShellLoader`);
  if (names.length === 0) return code;
  const escaped = names.map((name) => name.replaceAll("$", "\\$").replaceAll(".", "\\."));
  const made = new RegExp(`(\\b_\\$createComponent\\w*\\(\\s*(?:${escaped.join("|")})\\s*,\\s*\\{)`, "g");
  return code.replace(made, `$1 $offer: ${offer},`);
}
// Where a part finds the page's project modules among the files it is
// compiled with: a directory it is told to import from, as `qmlc -I`.
const OFFERED = "page";
// The page's project modules: each directory under `top` whose qmldir says
// it is the module its path from `top` names (`App/Media` is `App.Media`),
// as `qmlc` finds one there. Not in what a build or a package manager
// keeps (a dot directory, `node_modules`), nor in a file selector's.
function projectModules(top) {
  const found = [];
  const walk = (directory, depth) => {
    let entries;
    try {
      entries = readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }
    if (entries.some((entry) => entry.isFile() && entry.name === "qmldir")) {
      const text = readFileSync(join(directory, "qmldir"), "utf8");
      const uri = /^\s*module\s+(\S+)/m.exec(text)?.[1];
      if (uri && join(top, ...uri.split(".")) === directory) found.push([uri, directory]);
    }
    if (depth === 0) return;
    for (const entry of entries) {
      if (entry.isDirectory() && !/^[.+]/.test(entry.name) && entry.name !== "node_modules") walk(join(directory, entry.name), depth - 1);
    }
  };
  walk(top, 6);
  return found;
}
const path = (uri) => uri.replaceAll(".", "/");

// A style of the program's own is a directory of QML files: the types its
// `qmldir` names, or each file that could be one when it has none, as a
// module CMake is yet to write the `qmldir` of.
const bespoke = (style) => (style && isAbsolute(style) ? style : null);
function tailored(directory) {
  const about = described(directory);
  if (about) return [...about.types].map(([name, file]) => [name, join(directory, file)]);
  // `.ljos` first: of two files of one name it is the one read.
  const files = readdirSync(directory)
    .filter((name) => /^[A-Z]\w*\.(?:qml|ljos)$/.test(name))
    .sort((a, b) => b.endsWith(".ljos") - a.endsWith(".ljos"));
  const types = new Map();
  for (const name of files) {
    const type = name.replace(COMPONENT, "");
    if (!types.has(type)) types.set(type, join(directory, name));
  }
  return [...types];
}
// What a watcher is given to hear of `file`: itself, or where the directory
// it would be in is not there either, the first directory that is missing.
// A watcher looks for what is missing in the directory above it only.
function firstMissing(file) {
  let at = file;
  while (!existsSync(dirname(at))) at = dirname(at);
  return at;
}
// What a style is called where only a name will do: a file selector.
const called = (style) => (bespoke(style) ? basename(style) : style);
// What Qt falls back on for the controls such a style does not have.
const FALLBACK = "Basic";

// What the Qt installed here says of itself: where it keeps its QML modules
// and its tools, and which Qt it is. Only a Qt 6 is one: Qt 5's `qtpaths`,
// which a machine may have on its path beside or instead of Qt 6's, knows
// no `--query`, and Qt 5's `qmake` answers of a Qt whose QML no runtime
// here compiles. What a tool says on its way to failing is nobody's
// business: the next one is asked.
// Asked once a process for each PATH: each build is a plugin of its own, and
// three spawns of `qtpaths` a build held the event loop each time.
const installations = new Map();
export function installed() {
  const path = process.env.PATH ?? "";
  if (!installations.has(path)) installations.set(path, askInstalled());
  return installations.get(path);
}

function askInstalled() {
  for (const tool of ["qtpaths6", "qtpaths", "qmake6", "qmake"]) {
    const ask = (what) => {
      const asked = spawnSync(tool, [tool.startsWith("qmake") ? "-query" : "--query", what], { encoding: "utf8" });
      return asked.status === 0 ? asked.stdout.trim() : "";
    };
    const version = ask("QT_VERSION");
    if (!/^([6-9]|\d{2,})\./.test(version)) continue;
    const qml = ask("QT_INSTALL_QML");
    if (qml) return { qml, bins: ask("QT_INSTALL_BINS"), version };
  }
  return {};
}

// Whether a directory of QML modules has Qt's controls: a Qt 6's, or one
// that stands in for it with them.
export const hasControls = (root) => existsSync(join(root, "QtQuick/Controls/qmldir"));

// The kernel a build's graph runs on: Solid's signals, the default, or
// Ljós's graph compiled to wasm where `LJOS_KERNEL=wasm` opts in. Any
// other value is refused rather than read as the default, so a suite
// meant for the wasm kernel never passes on Solid's.
export function kernelNamed(env = process.env) {
  const named = env.LJOS_KERNEL ?? "";
  if (named === "" || named === "solid") return "solid";
  if (named === "wasm") return "wasm";
  throw new Error(`LJOS_KERNEL is ${JSON.stringify(named)}; it is "wasm", "solid" or unset`);
}

// The resolve conditions that pick that kernel through `#kernel`.
export const kernelConditions = (env = process.env) => (kernelNamed(env) === "wasm" ? ["ljos-wasm-kernel"] : []);

// `qrc:/qt-project.org/imports/QtQuick/Controls/Basic/images/check.png`:
// where a module of Qt's keeps the pictures its QML names, inside the plugin
// that is the module. They are read out of it by Qt's own `qml` tool, into
// `directory`, once.
const KEPT = "qrc:/qt-project.org/imports";
// `qrc:/qtquick3deffects/shaders/blur.frag`: what else the QML of a module
// names that its plugin keeps, under a name of the plugin's own: the shaders
// of an effect of QtQuick3D.Effects, and the pictures they read.
const OWN = "ljos-quick3d/";
const LODGED = /qrc:\/((?!qt-project\.org\/)[\w-]+(?:\/[\w-]+)*)\/[\w.-]+/g;

const EXTRACT = (uri, folder) => `import QtQml
import Qt.labs.folderlistmodel
import ${uri} as Module

QtObject {
    id: root
    property FolderListModel folder: FolderListModel {
        showDirs: false
        folder: "${folder}"
        onStatusChanged: if (status === FolderListModel.Ready) root.read()
    }
    property Timer late: Timer { interval: 5000; running: true; onTriggered: Qt.quit() }
    function read() {
        for (let i = 0; i < folder.count; i++) {
            const name = folder.get(i, "fileName")
            const get = new XMLHttpRequest()
            get.open("GET", folder.folder + "/" + name, false)
            get.responseType = "arraybuffer"
            get.send()
            console.log("kept", name, Qt.btoa(get.response))
        }
        Qt.quit()
    }
}
`;

function extract(tool, uri, folder, directory) {
  mkdirSync(directory, { recursive: true });
  const script = join(directory, ".extract.qml");
  writeFileSync(script, EXTRACT(uri, folder));
  const ran = spawnSync(tool, [script], {
    encoding: "utf8",
    timeout: 20000,
    maxBuffer: 1 << 26,
    // Without a terminal Qt logs to the journal; without a display it has
    // nowhere to be.
    env: { ...process.env, QT_FORCE_STDERR_LOGGING: "1", QML_XHR_ALLOW_FILE_READ: "1", QT_QPA_PLATFORM: "offscreen" },
  });
  if (ran.error) return ran.error.message;
  for (const [, name, data] of ran.stderr.matchAll(/kept (\S+) (\S+)/g)) {
    writeFileSync(join(directory, name), Buffer.from(data, "base64"));
  }
  return null;
}

// What Qt's `tool` reads of `folder` out of the plugin of the module `uri`,
// kept in `directory` of the cache for the builds after: the names of the
// files, and what went wrong running it. Builds that run at once share the
// cache, so a folder is there whole or not at all: it is read into one of
// this build's own and put in place when it is done, and one already there
// is never moved or taken away, as another build may be reading it. Nothing
// but this puts a folder there (see `READ_OUT`), so one in the way is
// another build's, whole. What Qt read nothing of (one that ran out of time
// on a busy machine reads nothing) is not kept: the next build asks Qt again.
export function readOut(tool, uri, folder, directory) {
  const names = () => {
    try {
      return readdirSync(directory).filter((name) => !name.startsWith(".") && !name.includes("@"));
    } catch {
      return [];
    }
  };
  const there = names();
  if (there.length > 0) return { names: there, failed: null };
  mkdirSync(dirname(directory), { recursive: true });
  const own = mkdtempSync(`${directory}.reading-`);
  let failed;
  try {
    failed = extract(tool, uri, folder, own);
    if (readdirSync(own).some((name) => !name.startsWith(".") && !name.includes("@"))) {
      try {
        renameSync(own, directory);
      } catch (error) {
        // Another build put the folder in place first: its is as good. A
        // folder in the way with nothing of Qt's in it no build put there
        // (one is only ever put in place with names in it). It is not taken
        // away here: a build that took one away could take another's that
        // had just been put in its place.
        if (names().length === 0) {
          throw new Error(`ljos-web: ${directory} is in the way of what is read out of Qt and holds nothing of it; take it away and build again`, { cause: error });
        }
      }
    }
  } finally {
    rmSync(own, { recursive: true, force: true });
  }
  return { names: names(), failed };
}

// Where in the cache what is read out of Qt is kept. Builds before
// `readOut` read straight into the cache's top, and could leave a folder
// there half read; this is a place of its own, which they never wrote.
const READ_OUT = "read-out";

// `wave.frag.qsb`: a shader as Qt draws with it, baked by Qt's `qsb` tool
// from its source, `wave.frag`, when a program is built. What a browser wants
// of it is the text for OpenGL ES: from the file when it is there and has one,
// otherwise made from the source with no tool of Qt's, which a machine that
// builds for the web need not have.
const BAKED = ".qsb";

// `ripple.wgsl`: a shader a `ShaderItem` draws (`import "ripple.wgsl" as
// Ripple`), in WGSL, or a `.frag` with the `.vert` beside it, or the
// `.ljsh` made of either. What a page is given of it is the `.ljsh`,
// which `qmlc --shader` makes: both stages in WGSL and in GLSL ES 3.00,
// and where each uniform is, so a browser compiles nothing but the
// stages. The type the import names is `ripple.wgsl/Shader.ljos`, a file
// on no disk: `qmlc` makes it of the shader, a property each uniform.
const SHADER = /\.(?:wgsl|frag|ljsh)$/;
const SHADER_TYPE = /\.(?:wgsl|frag|ljsh)\/Shader\.ljos$/;
// The query a shader's type imports its shader under: what a page is given
// of that is its `.ljsh`, and of the same file named anywhere else the file.
const DRAWN = "ljsh";
const isDirectory = (path) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

// A project's type dumps (`ljostypes.json`, as `ljos types` writes them),
// and where `qmlc --types` shows the stand-ins it makes of them: files that
// are on no disk, which `qmlc` compiles from the dumps.
const DUMP = "ljostypes.json";
const DUMPED = ".ljostypes";

// Every dump under `directory`, as a project keeps them beside the code that
// writes each. What is no source of the project's is not looked in: a
// directory starting with a dot (the stand-ins' own), a file selector's
// (`+Material`), or `node_modules`.
function dumpsUnder(directory, found = []) {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (entry.isDirectory()) {
      if (!/^[.+]/.test(entry.name) && entry.name !== "node_modules") dumpsUnder(join(directory, entry.name), found);
    } else if (entry.name === DUMP) {
      found.push(join(directory, entry.name));
    }
  }
  return found;
}

// The stand-in `source` is, from `importer`: a file in a `.ljostypes`
// directory, which is not there to be found. A stand-in imports another by
// a path that need not name the directory.
function standIn(source, importer, root) {
  const [path] = source.split("?");
  if (!path.endsWith(".qml")) return null;
  let file = null;
  if (/^\.\.?\//.test(path)) file = importer ? join(dirname(importer.split("?")[0]), path) : null;
  // An address the page asks for: of a file outside the root, from the
  // root, or a path already.
  else if (path.startsWith("/@fs/")) file = path.slice("/@fs".length);
  else if (path.startsWith("/")) file = path.startsWith(root + sep) ? path : join(root, path);
  return file?.includes(`${sep}${DUMPED}${sep}`) ? file : null;
}

// The generated face of a dump's stand-in, if the application has one.
function faceOf(faces, file) {
  const at = file.lastIndexOf(`${sep}${DUMPED}${sep}`);
  const face = join(faces, file.slice(at + DUMPED.length + 2).replace(/\.qml$/, ".js"));
  return existsSync(face) ? face : null;
}

function baked(context, file) {
  const source = file.slice(0, -BAKED.length);
  const there = existsSync(file);
  let text = null;
  if (there) {
    context.addWatchFile(file);
    const bytes = readFileSync(file);
    // One that cannot be read holds nothing, as one is on the page.
    try {
      text = heldShader(bytes[4] === 0x78 ? inflateSync(bytes.subarray(4)) : bytes);
    } catch {
      text = null;
    }
  }
  if (!text) {
    if (existsSync(source)) {
      context.addWatchFile(source);
      text = forBrowser(readFileSync(source, "utf8"), source.endsWith(".vert") ? "vertex" : "fragment");
    } else if (!there) {
      context.error(`${file} is not there, nor is ${source} to bake it from`);
    } else {
      // Many a program ships only what is baked. That it can't be used is for
      // the effect's `status` and `log` to say, when the program runs: the rest
      // of the program is not stopped from being built.
      const said = `${basename(file)} holds no shader for OpenGL ES`;
      context.warn(said);
      text = `#version 300 es\n#error ${said}\n`;
    }
  }
  return `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`;
}

// What a `qmldir` says its module is made of: the QML files that are its
// types (and which of them are singletons), and the modules that come with it. Of `optional import`s one comes,
// the `default import` when the program chooses no other: a style.
function described(directory) {
  const file = join(directory, "qmldir");
  if (!existsSync(file)) return null;
  const types = new Map();
  const singletons = new Set();
  const imports = [];
  const defaults = [];
  let optional = false;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const words = line.split("#")[0].trim().split(/\s+/);
    const singleton = words[0] === "singleton";
    if (singleton || words[0] === "internal") words.shift();
    if (words[0] === "import" && words[1]) imports.push(words[1]);
    else if (words[0] === "optional" && words[1] === "import") optional = true;
    else if (words[0] === "default" && words[1] === "import" && words[2]) defaults.push(words[2]);
    else if (/^[A-Z]/.test(words[0] ?? "") && isComponentFile(words.at(-1)) && words.length <= 3) {
      types.set(words[0], words.at(-1));
      if (singleton) singletons.add(words[0]);
    }
  }
  // With nothing to choose from, a default is an import as any other.
  if (!optional) imports.push(...defaults);
  return { file, types, singletons, imports, style: optional ? (defaults[0] ?? null) : null };
}

// What a `qtquickcontrols2.conf` says, by its groups: `[Material]`, and
// under it `Theme=Dark`.
function conf(file) {
  const groups = {};
  let group = null;
  for (const line of existsSync(file) ? readFileSync(file, "utf8").split("\n") : []) {
    const text = line.trim();
    const named = text.match(/^\[(.*)\]$/);
    if (named) group = groups[named[1]] ??= {};
    else if (group && /^[^;#=][^=]*=/.test(text)) {
      const at = text.indexOf("=");
      group[text.slice(0, at).trim()] = text.slice(at + 1).trim().replace(/^"(.*)"$/, "$1");
    }
  }
  return groups;
}

// The names a module of the runtime's exports, its `export *` followed. A
// type it exports is not one: it is gone once the types are stripped.
export function exported(context, file, names = new Set(), seen = new Set()) {
  if (seen.has(file) || !existsSync(file)) return names;
  seen.add(file);
  context.addWatchFile(file);
  // A module ported to TypeScript is parsed as TypeScript: its `import type`
  // is not JavaScript. The runtime's files are parsed with the runtime's own
  // Vite, not the bundler's `this.parse`: a site on an older Vite parses with
  // Rollup, which reads JavaScript only and says nothing of `lang`.
  const lang = file.endsWith(".ts") ? "ts" : "js";
  for (const node of parseAst(readFileSync(file, "utf8"), { lang }).body) {
    if (node.exportKind === "type") continue;
    if (node.type === "ExportAllDeclaration") {
      if (node.exported) names.add(node.exported.name ?? node.exported.value);
      else if (/^\.\.?\//.test(node.source.value)) exported(context, join(dirname(file), node.source.value), names, seen);
    } else if (node.type === "ExportNamedDeclaration") {
      for (const specifier of node.specifiers) {
        if (specifier.exportKind !== "type") names.add(specifier.exported.name ?? specifier.exported.value);
      }
      if (node.declaration?.id) names.add(node.declaration.id.name);
      for (const declarator of node.declaration?.declarations ?? []) names.add(declarator.id.name);
    }
  }
  return names;
}

// Vite's watcher says nothing of a second change of a file within 50 ms of
// the first, then or after (chokidar's throttle): a save right after a save
// would go unseen. So a change is told, and the file is looked at once more
// after that window and told again if it is not what it was. Nothing is
// looked at while nothing changes.
const AFTER_THROTTLE_MS = 60;
const trailing = new Map();
const stamp = (file) => {
  try {
    const { mtimeMs, size, ino } = statSync(file);
    return `${mtimeMs}:${size}:${ino}`;
  } catch {
    return "gone";
  }
};
function told(file, send) {
  clearTimeout(trailing.get(file));
  const seen = stamp(file);
  send();
  const timer = setTimeout(() => {
    trailing.delete(file);
    if (stamp(file) !== seen) told(file, send);
  }, AFTER_THROTTLE_MS);
  timer.unref?.();
  trailing.set(file, timer);
}

/** What a program reads as data rather than shows. */
const DATA = /\.(?:json|txt|csv|xml|obj|gltf|glb|bin)$/i;

// Whether a compiled document names a type that is drawn in space, a View3D
// or a graph in space, which is one: imported by its name, or used through
// its module's (`import QtQuick3D as Q3D`, then `Q3D.View3D`). A module's
// name alone says nothing: QtGraphs has graphs in the plane too.
const SPACE_TYPES = "View3D|Bars3D|Scatter3D|Surface3D";
const SPACE_NAMED = new RegExp(`^import \\{[^}]*\\b(?:${SPACE_TYPES})\\b[^}]*\\} from "ljos-web/(?:Qt(?:Quick3D|Graphs)|Ljos/Scene3D)";$`, "m");
const SPACE_MODULE = /^import \* as ([A-Za-z_$][\w$]*) from "ljos-web\/(?:Qt(?:Quick3D|Graphs)|Ljos\/Scene3D)";$/gm;
const drawsInSpace = (code) =>
  SPACE_NAMED.test(code) ||
  [...code.matchAll(SPACE_MODULE)].some(([, name]) => new RegExp(`(?<![\\w$.])${name.replaceAll("$", "\\$")}\\.(?:${SPACE_TYPES})\\b`).test(code));
// Where a compiled document's component begins, which is run each time one
// is made: a document's, or a singleton's (`function Name$component(`,
// exported apart as what makes it once).
const MADE = /^(?:export default function [A-Za-z_$][\w$]*|function [A-Za-z_$][\w$]*\$component)\([^)]*\) \{$/m;
// Such a document asks for the wgpu renderer first thing as one is made,
// before its first view is (`QtQuick3D/early.js`); on the JavaScript
// renderer it asks nothing. As it is made, not as its module is run: an
// application has its pages' documents in what it loads at once, and a
// page that is not shown makes no view. Where a view may draw on wgpu by
// default (the dev server, a build for wgpu) the renderer's address comes
// with the ask; a build for the JavaScript renderer holds it apart, so no
// page names the renderer in what it loads first (`early-held.js`).
// A document that draws in space and has no such start is said: its view
// still draws, fetching the renderer itself, but the ask is lost.
function askingEarly(code, atOnce, warn) {
  if (!drawsInSpace(code)) return code;
  if (!MADE.test(code)) {
    warn("draws in space, but where its component begins is not known, so it does not ask for the wgpu renderer early");
    return code;
  }
  return `import { early as $$early3d } from "ljos-web/${atOnce ? "early3d" : "early3d-held"}";\n${code.replace(MADE, (start) => `${start}\n\t$$early3d();`)}`;
}

// Whether a compiled document or script reads an object's `arguments`
// (`App.arguments`, `Qt.application.arguments`): a property read, which
// neither a comment nor a function's own `arguments` is. Destructuring
// reads one too (`const { arguments: args } = app`, ljos-web#431), and
// looks as an object's own `arguments:` does, which brings the small
// module that reads them where nothing needed it, against a program given
// no arguments. A name computed as the program runs is not seen.
const READS_ARGUMENTS = /\.arguments\b|\[\s*["']arguments["']\s*\]|[{,]\s*["']?arguments["']?\s*:/;
// Such a one brings the reading of the page's address and query
// (`QtQml/started.ts`), which no other page loads (ljos-web#406).
const startedFor = (code) => (READS_ARGUMENTS.test(code) ? `import "ljos-web/started";\n${code}` : code);
// A document that gives a view or a positioner a transition for its items
// brings what runs those (`QtQuick/viewtransitions.js`), which no other
// page loads (ljos-web#504): `add: Transition { … }` and `add: other`,
// `view.displaced = other`, and the name as an alias, a `Binding` or a
// `PropertyChanges` has it. Another object's property of the same name
// brings it for nothing; a name computed as the program runs is not seen.
const TRANSITION = "(?!null\\b)[A-Za-z_][\\w$]*\\s*[,}]";
const named = (name) => `\\.${name} = |"${name}"(?:\\] = |[\\],])`;
const MOVES_ITEMS = ((name) => new RegExp(`\\bget ${name}\\(\\)|[{,]\\s*${name}: ${TRANSITION}|${named(name)}`))(
  "(?:populate|(?:add|move|remove)(?:Displaced)?|displaced)",
);
// Ljos.Ui's views call `add` and `remove` `enter` and `exit`, which a popup
// has too: those are asked of the views alone. Whose they are where a
// component is given one, the component knows: one that is such a view
// brings the module for whatever its users give it.
const VIEW = "(?:[\\w$]+\\.)?(?:ListView|GridView)\\b";
const PASSES = "(?:enter|exit)";
const PASSES_ITEMS = new RegExp(
  `^Object\\.setPrototypeOf\\([\\w$]+, ${VIEW}|${named(PASSES)}|` +
    `^(\\t*)[^\\t\\n].*createComponent\\(${VIEW}, \\{(?:.* ${PASSES}: ${TRANSITION}|\\n(?:\\1\\t.*\\n)*?\\1\\t(?:get ${PASSES}\\(\\)|${PASSES}: ${TRANSITION}))`,
  "m",
);
const HAS_VIEW = new RegExp(`createComponent\\(${VIEW}`);
const movesItems = (code) =>
  MOVES_ITEMS.test(code) ||
  (code.includes('"ljos-web/Ljos/Ui"') &&
    HAS_VIEW.test(code) &&
    // Without the names alone of what an object is given as objects of its own.
    PASSES_ITEMS.test(code.replace(/\$made: \[[^\]]*\]/g, "")));
const movedFor = (code) => (movesItems(code) ? `import "ljos-web/viewtransitions";\n${code}` : code);
// One that says `delayRemove` brings what keeps the delegate of a row that
// went (`QtQuick/delayremove.js`), which no other page loads (ljos-web#514).
const heldFor = (code) => (/\bdelayRemove\b/.test(code) ? `import "ljos-web/delayremove";\n${code}` : code);

// The compiler as what is run from anywhere: it is run from other directories,
// where a path the caller gave would mean something else. A bare name is left
// for the PATH.
export const compilerAt = (qmlc) => (qmlc.includes("/") || qmlc.includes(sep) ? resolvePath(qmlc) : qmlc);

// How long one run of the compiler may take. Each is run to its end and
// holds Node's event loop meanwhile, so no timer of the caller's can end a
// compiler that hangs: this is the only bound there is. One file, or the
// imports of a bundle, takes well under a second.
export const COMPILER_TIMEOUT = 60_000;

// `qmlc` run with `args` to its end, as spawnSync runs it, within
// COMPILER_TIMEOUT (or `options.timeout`): a run that does not end is
// killed, its `error` saying so.
export function runCompiler(qmlc, args, options = {}) {
  const { timeout = COMPILER_TIMEOUT } = options;
  const ran = spawnSync(qmlc, args, { ...options, timeout });
  if (ran.error?.code === "ETIMEDOUT") ran.error.message = `it did not end within ${timeout / 1000} s (${[qmlc, ...args].join(" ")})`;
  return ran;
}

// What the compiler's tables say of each module (`--types`, the types Qt
// has of it in C++; `--qml-types`, those it has as QML files), for every
// build this process runs with that compiler in that environment: the same
// of each, and asked of one module a run, each holding the event loop, they
// were fifty runs a build. Run with no root, the compiler is the one to say
// what of the environment it reads: today none of it (its tables are built
// in), but a build under another Qt (controls.spec's `withoutQt`) is not
// given what was asked under this one.
const tables = new Map();
const tablesKey = (qmlc) =>
  JSON.stringify([compilerStamp(compilerAt(qmlc)), ...["PATH", "QT_INSTALL_QML", "QML_IMPORT_PATH"].map((name) => process.env[name] ?? null)]);
function tablesOf(qmlc) {
  const key = tablesKey(qmlc);
  if (!tables.has(key)) tables.set(key, new Map());
  return tables.get(key);
}

// What a compile run with `argv` (the file to compile last) reads besides
// its environment: the directories it is told to look in, as `trees`, and
// the type dumps it is told of, as `files`, each as the path it was given.
// Null where an argument says something this does not know what of it is
// read: such a compile is not kept.
const LOOKS_IN = new Set(["--root", "-I", "--import-path", "--with", "--qt"]);
const VALUED = new Set(["--emit", "--select", "--compat", "--style", "--host", "--runtime", "--inspect", "--component-extension"]);
const SWITCHES = new Set(["--compat-report", "--compat-report-json", "--schemas-json", "--alone", "--shell", "--urls-on-assignment"]);
function compileReads(argv) {
  const trees = [];
  const files = [];
  for (let at = 0; at < argv.length - 1; at++) {
    const arg = argv[at];
    if (arg === "--types" && argv[at + 1]?.endsWith(".json") && at + 1 < argv.length - 1) files.push(argv[++at]);
    else if (LOOKS_IN.has(arg)) trees.push(argv[++at]);
    else if (VALUED.has(arg)) at++;
    else if (!SWITCHES.has(arg)) return null;
  }
  return { trees, files };
}

// The modules there are under a root: each directory with a `qmldir`.
const rooted = new Map();
function modulesUnder(root) {
  if (!rooted.has(root)) {
    rooted.set(
      root,
      readdir(root, { recursive: true }).then(
        (paths) => paths.filter((path) => basename(path) === "qmldir" && path !== "qmldir").map((path) => dirname(path).split(sep).join("/")),
        () => [],
      ),
    );
  }
  return rooted.get(root);
}

// Each module under `roots` and each the runtime has, asked of in one run
// of each kind, which does not hold the event loop. What one is not known
// for (a run that failed) is asked of when a build needs it, as before.
const prefetching = new Map();
async function prefetchTables(qmlc, roots, exported) {
  const known = tablesOf(qmlc);
  const modules = new Set(exported.filter((key) => key.startsWith("./Qt")).map((key) => key.slice(2)));
  for (const root of roots) for (const module of await modulesUnder(root)) modules.add(module);
  await Promise.all(
    ["--types", "--qml-types"].map(async (kind) => {
      const asking = [...modules].filter((module) => !known.has(`${kind} ${module}`)).sort();
      if (asking.length === 0) return;
      const key = `${tablesKey(qmlc)} ${kind} ${asking.join(" ")}`;
      if (!prefetching.has(key)) {
        prefetching.set(
          key,
          // In the environment the tables are kept for, though the run waits
          // for a turn while it changes.
          compilerRun(qmlc, [kind, ...asking.map((module) => module.replaceAll("/", "."))], { encoding: "utf8", maxBuffer: 1 << 26, env: { ...process.env } }).then((ran) => {
            if (ran.error || ran.status !== 0) return;
            // A line a module, its URI and then its types; none for a
            // module the table lacks.
            const lines = new Map(
              ran.stdout
                .split("\n")
                .filter((line) => line.trim())
                .map((line) => {
                  const [uri, ...names] = line.trim().split(" ");
                  return [uri, names];
                }),
            );
            for (const module of asking) {
              const names = lines.get(module.replaceAll("/", ".")) ?? [];
              known.set(`${kind} ${module}`, names.length > 0 ? names : null);
            }
          }),
        );
        // Shared only while it runs: a run that failed is asked again by a
        // later build.
        const forget = () => prefetching.delete(key);
        prefetching.get(key).then(forget, forget);
      }
      await prefetching.get(key);
    }),
  );
}

// How many compiles a dev server runs at once: a style of controls is
// dozens of files asked for together.
const COMPILING_AT_ONCE = Math.max(1, availableParallelism());
let compilesRunning = 0;
const compilesWaiting = [];

// What a line of what `qmlc` says begins with where it warns.
const WARNING = "warning: ";
// What `warned` knows the two askings of a file by: its compile by its path,
// and the lookup of its blocks. A path may have any text in it, so neither
// is ever taken apart again.
const lookupOf = (file) => `--shell ${file}`;
const askingsOf = (file) => [file, lookupOf(file)];

// What `qmlc --compat-report-json` and `--schemas-json` said among the rest
// of its stderr: each line that is a `{ kept, cause }` record, each that is
// a `{ schemas, read, failed }` one, and the other lines as they are.
function saidRecords(stderr) {
  const records = [];
  const schemas = [];
  const rest = [];
  for (const line of stderr.split("\n")) {
    if (line.startsWith("{")) {
      try {
        const record = JSON.parse(line);
        if (typeof record?.kept === "string" && typeof record.cause === "string") {
          records.push(record);
          continue;
        }
        if (typeof record?.schemas === "string" && Array.isArray(record.read)) {
          schemas.push(record);
          continue;
        }
      } catch {
        // Not a record: said as the compiler wrote it.
      }
    }
    rest.push(line);
  }
  return { records, schemas, rest: rest.join("\n") };
}

// The same run for a dev server, which has to keep answering while it
// compiles: a page's pictures, and every other page it serves. With
// `runCompiler` one example's controls held the server for ten seconds and
// more, and what another page asked for in that time came after it had
// been given up on. Bounded as spawnSync is: `maxBuffer` for each stream,
// and `timeout`, after which the run is killed and its `error` says so.
export async function compilerRun(qmlc, args, options = {}) {
  const { timeout = COMPILER_TIMEOUT, maxBuffer = 1 << 20, encoding, ...spawning } = options;
  if (compilesRunning >= COMPILING_AT_ONCE) await new Promise((go) => compilesWaiting.push(go));
  compilesRunning++;
  try {
    return await new Promise((done) => {
      const child = spawn(qmlc, args, { ...spawning, stdio: ["ignore", "pipe", "pipe"] });
      const streams = { stdout: [], stderr: [] };
      let error = null;
      // What the compiler started is not killed with it, and may hold its
      // output open: `close` comes once the pipes are, so they are closed
      // here, as spawnSync closes them.
      const end = (why) => {
        error ??= why;
        child.kill("SIGKILL");
        child.stdout.destroy();
        child.stderr.destroy();
      };
      const timer = setTimeout(() => {
        const late = new Error(`it did not end within ${timeout / 1000} s (${[qmlc, ...args].join(" ")})`);
        late.code = "ETIMEDOUT";
        end(late);
      }, timeout);
      for (const [name, chunks] of Object.entries(streams)) {
        let size = 0;
        child[name].on("data", (chunk) => {
          size += chunk.length;
          if (size > maxBuffer) end(Object.assign(new Error(`${name} maxBuffer length exceeded`), { code: "ENOBUFS" }));
          else chunks.push(chunk);
        });
      }
      child.on("error", (why) => (error ??= why));
      child.on("close", (status, signal) => {
        clearTimeout(timer);
        const text = (chunks) => (encoding ? Buffer.concat(chunks).toString(encoding) : Buffer.concat(chunks));
        done({ status, signal, stdout: text(streams.stdout), stderr: text(streams.stderr), error: error ?? undefined });
      });
    });
  } finally {
    compilesRunning--;
    compilesWaiting.shift()?.();
  }
}

// - `qmlc`, `args`: the compiler and what it is run with, or a function of
//   the file compiled that gives that: `--urls-on-assignment` for a program
//   that sets `QML_COMPAT_RESOLVE_URLS_ON_ASSIGNMENT`, whose paths are taken
//   from the file they are written in whatever they are given to.
// - `qt`: where the QML modules of Qt are, when not where `qtpaths` says:
//   a directory, or several, a module being of the first to have it. When
//   not given, `QML_IMPORT_PATH` names more of them, as it does to Qt.
// - `styles`: whose QML the styles of Qt Quick Controls are: "qt", the
//   installed Qt's own, or "ljos", Ljós's (`controls/`, with Ljós's
//   metrics), which need no Qt. Otherwise Qt's where there is a Qt with
//   them (`qt`, or what `qtpaths` says) and Ljós's where there is none. With
//   Ljós's, a module of Qt's that Ljós has no style of (Imagine) is still
//   the installed Qt's.
// - `style`: what `import QtQuick.Controls` is, "Material" or "Fusion": a
//   name, or a function of the file that imports it when the files of one
//   build are not all of one style. Otherwise the one the settings name,
//   and Qt's default when there is none. A directory is a style of the
//   program's own, as `QQuickStyle::setStyle` takes one: the controls its
//   QML files are, and Basic's for the rest.
// - `controls`: the settings of Qt Quick Controls, which an application of
//   Qt's has in its `qtquickcontrols2.conf`: that file, or its groups
//   (`{ Material: { Theme: "Dark" } }`), or a function of the file that
//   imports the controls, as `style` is.
// - `standins`: directories of QML modules, each with its `qmldir`, that
//   stand in for the types a program has in C++, where there is no C++: or
//   a function of the file compiled that gives them.
// - `root`: the directory of the project, whose modules are the `qmldir`
//   and `CMakeLists.txt` files under it: or a function of the file compiled
//   that gives it. Otherwise each file's is the nearest directory above it
//   whose `CMakeLists.txt` starts a project, or its own.
// - `importPaths`: directories looked in for a module before the root, as
//   Qt's `-I` (`mocks`, so that `App.Media` is `mocks/App/Media`), the first
//   to have it deciding: or a function of the file compiled that gives them.
// - `theme`: the theme file an entry reads (a path from Vite's root), in place
//   of the `theme.json` nearest it from its directory up to the project's
//   (`root`, or the `--root` its `args` give, or its own directory); `false`
//   for none. Or a function of the entry that gives one of those. A theme
//   with a mistake in it fails the build, and in the dev server keeps the
//   page's theme as it was. An entry is a QML file imported by anything but
//   QML.
// - `seedHue`: the hue the page's palette is made from, which a theme's
//   colours are held to unless the theme sets its own: or a function of the
//   entry. Otherwise the module's.
// - `inspect`: true for a build `ljos-web/inspect` reads, whose objects,
//   bindings and `console` lines say where they are written, each file by
//   its path from Vite's root: or a function of the file compiled that says,
//   true, or the name the file is given there instead of that path.
//   For a dev server; a page built for people to use leaves it out and
//   carries none of it.
// - `types`: the type dumps (`ljostypes.json`) of the types a program
//   registers from Rust, whose types stand in as `ljos run --types` makes
//   them: paths (from Vite's root), or a function of the file compiled that
//   gives them; `[]` for none. Otherwise every `ljostypes.json` in the
//   project (`root`, or the `--root` its `args` give), or, with none named,
//   the one in the file's own directory, as native Ljós reads the one in
//   its project's directory. Several are read as one, and a dump that does
//   not read fails the compile, naming it.
// - `liveShell`: true for a page whose visitors may drop a shell of their
//   own over its blocks (`ljos-web/live`, docs/LJOS_WEB.md A9),
//   `{ site }` to name what the shell is kept under (the project's
//   directory's name otherwise), or a function of the file compiled that
//   says. A block of such a page is one instance whichever shell shows it,
//   and an entry carries what it is compiled against. Off, a page has none
//   of it.
// - `offerModules`: true, the default, for a page whose ShellLoader
//   compiles a part it fetches against the page's own modules, as the same
//   instances (#452): Ljós's QML modules in the page's style, and the
//   project's modules (each directory under the project or an import path
//   whose qmldir names it). What the page fetches for it comes only as such
//   a part is compiled; the QML that makes a ShellLoader carries the one
//   line that says where it is. Still, in a build the page's chunks are
//   split to share those modules with it, which costs the first load a
//   little (ljos.dev's / ~5 kB gzip). False for none: a part gets the
//   runtime's.
// - `lacking`: a function told `{ source, importer, why }` for each import
//   the runtime does not have, which is then left out of the bundle
//   (external) instead of stopping it. For a build of many programs at once
//   that leaves out the ones the runtime cannot run: one bundle names them
//   all, where a stopped one names one a build. Otherwise the build stops
//   at the first, naming the file that asked.
// - `compat`: "keep" or "lower", or a function of the file compiled that
//   gives one (docs/LJOS_WEB.md A35). "lower" has `qmlc` lower a project's
//   Qt QML to Ljós's API before compiling it, each file with the files it
//   names or none of them, as `ljos run --compat lower` does; "keep", the
//   default, compiles each as it is written. Qt's own QML is never lowered.
//   Each file the pass keeps as it is written is a warning naming it and
//   why (`qmlc --compat-report-json`), once.
// - `kept`: a Map the plugin puts each file the pass kept in, by its path,
//   with why, for a build that gives the list back (`buildSite`). Builds
//   sharing it warn of a file once between them.
// - `warned`: a Map likewise of what the compiler warned of (an animation
//   given to a signal handler, a file it left out), for builds that are to
//   say each once between them.
// - `compileCache`: a directory where the compiles of Qt's own QML and of
//   Ljós's (the modules every page imports alike) are kept for every build
//   that names it, in this process or another (compile-cache.js): the
//   builds of one test run. `LJOS_WEB_COMPILE_CACHE` names one otherwise;
//   with neither, nothing is kept beyond the build. A dev server, whose
//   files change under it, asks every time.
// - `answers`: a Map the plugin keeps what the compiler said in, for a
//   build that shares it with another build of the same files at the same
//   time (a site's page and its server bundle, `buildSite`): what one has
//   asked, the other takes rather than asks again. A dev server's files
//   change under it, so it asks every time.
export default function qml({
  faces,
  qmlc = "qmlc",
  args = [],
  qt,
  styles,
  style,
  controls,
  standins = [],
  root,
  importPaths = [],
  theme,
  seedHue,
  inspect = false,
  types,
  liveShell = false,
  offerModules = true,
  lacking,
  answers,
  compileCache = process.env.LJOS_WEB_COMPILE_CACHE || null,
  compat = "keep",
  kept: passKept = new Map(),
  warned = new Map(),
} = {}) {
  let asked;
  const found = () => (asked ??= installed());
  const elsewhere = process.env.QML_IMPORT_PATH?.split(delimiter) ?? [];
  const qts = [qt ?? [...elsewhere, process.env.QT_INSTALL_QML ?? found().qml]].flat().filter(Boolean);
  // Ljós's controls are looked in first, so that each module of them is
  // theirs and none of the installed Qt's QML comes in with them.
  const ljos = (styles ?? (qts.some(hasControls) ? "qt" : "ljos")) === "ljos";
  // Ljós's 3D is last: what there is where no Qt has those modules. A Qt that
  // has them has all of them, with what Ljós has not written.
  const roots = [...(ljos ? OURS : []), ...qts, QUICK3D];
  // Where the compiler looks: Ljós's own modules (`Ljos.Controls`) are in
  // `controls/` and `looks/` whichever style the controls of Qt's are, and after
  // every Qt where those are Qt's own.
  const searched = ljos ? roots : [...roots, ...OURS];
  // Where a module of Qt's is: null when Qt has none of that name here.
  // One of Ljós's is only ever Ljós's.
  const home = (module) => {
    if (module.startsWith("Ljos/")) return ljosHome(module) ?? null;
    const root = roots.find((root) => existsSync(join(root, module, "qmldir")));
    return root ? join(root, module) : null;
  };
  const set = (importer) => {
    const given = typeof controls === "function" ? controls(importer) : controls;
    const groups = typeof given === "string" ? conf(given) : given;
    return groups && Object.keys(groups).length > 0 ? groups : null;
  };
  // `Default` is what the style Qt falls back on was once called.
  const styled = (importer) =>
    (typeof style === "function" ? style(importer) : style) ?? set(importer)?.Controls?.Style?.replace(/^Default$/, "Basic");
  // A rows module the pass writes beside a lowered file (`Main.rows.ts`) is
  // on no disk, and is lowered or not with the file that writes it: asked
  // of by its own name, a function of the file would keep it while its QML
  // is lowered, and `qmlc` would look for it on the disk.
  const writer = (file) => {
    if (!file.endsWith(".rows.ts") || existsSync(file)) return file;
    const qmlFile = `${file.slice(0, -".rows.ts".length)}.qml`;
    return existsSync(qmlFile) ? qmlFile : file;
  };
  const lowering = (file) => {
    const by = writer(file);
    return (typeof compat === "function" ? compat(by) : compat) === "lower";
  };
  const stood = (file) => (typeof standins === "function" ? standins(file) : standins) ?? [];
  const rooted = (file) => (typeof root === "function" ? root(file) : root);
  qmlc = compilerAt(qmlc);
  const looked = (file) => (typeof importPaths === "function" ? importPaths(file) : importPaths) ?? [];
  const compiled = new Map();
  // Of each compiled file, the files the schemas of its tools come from
  // (`--schemas-json`), there or not, as their canonical paths in `read`,
  // and the compile that said so in `turn`: two of one file may overlap, a
  // save's and the one it came during, and end in either order.
  const typed = new Map();
  let turns = 0;
  // Where the files `qmlc` was asked about are named from: the project's
  // root, which `given` told it, else Vite's.
  const homesOf = (given) => {
    const at = given.indexOf("--root");
    return [at >= 0 ? given[at + 1] : null, base].filter(Boolean).map((dir) => (existsSync(dir) ? realpathSync(dir) : dir));
  };
  // Says what `qmlc` warned of (`text`) as it was asked `asking` (a file's
  // compile, a lookup of its blocks) with `given`: each once, whoever else
  // was told of it, and again where nothing had it any more and something
  // has it once more. Of two askings of one thing that overlap, as `typed`'s
  // do, the later `turn` knows what the file has now.
  const heard = new Map();
  const tell = (context, asking, turn, given, text) => {
    if (heard.get(asking) > turn) return;
    heard.set(asking, turn);
    const lines = new Set(text.split("\n").filter((line) => line.startsWith(WARNING)));
    for (const [line, by] of warned) if (!lines.has(line) && by.delete(asking) && by.size === 0) warned.delete(line);
    const homes = homesOf(given);
    for (const line of lines) {
      const by = warned.get(line);
      if (by) {
        by.add(asking);
        continue;
      }
      warned.set(line, new Set([asking]));
      context.warn(homes.reduce((said, dir) => said.replaceAll(dir + sep, ""), line.slice(WARNING.length)));
    }
  };
  // Lets go of what was said as `askings` were asked: nothing asks of a file
  // that is out of the build, so no answer without the warning would come.
  // An answer still under way is of the file that went, and is not heard.
  const untell = (askings) => {
    for (const asking of askings) tell(null, asking, ++turns, [], "");
  };
  // A run of the compiler as a build runs it, to its end (`runCompiler`):
  // once in `answers` for whatever builds share them.
  const ask = (argv, options = {}) => {
    if (serving || !answers) return runCompiler(qmlc, argv, options);
    const key = JSON.stringify([qmlc, options.cwd ?? process.cwd(), argv]);
    if (!answers.has(key)) answers.set(key, runCompiler(qmlc, argv, options));
    return answers.get(key);
  };
  // A shader's `.ljsh` (`qmlc --shader`). One that does not compile is
  // built all the same, as a `.ljsh` saying why: its item's `state` is
  // `failed` with that log when the page runs, and the rest of the
  // program is not stopped from being built.
  const shaded = async (context, file) => {
    context.addWatchFile(file);
    const vertex = file.endsWith(".frag") ? `${file.slice(0, -".frag".length)}.vert` : null;
    if (vertex && existsSync(vertex)) context.addWatchFile(vertex);
    const ran = await compilerRun(qmlc, ["--shader", file], { encoding: "utf8", maxBuffer: 1 << 26 });
    if (ran.error) context.error(`could not run ${qmlc}: ${ran.error.message}`);
    if (ran.status !== 0) context.warn(ran.stderr.trim());
    return ran.stdout;
  };
  // A file's compile, as many at once as `compilerRun` runs: a page that
  // imports Ljos.Blocks has the page's compiler, which may import every
  // module, so a build with a Qt installed compiles a hundred files of Qt's
  // own QML, a second each, and one at a time that was most of a minute
  // and a half. What two builds share is the run under way, kept by its
  // promise and apart from what `ask` keeps.
  const compile = (argv, options) => {
    if (serving || !answers) return compilerRun(qmlc, argv, options);
    const key = JSON.stringify(["load", qmlc, options.cwd ?? process.cwd(), argv]);
    if (!answers.has(key)) answers.set(key, compilerRun(qmlc, argv, options));
    return answers.get(key);
  };
  // The compile of a file of Qt's own QML or of Ljós's, which every build of
  // a page asks for alike, from `compileCache` when there is one: keyed by
  // what it reads (`compileReads`: the roots it is told of and the
  // directories it is told to look in, which hold the file and its siblings
  // too, and the dumps it is told of), as they read once this build
  // started, and kept only if they read so still once it is done.
  let started = -Infinity;
  const compileOwn = async (argv, options) => {
    const reads = compileReads(argv);
    if (serving || !compileCache || !reads) return compile(argv, options);
    const cwd = options.cwd ?? process.cwd();
    const at = (path) => resolvePath(cwd, path);
    const directories = [...new Set(reads.trees.map(at))].sort();
    const files = [...new Set(reads.files.map(at))].sort();
    const read = async (since) => ({
      cwd,
      // What the compiler reads of its environment where no root is told.
      env: [process.env.QML_IMPORT_PATH ?? null, process.env.QT_INSTALL_QML ?? null],
      trees: await Promise.all(directories.map(async (directory) => [directory, await treeDigestSince(directory, since)])),
      files: await Promise.all(files.map(async (file) => [file, await fileState(file)])),
    });
    const inputs = await read(started);
    const unchanged = async () => JSON.stringify(await read(performance.now())) === JSON.stringify(inputs);
    return cachedRun(compileCache, { qmlc, argv, inputs, unchanged }, () => compile(argv, options));
  };
  // Saves of QML seen so far: a compile that a save came during gives back
  // what the file said before it, and is not kept in `compiled`.
  let saves = 0;
  let serving = false;
  // Whether a view may draw on wgpu by default, so a document that draws in
  // space asks with the renderer's address at once (`askingEarly`).
  let wgpuAtOnce = false;
  let cache = join(runtime, "node_modules/.vite/ljos-web");
  let base = process.cwd();
  // `--inspect` and the name a file's places give it, where it is inspected:
  // its path from Vite's root, unless `inspect` names it otherwise (a site
  // built from a stage names a file by its path in the bundle, not by a way
  // up out of a directory made for the build).
  const inspected = (file) => {
    const said = typeof inspect === "function" ? inspect(file) : inspect;
    if (!said) return [];
    return ["--inspect", typeof said === "string" ? said : relative(base, file).split(sep).join("/")];
  };
  // The QML files asked for by their own address in a dev server, which no
  // module imports yet, and what each theme module looks at.
  const addressed = new Set();
  // The files with a module of their own as entries (`ENTRY`).
  const entered = new Set();
  // The modules written here that an import of the page came to, and the
  // styles its Qt QML is in. A dev server is asked for any address, and the
  // names of these modules have paths in them: one no import came to is not
  // made, or it would open what Vite does not serve (Vite serves whatever
  // file a module it made imports).
  const issued = new Set();
  const issue = (id) => {
    issued.add(id);
    return id;
  };
  const carriers = new Set();
  // Of each offer (`offerOf`), the first file that makes a ShellLoader
  // with it: what the page offers is put together as that file sees it
  // (`PAGE`).
  const offering = new Map();
  const themes = new Map();
  const numbered = new Map();
  let server = null;
  // A file a theme would be read from: one that is there is a file of the
  // module, one that is not yet is only looked out for (Vite would take a
  // watched file that is not there for an import that cannot be resolved).
  const look = (context, files) => {
    for (const file of files) {
      if (existsSync(file)) context.addWatchFile(file);
      else server?.watcher.add(file);
    }
  };
  const given = (file) => (typeof args === "function" ? args(file) : args) ?? [];
  // The project an entry's theme is looked for up to: the root it is
  // compiled with, as qmlc takes it, or its own directory.
  const named = (file) => {
    const list = given(file);
    const at = list.lastIndexOf("--root");
    return rooted(file) ?? (at >= 0 ? list[at + 1] : undefined);
  };
  const projectOf = (file) => {
    const project = named(file);
    return project ? resolvePath(project) : dirname(file);
  };
  // Ljós's modules that are QML, as a page's QML may import them.
  const ljosModules = () =>
    [...new Set(OURS.flatMap((root) => (existsSync(join(root, "Ljos")) ? readdirSync(join(root, "Ljos")) : []).map((name) => `Ljos/${name}`)))]
      .filter((module) => ofLjos(module) && has(module))
      .sort();
  // Where `file`'s QML looks for a module of its project, in the order its
  // compile is told: the caller's own import paths, then the ones found for
  // the file, then the project's root.
  const rootsOf = (file, project) => {
    const said = given(file);
    const told = said.flatMap((arg, at) => (arg === "-I" || arg === "--import-path") && at + 1 < said.length ? [said[at + 1]] : []);
    return [...new Set([...told, ...looked(file)].map((directory) => resolvePath(directory))), project];
  };
  // The root of Qt's modules, or of Ljós's, that `file` is in.
  const ownRootOf = (file) => searched.find((root) => file.startsWith(root + sep));
  // What `file` is compiled with.
  const askOf = (file) => {
    const ownRoot = ownRootOf(file);
    const own = ownRoot !== undefined;
    // Where Qt's modules are is told, so that a module of the installed
    // Qt's is one `qmlc` knows to be installed.
    const project = rooted(file);
    // Qt's own QML is no project's, and takes none of its types.
    const dumps = own ? [] : dumpsOf(file);
    // The caller's `--root` names the project's, for the project's
    // files: a file of a root's own (a style's QML under `controls/`)
    // compiled with it resolves its sibling impl types from the
    // table instead of from beside it, and does not compile. Its
    // project is the root it stands under, as it compiles alone.
    const said = typeof args === "function" ? args(file) : args;
    const argsKept = [];
    for (let at = 0; at < said.length; at++) {
      if (own && said[at] === "--root") at++;
      else argsKept.push(said[at]);
    }
    const selector = called(styled(file));
    const given = [
      ...argsKept,
      ...(own ? ["--root", ownRoot] : project ? ["--root", project] : []),
      ...dumps.flatMap((dump) => ["--types", dump]),
      ...looked(file).flatMap((directory) => ["-I", directory]),
      ...stood(file).flatMap((directory) => ["--with", directory]),
      ...searched.flatMap((root) => ["--qt", root]),
      ...(selector ? ["--select", selector] : []),
      // What `import QtQuick.Controls` is, the pass is told by name: a
      // style of the program's own (a directory) it takes to be Basic.
      ...(!own && lowering(file) ? ["--compat", "lower", "--compat-report-json", ...(/^\w+$/.test(styled(writer(file)) ?? "") ? ["--style", styled(writer(file))] : [])] : []),
      ...inspected(file),
      "--schemas-json",
    ];
    return { own, dumps, given };
  };
  const liveOf = (file) => (typeof liveShell === "function" ? liveShell(file) : liveShell);
  // What the entry `file` is given as `component`, its component's name
  // where these lines are: what a dropped shell is compiled against, and
  // its theme.
  const entryLines = async (context, file, component) => {
    const lines = [];
    const refuse = (message) => context.error({ message, id: file });
    const live = liveOf(file);
    // The blocks the entry uses, as their qmldir says, and their
    // components.
    if (live) {
      // Asked with what the file is compiled with, and told which directory
      // the files are from: the one lookup says both.
      const { given } = askOf(file);
      const turn = ++turns;
      const asked = await compile(["--shell", ...given, file], { encoding: "utf8", maxBuffer: 1 << 28 });
      if (asked.error) refuse(`could not run ${qmlc}: ${asked.error.message}`);
      if (asked.status !== 0) refuse(asked.stderr.trim());
      tell(context, lookupOf(file), turn, given, asked.stderr);
      const { root: home, blocks: contracts } = JSON.parse(asked.stdout);
      const site = (typeof live === "object" && live.site) || basename(named(file) ? resolvePath(named(file)) : home);
      const blocks = contracts.map((contract, at) => `{ ...${JSON.stringify(contract)}, component: $$block${at} }`);
      contracts.forEach((contract, at) => lines.push(`import $$block${at} from ${JSON.stringify(resolvePath(home, contract.file))};`));
      lines.push(`${component}.$live = { site: ${JSON.stringify(site)}, blocks: [${blocks.join(", ")}] };`);
    }
    // An entry's theme is put on the page as it is mounted. Checked here
    // too, so a theme that is refused is told as the entry fails, where
    // whoever asked for the entry hears it.
    const themeId = themeOf(file);
    const checked = check(themeId);
    look(context, checked.watched);
    if (checked.error) refuse(checked.error);
    lines.push(`import $theme from ${JSON.stringify(themeId)};`, `${component}.$theme = $theme;`);
    return lines;
  };
  // Which offer `file`'s ShellLoaders give their parts (`PAGE`): its
  // project, and a digest of what of the page the offer is made of as the
  // file sees it, its roots and the style of Ljós's modules. The project
  // is the part before the last NUL. The roots are digested as the project
  // sees them: the same project built elsewhere has the same offers, and
  // the same chunks.
  const offerOf = (file) => {
    const project = projectOf(file);
    const roots = rootsOf(file, project).map((root) => relative(project, root).split(sep).join("/"));
    const seen = [roots, ljosModules().map((module) => virtualOf(module, file))];
    return `${project}\0${createHash("sha256").update(JSON.stringify(seen)).digest("hex").slice(0, 16)}`;
  };
  // The dumps `file` is compiled with. A stand-in's file is in its
  // project's `.ljostypes`, which `qmlc` puts beside the first dump when no
  // project is named.
  // The directory `ljos-web faces` wrote: its `ljostypes.json` tells the
  // compiler of the types, and what compiled QML imports for one is the face.
  const facesAt = faces ? resolvePath(base, faces) : null;
  const dumpsOf = (file) => {
    if (facesAt) return [join(facesAt, DUMP)];
    const listed = typeof types === "function" ? types(file) : types;
    if (listed) return [listed].flat().map((dump) => resolvePath(base, dump));
    const project = named(file);
    if (project) return dumpsUnder(resolvePath(project));
    const at = file.lastIndexOf(`${sep}${DUMPED}${sep}`);
    const dump = join(at >= 0 ? file.slice(0, at) : dirname(file), DUMP);
    return existsSync(dump) ? [dump] : [];
  };
  const themeOf = (file) => {
    const named = typeof theme === "function" ? theme(file) : theme;
    const hue = typeof seedHue === "function" ? seedHue(file) : seedHue;
    const query = new URLSearchParams();
    if (named === false || named === null) query.set("none", "");
    else if (named) query.set("file", resolvePath(base, named));
    else query.set("entry", file), query.set("project", projectOf(file));
    if (hue !== undefined) query.set("hue", String(hue));
    // By a digest: an id with the theme's path in it would be taken for
    // JSON, and one numbered in compile order names the same theme
    // differently from build to build, so no two builds' chunks match.
    // Paths are hashed from the root, so the id does not depend on where
    // the project is checked out.
    const asked = String(query);
    const stable = new URLSearchParams([...query].map(([key, value]) => [key, isAbsolute(value) ? relative(base, value) : value]));
    if (!numbered.has(asked)) numbered.set(asked, `${THEME}${createHash("sha256").update(String(stable)).digest("hex").slice(0, 16)}`);
    return numbered.get(asked);
  };
  // What `qmlc --theme` says of the theme a theme module is: its overrides
  // as JSON (`null` for none), or its mistakes, and the files that would
  // change it: the named one, or each `theme.json` the search looks at.
  const check = (id) => {
    const asked = new URLSearchParams([...numbered].find(([, named]) => named === id)?.[0] ?? "none");
    if (asked.has("none")) return { json: "null", watched: [] };
    const hue = asked.has("hue") ? ["--seed-hue", asked.get("hue")] : [];
    let argv, cwd, watched;
    if (asked.has("file")) {
      const file = asked.get("file");
      // Told as a path from the root, as it was named.
      [argv, cwd, watched] = [["--theme", relative(base, file) || file], base, [file]];
    } else {
      const entry = asked.get("entry");
      const project = asked.get("project");
      watched = [];
      for (let dir = dirname(entry); ; dir = dirname(dir)) {
        watched.push(join(dir, "theme.json"));
        if (dir === project || !dir.startsWith(project + sep) || dirname(dir) === dir) break;
      }
      [argv, cwd] = [["--theme-for", relative(project, entry), "--root", "."], project];
    }
    const ran = ask([...argv, ...hue], { cwd, encoding: "utf8" });
    if (ran.error) return { error: `could not run ${qmlc}: ${ran.error.message}`, watched };
    if (ran.status !== 0) return { error: ran.stderr.trim(), watched };
    return { json: ran.stdout.trim(), watched };
  };
  // The pictures of a module, by what its QML names them: next to the QML
  // when the installation has them there, otherwise read out of the plugin
  // when the QML names any, or what the runtime has of the module does: the
  // QML of the Imagine style asks `Imagine` where its pictures are. An `@2x`
  // one is for a screen that is not asked about yet. Its shaders likewise:
  // those are baked, and inside the plugin.
  const kept = (module, about, kind) => {
    const native = natives()[`./${module}`];
    const files = [...[...about.types.values()].map((file) => join(home(module), file)), ...(native ? [join(runtime, native)] : [])];
    const texts = files.map((file) => readFileSync(file, "utf8"));
    const stored = (owner, named) => {
      const folder = `${KEPT}/${owner}/${kind}`;
      let directory = join(home(owner) ?? "", kind);
      if (!home(owner) || !existsSync(directory)) {
        if (!named(folder)) return [];
        const { bins, version } = found();
        directory = join(cache, READ_OUT, version || "qt", owner, kind);
        const { names, failed } = readOut(join(bins || "", "qml"), owner.replaceAll("/", "."), folder, directory);
        if (failed) console.warn(`ljos-web: the ${kind} of ${owner} could not be read out of Qt: ${failed}`);
        if (names.length === 0) console.warn(`ljos-web: no ${kind} of ${owner} could be read out of Qt's ${owner.replaceAll("/", ".")}`);
        return names.map((name) => [`${folder}/${name}`, join(directory, name)]);
      }
      return readdirSync(directory)
        .filter((name) => !name.startsWith(".") && !name.includes("@"))
        .map((name) => [`${folder}/${name}`, join(directory, name)]);
    };
    // And those of another module that its QML names: what a style draws
    // with is the style's, and named by the module beside it that draws.
    const theirs = new RegExp(`${KEPT}/([\\w/]+)/${kind}/`, "g");
    const others = new Set(texts.flatMap((text) => [...text.matchAll(theirs)].map(([, owner]) => owner)));
    others.delete(module);
    return [...stored(module, (folder) => texts.some((text) => text.includes(folder))), ...[...others].sort().flatMap((owner) => stored(owner, () => true))];
  };
  // And what else its QML names that is in the plugin, a folder at a time:
  // read out of it likewise. A shader is no picture to Vite, which is asked
  // for where each file is and not for what is in it.
  const lodged = (module, about) => {
    const texts = [...about.types.values()].map((file) => readFileSync(join(home(module), file), "utf8"));
    const folders = new Set(texts.flatMap((text) => [...text.matchAll(LODGED)].map(([, folder]) => folder)));
    return [...folders].sort().flatMap((folder) => {
      // `qrc:/ljos-quick3d/shaders/…`: Ljós's own, beside the module's QML.
      if (folder.startsWith(OWN)) {
        const directory = join(home(module), folder.slice(OWN.length));
        return readdirSync(directory).map((name) => [`qrc:/${folder}/${name}`, `${join(directory, name)}?url`]);
      }
      const { bins, version } = found();
      const directory = join(cache, READ_OUT, version || "qt", module, ...folder.split("/"));
      const { names, failed } = readOut(join(bins || "", "qml"), module.replaceAll("/", "."), `qrc:/${folder}`, directory);
      if (failed) console.warn(`ljos-web: ${folder} of ${module} could not be read out of Qt: ${failed}`);
      if (names.length === 0) console.warn(`ljos-web: nothing of ${folder} could be read out of Qt's ${module.replaceAll("/", ".")}`);
      return names.map((name) => [`qrc:/${folder}/${name}`, `${join(directory, name)}?url`]);
    });
  };
  // The types Qt has of a module in C++, as the compiler's table has them:
  // what the runtime is to have of it. None for a module the table lacks.
  // Most are known before the build asks (`tablesOf`, from `buildStart`);
  // one that is not is asked for then, holding the event loop.
  // A run that failed is taken for none, for this build alone: the tables
  // outlive it, and a later build asks again.
  const unanswered = new Set();
  const listed = (kind, module) => {
    const tables = tablesOf(qmlc);
    const key = `${kind} ${module}`;
    if (!tables.has(key)) {
      const asking = `${tablesKey(qmlc)} ${key}`;
      if (unanswered.has(asking)) return null;
      const asked = ask([kind, module.replaceAll("/", ".")], { encoding: "utf8" });
      // A compiler that hung says nothing of the module: not its absence.
      if (asked.error?.code === "ETIMEDOUT") throw new Error(`could not run ${qmlc}: ${asked.error.message}`);
      if (asked.error || asked.status !== 0) {
        unanswered.add(asking);
        return null;
      }
      const names = asked.stdout.trim().split(" ").slice(1);
      tables.set(key, names.length > 0 ? names : null);
    }
    return tables.get(key);
  };
  const needed = (module) => listed("--types", module);
  // The types Qt has of it as QML files, which are of Qt's installation and
  // not of the runtime: what there is none of where Qt has no such module.
  // Ljós's own 3D has only some of them: the others are still Qt's.
  const written = (module) => (home(module) && !home(module).startsWith(QUICK3D + sep) ? null : listed("--qml-types", module));
  // What Qt's installation says of a module, when it is worth reading: one
  // with QML files or a style, or one that only brings others.
  const composed = (module, seen = []) => {
    const directory = seen.includes(module) ? null : home(module);
    const about = directory ? described(directory) : null;
    if (!about) return null;
    if (about.types.size > 0 || about.style) return about;
    return about.imports.some((uri) => has(path(uri), [...seen, module])) ? about : null;
  };
  // `QML`, which QtQml's `qmldir` imports, is no module to import: what is
  // in it the runtime has in QtQml.
  const has = (module, seen = []) =>
    ofLjos(module) || (/^Qt/.test(module) && Boolean(natives()[`./${module}`] || needed(module) || written(module) || composed(module, seen)));
  // Whether what a module of Qt's is depends on the style: it has the choice
  // of one, or its QML or what it brings comes to a module that has. Only
  // such a module is one for each style; any other is the same for all.
  const sways = new Map();
  const swayed = (module, seen = []) => {
    if (sways.has(module)) return sways.get(module);
    const about = seen.includes(module) ? null : composed(module);
    if (!about) return false;
    const named = [...about.types.values()].flatMap((file) =>
      [...readFileSync(join(home(module), file), "utf8").matchAll(/^\s*import\s+([A-Za-z][\w.]*)/gm)].map(([, uri]) => uri),
    );
    const others = [...new Set([...about.imports, ...named])].map(path);
    const sway = Boolean(about.style) || others.some((other) => other !== module && swayed(other, [...seen, module]));
    if (seen.length === 0) sways.set(module, sway);
    return sway;
  };
  // The module `ljos-web/<module>` is to `importer`: one of Qt's or Ljós's
  // QML, put together in the style the importer's program has.
  const virtualOf = (module, importer) => {
    const carry = styled(importer) ?? carried(importer);
    const chosen = composed(module)?.style;
    const query = new URLSearchParams();
    if (chosen) query.set("style", carry ?? chosen.split(".").at(-1));
    // The settings go with the controls, and with a style imported by
    // its own name: whichever a program has first tells the runtime.
    const settings = chosen || /^QtQuick\/Controls\/[A-Z]\w*$/.test(module) ? set(importer) : null;
    // In letters an address keeps as they are, whoever passes it on.
    if (settings) query.set("controls", Buffer.from(JSON.stringify(settings)).toString("base64url"));
    if (carry && swayed(module)) {
      query.set(FOR, carry);
      carriers.add(carry);
    }
    return `${VIRTUAL}${module}${query.size > 0 ? `?${query}` : ""}`;
  };
  // What a module is made of, in the order that decides whose a name is:
  // what the runtime has of it and its QML files, then what it brings, each
  // name from the first module to have it, and last what Qt has in C++ and
  // nothing here does. Where Qt has no such module here its QML files are
  // named all the same, to say so. Names and not `export *`: a name two
  // modules have is one no file can import.
  const made = (context, module, chosen, seen = []) => {
    const about = composed(module);
    const native = natives()[`./${module}`];
    const names = new Set();
    if (native) exported(context, join(runtime, native), names);
    for (const name of about?.types.keys() ?? []) names.add(name);
    const uninstalled = (written(module) ?? []).filter((name) => !names.has(name));
    for (const name of uninstalled) names.add(name);
    const styles = about?.style?.split(".");
    // The program's own style comes before the one that fills in for it.
    const fitted = styles && bespoke(chosen) ? tailored(chosen) : [];
    for (const [name] of fitted) names.add(name);
    const named = bespoke(chosen) ? FALLBACK : chosen;
    const imports = styles ? [[...styles.slice(0, -1), named ?? styles.at(-1)].join(".")] : (about?.imports ?? []);
    const brought = [];
    for (const uri of imports.map(path)) {
      if (uri === module || seen.includes(uri) || !has(uri)) continue;
      const theirs = [...made(context, uri, undefined, [...seen, module]).names].filter((name) => name !== "default" && !names.has(name));
      for (const name of theirs) names.add(name);
      if (theirs.length > 0) brought.push([uri, theirs]);
    }
    const missing = (needed(module) ?? []).filter((name) => !names.has(name));
    for (const name of missing) names.add(name);
    return { about, native, brought, missing, uninstalled, names, fitted };
  };
  return {
    name: "ljos-web",
    // Before Vite's own: a script is told from any other `.js` file by who
    // imports it, and only here is that known.
    enforce: "pre",
    configureServer(dev) {
      server = dev;
    },
    configResolved(config) {
      cache = join(config.cacheDir, "ljos-web");
      serving = config.command === "serve";
      wgpuAtOnce = serving || config.env?.VITE_LJOS_VIEW3D !== "js";
      base = config.root;
    },
    // The compiler's tables of every module there is here, asked in one run
    // that holds nothing up, before the build asks of them one by one.
    async buildStart() {
      started = performance.now();
      await prefetchTables(qmlc, [...searched, ...roots], Object.keys(natives()));
    },
    // What a build that came to its end has no module of, it does not use; a
    // dev server only knows which files are there.
    buildEnd(error) {
      if (serving || error) return;
      const kept = new Set([...this.getModuleIds()].flatMap((id) => askingsOf(id.split("?")[0])));
      const askings = new Set([...warned.values()].flatMap((by) => [...by]));
      untell([...askings].filter((asking) => !kept.has(asking)));
    },
    watchChange(id, { event }) {
      if (event === "delete") untell(askingsOf(id));
    },
    // Qt's own QML is outside the project. What the runtime itself is built
    // on that is no module (SQLite, for QtQuick.LocalStorage) is bundled
    // for the browser before a page asks for it.
    //
    // A file a program reads as data (a `JsonListModel`'s `source`) stays a
    // file of the site, however small: inlined as a `data:` address it could
    // not be fetched again, and `reload()` would read what was built. So
    // does a model (a `RuntimeLoader`'s or a `Model`'s `source`): the
    // renderer tells its format by its name, and a `.gltf` finds its
    // buffers beside its own address.
    config(config) {
      const optimizeDeps = { include: ["ljos-web > sql.js"] };
      const build =
        config.build?.assetsInlineLimit === undefined
          ? { assetsInlineLimit: (file) => (DATA.test(file) ? false : undefined) }
          : undefined;
      if (searched.length === 0) return { optimizeDeps, build };
      const allowed = config.server?.fs?.allow ? [] : [searchForWorkspaceRoot(config.root ?? process.cwd())];
      return { optimizeDeps, build, server: { fs: { allow: [...allowed, ...searched] } } };
    },
    async resolveId(source, importer, options) {
      // Asked of a dev server by its address, which Vite resolves as the
      // root's page would.
      const address = serving && (!importer || importer === join(base, "index.html"));
      if (source.startsWith(WRITTEN)) return address ? source : issue(source);
      const dumped = standIn(source, importer, base);
      if (dumped) {
        const face = facesAt && faceOf(facesAt, dumped);
        return face ?? dumped;
      }
      // An entry: the page's QML, which reads the page's theme. What the
      // modules written here import, the QML they are written for imports.
      const fromQml = importer && (importer.startsWith(WRITTEN) || isComponentFile(importer.split("?")[0]) || isScript(importer));
      if (!fromQml && !source.startsWith("\0") && isComponentFile(source.split("?")[0])) {
        const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
        if (!resolved || resolved.external || options?.scan) return resolved;
        const file = resolved.id.split("?")[0];
        // Qt's own QML, and Ljós's, is no page's.
        if (ownRootOf(file)) return resolved;
        // By its address a file is its own module.
        if (address) {
          addressed.add(file);
          return resolved;
        }
        entered.add(file);
        return issue(`${ENTRY}${resolved.id}`);
      }
      const kept = source.match(PRESENT_OF)?.[1];
      if (kept && has(kept)) {
        const id = virtualOf(kept, importer);
        return issue(`${id}${id.includes("?") ? "&" : "?"}${PRESENT}`);
      }
      const module = source.match(MODULE)?.[1];
      if (module && has(module)) {
        const id = virtualOf(module, importer);
        // A server sends each module as it is asked for: there is no first
        // load to keep it out of.
        return issue(options?.kind === "dynamic-import" && !serving ? `${WHOLE}${id}` : id);
      }
      // Vite's dependency scan reads every page before one is asked for:
      // a Qt module this machine's Qt does not have is no dependency to
      // bundle, and failing to resolve it would skip bundling them all.
      // The page that imports it is told when it does.
      // Ljós's modules of the runtime's alone (`Ljos/Ui`) are resolved as any.
      if (module && /^Qt/.test(module) && options?.scan) return { id: source, external: true };
      if (!importer || (!isComponentFile(importer.split("?")[0]) && !isScript(importer))) return null;
      // A baked shader is made here, whether or not the file is there.
      if (source.endsWith(BAKED) && /^\.\.?\//.test(source)) return join(dirname(importer.split("?")[0]), source);
      // So is the type a shader's import names, which is on no disk, and
      // the `.ljsh` that type draws. A shader given only as its `.ljsh` is
      // that file. A shader file any other QML names (an Effect's `.frag`,
      // a url) is a file as any other, which the page reads as written.
      if (/^\.\.?\//.test(source) && (SHADER_TYPE.test(source) || (SHADER.test(source) && SHADER_TYPE.test(importer.split("?")[0])))) {
        const at = join(dirname(importer.split("?")[0]), source);
        if (!SHADER.test(at)) return at;
        return `${!existsSync(at) && existsSync(`${at}.ljsh`) ? `${at}.ljsh` : at}?${DRAWN}`;
      }
      // What compiled QML imports is the runtime's to find, wherever the QML
      // is: Qt's own is in no project.
      if (/^[\w@]/.test(source)) {
        const found = await this.resolve(source, importer, { ...options, skipSelf: true }).catch(() => null);
        if (found) return found;
        const own = natives()[source.replace(/^ljos-web(?=\/)/, ".")];
        if (own) return join(runtime, own);
        // Asked again from the runtime, which says what it lacks: the
        // file that asked is named with it, as with any import it has.
        // An unresolved answer is `null` rather than a refusal, and as
        // much the runtime's lack.
        const lacked = (why) => {
          if (!lacking) this.error({ message: `${source} is not in ljos-web: ${why}`, id: importer.split("?")[0] });
          lacking({ source, importer: importer.split("?")[0], why });
          return { id: source, external: true };
        };
        const fallback = await this.resolve(source, join(runtime, "index.js"), { ...options, skipSelf: true }).catch((error) =>
          lacked(String(error?.message ?? error).split("\n")[0]),
        );
        return fallback ?? lacked("nothing resolves it");
      }
      // What Qt's own QML has next to it is of the same program.
      if (isComponentFile(source) && /^\.\.?\//.test(source) && carried(importer)) {
        const next = await this.resolve(source, importer, { ...options, skipSelf: true });
        return !next || next.id.includes("?") ? next : { ...next, id: `${next.id}?${FOR}=${carried(importer)}` };
      }
      // The rows module the pass writes beside a lowered file
      // (`Main.rows.ts`) is on no disk: `qmlc` compiles the one that
      // lowering its file writes.
      if (source.endsWith(".rows.ts") && /^\.\.?\//.test(source) && lowering(importer.split("?")[0])) {
        const at = join(dirname(importer.split("?")[0]), source);
        if (!existsSync(at)) return `${at}?${SCRIPT}`;
      }
      if (!SCRIPTED.test(source) || !/^\.\.?\//.test(source)) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (!resolved || resolved.external || resolved.id.includes("?")) return resolved;
      return { ...resolved, id: `${resolved.id}?${SCRIPT}` };
    },
    async load(id) {
      const style = bespoke(carried(id));
      if (serving && (id.startsWith(WRITTEN) ? !issued.has(id) : style && !carriers.has(style))) {
        this.error(`${id.replaceAll("\0", " ").trim()} is not served: no import of the page came to it`);
      }
      if (id.startsWith(THEME)) {
        const { json, error, watched } = check(id);
        themes.set(id, watched);
        look(this, watched);
        if (error) this.error(error);
        const key = JSON.stringify(id);
        // By its path, as the kernel is: a bare "ljos-web/theme" from a
        // \0 module resolves from the build's working directory, which
        // need not hold ljos-web.
        const theme = JSON.stringify(join(runtime, "theme.js"));
        // Taken again when the file changes, while the page keeps all it has.
        return {
          code: [
            `import { themed as $themed, rethemed as $rethemed } from ${theme};`,
            `const checked = ${json};`,
            `export default $themed(${key}, checked);`,
            `if (import.meta.hot) {`,
            `  import.meta.hot.accept();`,
            `  $rethemed(${key}, checked);`,
            `}`,
          ].join("\n") + "\n",
          map: null,
        };
      }
      if (id.startsWith(ENTRY)) {
        const of = id.slice(ENTRY.length);
        const [file] = of.split("?");
        // Which blocks it uses changes with what it says.
        if (!serving && liveOf(file)) this.addWatchFile(file);
        const from = JSON.stringify(of);
        const lines = [`import $$entry from ${from};`, ...(await entryLines(this, file, "$$entry")), `export * from ${from};`, "export default $$entry;"];
        return { code: lines.join("\n") + "\n", map: null };
      }
      if (id.startsWith(WHOLE)) return { code: `export * from ${JSON.stringify(id.slice(WHOLE.length))};\n`, map: null };
      if (id.startsWith(OFFER)) return { code: `export const offer = () => import(${JSON.stringify(`${PAGE}${id.slice(OFFER.length)}`)});\n`, map: null };
      if (id.startsWith(PAGE)) {
        const key = id.slice(PAGE.length);
        const project = key.slice(0, key.lastIndexOf("\0"));
        const importer = offering.get(key) ?? join(project, "Main.qml");
        // Ljós's modules that are QML, as the page's QML imports them: in its
        // style, and each a module of its own in a build, so the page fetches
        // only the one a part imports.
        const modules = ljosModules().map((module) => {
          const virtual = virtualOf(module, importer);
          return `${JSON.stringify(`ljos-web/${module}`)}: () => import(${JSON.stringify(serving ? virtual : `${WHOLE}${virtual}`)})`;
        });
        // The project's modules: their texts, which the part is compiled
        // with, and the types their qmldir names, as the page runs them.
        // DECISION: a module is its own directory's files, as its qmldir
        // sees them; a type dump of the project's is not offered.
        // DECISION: the types come in at once with this module, imported as
        // the page imports them, not each by an import() of its own: a file
        // the page's first load has and something imports dynamically is
        // split out into a chunk of its own, which made ljos.dev's / ~20 kB
        // bigger, not ~5.
        // DECISION: a module is its directory's code files and those under
        // it, at the paths they have there (a script a type imports from
        // `js/`, a type its qmldir names in `impl/`); a file a module
        // imports from outside its own directory is not offered, nor one a
        // link names outside it. A directory that is a module of its own
        // (whichever root has it) is that module's, not its parent's: each
        // path offered is one file, its text and its built module both.
        // Where the page's QML looks, in the order its compile is told:
        // the caller's own import paths, then the ones found for the file,
        // then the project's root. Of a module two roots have, the first's.
        const found = new Map();
        for (const top of rootsOf(importer, project)) {
          for (const [uri, directory] of projectModules(top)) if (!found.has(uri)) found.set(uri, directory);
        }
        const owned = new Set([...found.keys()].map((uri) => uri.replaceAll(".", "/")));
        const files = {};
        const built = [];
        const lines = [];
        for (const [uri, directory] of found) {
          const at = `${OFFERED}/${uri.replaceAll(".", "/")}`;
          const real = realpathSync(directory);
          // The files its qmldir names, as the walk below names them: no
          // leading `./`, and the `.ljos` file of a name that has both, as
          // the compiler reads it (ljos-ui docs/DIALECT.md §4.23).
          const types = new Set(
            [...(described(directory)?.types.values() ?? [])].map((named) => {
              const name = named.replace(/^(?:\.\/)+/, "");
              const ljos = name.replace(/\.qml$/, ".ljos");
              return ljos !== name && existsSync(join(directory, ljos)) ? ljos : name;
            }),
          );
          const offer = (folder, under) => {
            for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
              const file = join(folder, entry.name);
              const name = under ? `${under}/${entry.name}` : entry.name;
              if (entry.isSymbolicLink()) {
                let target;
                try {
                  target = realpathSync(file);
                } catch {
                  continue;
                }
                if (!target.startsWith(real + sep) || !statSync(target).isFile()) continue;
              } else if (entry.isDirectory()) {
                if (!/^[.+]/.test(entry.name) && entry.name !== "node_modules" && !owned.has(`${uri.replaceAll(".", "/")}/${name}`)) offer(file, name);
                continue;
              } else if (!entry.isFile()) continue;
              if (entry.name !== "qmldir" && !isComponentFile(entry.name) && !/\.(?:m?js|ts|lts)$/.test(entry.name)) continue;
              const key = `${at}/${name}`;
              this.addWatchFile(file);
              files[key] = readFileSync(file, "utf8");
              if (!types.has(name)) continue;
              lines.push(`import * as $built${built.length} from ${JSON.stringify(file)};`);
              built.push(`${JSON.stringify(key)}: () => $built${built.length}`);
            }
          };
          offer(directory, "");
        }
        return {
          code: [
            ...lines,
            `export const modules = { ${modules.join(", ")} };`,
            `export const files = ${JSON.stringify(files)};`,
            `export const built = { ${built.join(", ")} };`,
            `export const imports = [${JSON.stringify(OFFERED)}];`,
          ].join("\n") + "\n",
          map: null,
        };
      }
      if (id.startsWith(VIRTUAL)) {
        const [module, query] = id.slice(VIRTUAL.length).split("?");
        const asked = new URLSearchParams(query);
        const { about, native, brought, missing, uninstalled, fitted } = made(this, module, asked.get("style") ?? undefined);
        const kernel = JSON.stringify(join(runtime, natives()["./object"]));
        const lines = [];
        // What Qt has of it and the runtime does not, yet, and what Qt would
        // have of it as QML were that module of Qt's installed.
        if (asked.has(ABSENT)) {
          const uri = JSON.stringify(module.replaceAll("/", "."));
          lines.push(`import { absent as $absent } from ${kernel};`);
          for (const name of missing) lines.push(`export const ${name} = /* @__PURE__ */ $absent(${uri}, ${JSON.stringify(name)});`);
          for (const name of uninstalled) lines.push(`export const ${name} = /* @__PURE__ */ $absent(${uri}, ${JSON.stringify(name)}, false);`);
          return { code: lines.join("\n") + "\n", map: null };
        }
        const carry = asked.has(FOR) ? `?${FOR}=${asked.get(FOR)}` : "";
        // What the runtime has of the module: the types Qt has in C++.
        if (native) lines.push(`export * from ${JSON.stringify(join(runtime, native))};`);
        // Those come before the QML, which is in the module it imports.
        const stubbed = [...missing, ...uninstalled];
        if (stubbed.length > 0 && !asked.has(PRESENT)) lines.push(`export { ${stubbed.join(", ")} } from ${JSON.stringify(`${id}${query ? "&" : "?"}${ABSENT}`)};`);
        if (about) {
          this.addWatchFile(about.file);
          // Its QML files, which come before a type of the same name the
          // runtime has: a named export hides one that `export *` brings.
          // Not so in Ljós's controls, whose QML stands in for what Qt has
          // in C++ where Ljós's native engine has none of it
          // (`BusyIndicatorImpl`): what the runtime has of that is it.
          const ours = OURS.some((root) => home(module).startsWith(root + sep));
          const own = ours && native ? exported(this, join(runtime, native)) : new Set();
          const shared = [...about.types.keys()].filter((name) => about.singletons.has(name) && !own.has(name));
          if (shared.length > 0) lines.push(`import { $shared } from ${kernel};`);
          for (const [name, file] of about.types) {
            if (own.has(name)) continue;
            const at = JSON.stringify(join(home(module), file) + carry);
            // A singleton is its one object, as compiled QML reads it.
            if (shared.includes(name)) lines.push(`import ${name}$getter from ${at};`, `export const ${name} = /* @__PURE__ */ $shared(${name}$getter);`);
            else lines.push(`export { default as ${name} } from ${at};`);
          }
          const pictures = [...kept(module, about, "images"), ...kept(module, about, "shaders").filter(([, file]) => file.endsWith(BAKED)), ...lodged(module, about)];
          if (pictures.length > 0) {
            lines.push(`import { resources as $resources } from ${kernel};`);
            pictures.forEach(([url, file], index) => {
              lines.push(`import $${index} from ${JSON.stringify(file)};`, `$resources.set(${JSON.stringify(url)}, $${index});`);
            });
          }
        }
        for (const [name, file] of fitted) lines.push(`export { default as ${name} } from ${JSON.stringify(file)};`);
        for (const [uri, names] of brought) lines.push(`export { ${names.join(", ")} } from "ljos-web/${uri}";`);
        // A style is told to what it is the style of: what is not QML in it
        // (the colours and fonts of a control) goes by which was chosen.
        if (asked.has("style") && brought.length > 0) {
          const uri = (module) => JSON.stringify(module.replaceAll("/", "."));
          lines.push(`import { chosen as $chosen } from ${kernel};`, `$chosen.set(${uri(module)}, ${uri(brought[0][0])});`);
        }
        // And what the application's settings say of the styles: a style
        // takes its own group of them.
        if (asked.has("controls")) {
          const settings = JSON.stringify(join(runtime, "QtQuick/Controls/settings.js"));
          lines.push(`import { configure as $configure } from ${settings};`, `$configure(${Buffer.from(asked.get("controls"), "base64url")});`);
        }
        return { code: lines.join("\n") + "\n", map: null };
      }
      const [file] = id.split("?");
      if (file.endsWith(BAKED)) {
        const text = baked(this, file);
        return { code: `export default ${JSON.stringify(text)};\n`, map: null };
      }
      if (SHADER.test(file) && new URLSearchParams(id.slice(file.length + 1)).has(DRAWN)) {
        const text = await shaded(this, file);
        // A file of the site beside the module that draws it, which only a
        // page that draws it fetches; a dev server has no files to emit.
        if (serving) return { code: `export default ${JSON.stringify(`data:application/json,${encodeURIComponent(text)}`)};\n`, map: null };
        const name = basename(file.endsWith(".ljsh") ? file : `${file}.ljsh`);
        const ref = this.emitFile({ type: "asset", name, source: text });
        return { code: `export default import.meta.ROLLUP_FILE_URL_${ref};\n`, map: null };
      }
      // The type a shader is depends on its uniforms.
      if (SHADER_TYPE.test(file)) {
        const shader = dirname(file);
        for (const made of [shader, `${shader}.ljsh`]) if (existsSync(made)) this.addWatchFile(made);
      }
      if (!isComponentFile(file) && !isScript(id)) return null;
      // A component is compiled with the files next to it: what they set on
      // its instances decides what it takes. A build that watches rebuilds
      // it when any of them changes.
      const directory = dirname(file);
      // A stand-in a dump makes has no directory on the disk.
      for (const sibling of isDirectory(directory) ? readdirSync(directory) : []) {
        if (isComponentFile(sibling)) this.addWatchFile(join(directory, sibling));
      }
      // The style of the controls is a file selector, as it is in Qt: a
      // file with one of the same name in `+Material` is that one there.
      const selector = called(styled(file));
      const selected = selector ? join(directory, `+${selector}`) : null;
      if (selected && existsSync(selected)) {
        for (const variant of readdirSync(selected)) {
          if (isComponentFile(variant)) this.addWatchFile(join(selected, variant));
        }
      }
      // What stands in for a type decides what it takes likewise.
      const more = stood(file);
      for (const directory of more) {
        if (!existsSync(directory)) continue;
        for (const name of readdirSync(directory, { recursive: true })) {
          if (isComponentFile(name) || name.endsWith("qmldir")) this.addWatchFile(join(directory, name));
        }
      }
      // Qt's own is compiled once, whichever programs come to it.
      const { own, dumps, given } = askOf(file);
      if (own && compiled.has(file)) return { code: compiled.get(file), map: null };
      for (const dump of dumps) if (existsSync(dump)) this.addWatchFile(dump);
      // A compiled file can be larger than a pipe's default room (a
      // page that carries its words as data is megabytes of it).
      // Neither a build nor a dev server holds the event loop while it
      // compiles: a dev server goes on answering, and a build's other files
      // compile beside it.
      const options = { encoding: "utf8", maxBuffer: 1 << 28 };
      const savesBefore = saves;
      const turn = ++turns;
      const result = own ? await compileOwn([...given, file], options) : await compile([...given, file], options);
      if (result.error) this.error(`could not run ${qmlc}: ${result.error.message}`);
      // What the pass kept, as `qmlc --compat-report-json` says it: each
      // file of the project, whichever of its files was compiled, so once a
      // file. A record, not a line to split: a path may have `: ` in it.
      const { records, schemas, rest } = saidRecords(result.stderr);
      if (result.status !== 0) this.error(rest.trim());
      // The runtime's own files are not the project's to change.
      if (!own) tell(this, file, turn, given, rest);
      // What the schemas of its tools come from: the compiled module may
      // import none of it (an `import type` leaves nothing). A dev server
      // only watches it, as Vite takes a file added to a module for an
      // import of it, and runs the module again at each save of it.
      const read = new Set(schemas.flatMap(({ read }) => read));
      if (!(typed.get(file)?.turn > turn)) typed.set(file, { turn, read });
      for (const script of read) {
        if (server) server.watcher.add(firstMissing(script));
        else this.addWatchFile(script);
      }
      for (const { failed } of schemas) {
        if (failed !== undefined) this.warn(`${relative(base, file)}: its tools have no schemas from their types, only those written by hand: ${failed}`);
      }
      for (const { kept: path, cause } of records) {
        if (passKept.get(path) === cause) continue;
        passKept.set(path, cause);
        const home = homesOf(given).find((dir) => path.startsWith(dir + sep)) ?? base;
        this.warn(`compat lower kept ${relative(home, path).split(sep).join("/")} as written: ${cause}`);
      }
      // Kept with its ask, so what is kept of Qt's own QML asks too.
      let code = askingEarly(heldFor(movedFor(startedFor(result.stdout))), wgpuAtOnce, (message) => this.warn(`${relative(base, file)}: ${message}`));
      if (own && saves === savesBefore) compiled.set(file, code);
      const component = !own && /^export default (?:function\s+|class\s+)?([A-Za-z_$][\w$]*)/m.exec(code)?.[1];
      if (!component) return { code, map: null };
      const block = liveOf(file) && blockOf(file);
      if (block) code = held(code, component, block);
      // A page whose QML makes a ShellLoader says where what it offers a
      // part is, and no more until a part is compiled (`PAGE`).
      // One offer to each set of files alike in what they look in and the
      // style they have (`offerOf`): each registers the one function its
      // `OFFER` module has, which a Set keeps once, and gives it to each
      // ShellLoader it makes (`$offer`), as two files of a project may look
      // for one module in roots of their own (#454). Not a key of the
      // project's path: a build's output does not say where it was built.
      if (offerModules && makesShellLoader(code)) {
        const key = offerOf(file);
        if (!offering.has(key)) offering.set(key, file);
        code = givesOffer(code, "$ljosOffer");
        code += `\nimport { offer as $ljosOffer } from ${JSON.stringify(`${OFFER}${key}`)};\n(globalThis[${OFFERS}] ??= new Set()).add($ljosOffer);\n`;
      }
      // An entry saved is given what an entry is here as well: what is
      // mounted from it takes this module's component, not its entry's, and
      // is not to take one whose theme or blocks are refused.
      const saved = serving && entered.has(file) && this.environment.moduleGraph.getModuleById(id)?.lastHMRTimestamp > 0;
      if (addressed.has(file) || saved) code += `\n${(await entryLines(this, file, component)).join("\n")}\n`;
      // A dev server keeps a page's state on a save: what is mounted from
      // the file takes the new component (`reload.js`). With nothing mounted
      // from it, what imported it runs again. A file that does not compile
      // comes as no module: what is mounted stays, beside Vite's error.
      if (serving) {
        const reloading = JSON.stringify(join(runtime, "reload.js"));
        const accept = [
          `import { $hot as $$hot, $reloaded as $$reloaded } from ${reloading};`,
          "if (import.meta.hot) {",
          "  $$hot();",
          `  import.meta.hot.accept((next) => { if (next && !$$reloaded(${component}, next.default)) import.meta.hot.invalidate(); });`,
          "}",
        ];
        code += `\n${accept.join("\n")}\n`;
      }
      return { code, map: null };
    },
    // The same for the dev server: a changed file takes the compiled output
    // of its whole directory with it, and of every QML file that imports
    // one of those, as each is compiled against the types of the others.
    // Only the files something else than QML imports are reloaded: the new
    // one imports the others anew, so a root mounted from it is made again
    // with all of them, once.
    async hotUpdate({ file, modules, timestamp }) {
      // A theme file: its theme module is taken again, and nothing else.
      const reading = [...themes].filter(([, watched]) => watched.includes(file)).map(([id]) => this.environment.moduleGraph.getModuleById(id));
      if (reading.length > 0) return reading.filter(Boolean);
      // A script the schemas of a component's tools may be written from,
      // saved, made or removed: the component is compiled again, though its
      // module may not import it.
      // The page is told of one that came out another only: every script of
      // the project is read for the types, and the tools of an application
      // are often its root's, whose state a save of any script would take.
      const telling = [...typed].filter(([, { read }]) => read.has(file)).map(([component]) => component);
      if (telling.length > 0) {
        const graph = this.environment.moduleGraph;
        const again = telling.flatMap((component) => [...(graph.getModulesByFile(component) ?? [])]);
        const before = again.map((module) => module.transformResult?.code);
        const seen = new Set();
        saves++;
        for (const component of telling) compiled.delete(component);
        for (const module of again) graph.invalidateModule(module, seen, timestamp);
        // One that does not compile now is told of, and Vite says why.
        const after = await Promise.all(
          again.map((module, at) => before[at] !== undefined && this.environment.transformRequest(module.url).then((made) => made?.code, () => undefined)),
        );
        const changed = again.filter((_, at) => after[at] === undefined || after[at] === false || after[at] !== before[at]);
        if (modules.length > 0 || changed.length > 0) return [...new Set([...modules, ...changed])];
      }
      // A file no module imports, saved, made or removed: what the page reads
      // of it at run time (a JsonListModel's `source`) is read again
      // (`ljos-web/files`), where it is served from, in the names' own
      // letters: an address may escape them in more ways than one. Nothing
      // is reloaded.
      if (modules.length === 0 && !/\.(qml|ljos|html)$/.test(file) && this.environment.name === "client") {
        const served = decodeURIComponent(server.config.base);
        const paths = [`${served}@fs${file.startsWith("/") ? "" : "/"}${file.split(sep).join("/")}`];
        for (const root of [base, server.config.publicDir].filter(Boolean)) {
          const inside = relative(root, file);
          if (!inside.startsWith("..") && !isAbsolute(inside)) paths.unshift(`${served}${inside.split(sep).join("/")}`);
        }
        const hot = this.environment.hot;
        told(file, () => hot.send({ type: "custom", event: "ljos-web:file", data: { paths } }));
        return;
      }
      if (!isComponentFile(file)) return;
      const graph = this.environment.moduleGraph;
      const directory = dirname(file);
      const isQml = (module) => module.file && !module.id?.startsWith(ENTRY) && isComponentFile(module.file);
      const affected = new Set(modules);
      for (const module of graph.idToModuleMap.values()) {
        if (isQml(module) && dirname(module.file) === directory) affected.add(module);
      }
      const around = [...affected];
      while (around.length > 0) {
        for (const importer of around.pop().importers) {
          if (isQml(importer) && !affected.has(importer)) around.push(affected.add(importer) && importer);
        }
      }
      // What is kept of Qt's own QML (`compiled`) is kept across modules and
      // environments, so it is let go of here too, or the next transform
      // gives back what the file said before. A file beside the saved one
      // that this environment never loaded is let go of as well: another
      // may have compiled it, and it is compiled against the saved one.
      saves++;
      compiled.delete(file);
      for (const kept of compiled.keys()) if (dirname(kept) === directory) compiled.delete(kept);
      for (const module of affected) compiled.delete(module.file);
      const seen = new Set();
      for (const module of affected) {
        graph.invalidateModule(module, seen, timestamp, true);
        // Which blocks an entry uses is asked of again as well. Vite keeps
        // what an importer said, but for the address of what it imports.
        for (const importer of module.importers) if (importer.id?.startsWith(ENTRY)) graph.invalidateModule(importer, seen, timestamp, true);
      }
      return [...affected].filter((module) => [...module.importers].some((importer) => !isQml(importer)));
    },
  };
}
