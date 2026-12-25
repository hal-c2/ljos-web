// What the site contract rules out, each refused before anything is
// compiled or written.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import { expect, test } from "@playwright/test";
import { build as viteBuild } from "vite";
import { buildSite, importsOf, readsImports, stylesheetTargets } from "../site.js";
import { bundle, design, qmlc } from "./bundle.js";

const file = (manifest, path) => manifest.files.find((entry) => entry.path === path);
const add = (dir, manifest, path, text) => {
  mkdirSync(join(dir, path, ".."), { recursive: true });
  writeFileSync(join(dir, path), text);
  manifest.files.push({ path, bytes: Buffer.byteLength(text) });
  manifest.files.sort((a, b) => (a.path < b.path ? -1 : 1));
};

// A line put at the top of a listed file, the manifest kept true of it.
const edit = (dir, manifest, path, line) => {
  const text = `${line}${readFileSync(join(dir, path), "utf8")}`;
  writeFileSync(join(dir, path), text);
  file(manifest, path).bytes = Buffer.byteLength(text);
};

// A listed file's `what` changed to `to`, the manifest kept true of it.
const use = (dir, manifest, path, what, to) => {
  const text = readFileSync(join(dir, path), "utf8").replace(what, to);
  writeFileSync(join(dir, path), text);
  file(manifest, path).bytes = Buffer.byteLength(text);
};

// Stylesheets, at `parts/look.css`, that Vite reads `../../secret.css` or
// `../../secret.png` for, out of the bundle, where CSS's reading and Vite's
// differ, each with the target the refusal names: a skip Vite makes only
// for `url()` (a function call) or only in lower case (`https://`) or tests
// before it unescapes, and a `?` or `#` Vite reads after the path has
// climbed out. "each stylesheet that reads out of the bundle is one Vite
// reads" builds each with Vite itself.
const ESCAPES = [
  ['@import "x(/../../../secret.css";\n', "x(/../../../secret.css"],
  ['@import "x:/../../../secret.css";\n', "x:/../../../secret.css"],
  ['@import "HTTPS:/../../../secret.css";\n', "HTTPS:/../../../secret.css"],
  ["@import url(x:/../../../secret.css);\n", "x:/../../../secret.css"],
  ['@import "base.css#/../../../secret.css";\n', "base.css#/../../../secret.css"],
  ['@import "absent.css#/../../../secret.css";\n', "absent.css#/../../../secret.css"],
  [".a { background: url(HTTPS://../../../secret.png); }\n", "HTTPS://../../../secret.png"],
  [".a { background: url(HTTPS:/../../../secret.png); }\n", "HTTPS:/../../../secret.png"],
  [".a { background: url(x:/../../../secret.png); }\n", "x:/../../../secret.png"],
  [".a { background: url(x\\(/../../../secret.png); }\n", "x(/../../../secret.png"],
  [".a { background: url(mark.svg?/../../../secret.png); }\n", "mark.svg?/../../../secret.png"],
  ['.a { background: image-set("x:/../../../secret.png" 1x); }\n', "x:/../../../secret.png"],
  ['.a { background: image-set(url("x:/../../../secret.png") 1x); }\n', "x:/../../../secret.png"],
];
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

const REFUSED = [
  ["a bundle of another format is refused", (_, m) => (m.format = "ljos-bundle"), /a ljos-bundle 1 for web is not a site bundle this builds/],
  ["a bundle of another version is refused", (_, m) => (m.version = 2), /a ljos-site 2 for web is not a site bundle this builds/],
  ["a bundle for another target is refused", (_, m) => (m.target = "native"), /a ljos-site 1 for native is not a site bundle this builds/],
  ["a manifest with a field the contract does not have is refused", (_, m) => (m.run = ["ljos", "run"]), /ljos-site.json has a field the contract does not: run/],
  ["a file entry with a field the contract does not have is refused", (_, m) => (file(m, "Shell.qml").hash = "x"), /ljos-site.json.files\[\d+\] has a field the contract does not: hash/],
  ["a manifest without a field the contract requires is refused", (_, m) => delete m.left_out, /ljos-site.json has no left_out/],
  ["a commit that is not one is refused", (_, m) => (m.ljos_web = "main"), /main is not an ljos-web commit/],
  ["a file in the bundle the manifest does not list is refused", (dir) => writeFileSync(join(dir, "stray.txt"), "?\n"), /stray.txt is in the bundle but not in its manifest/],
  ["a listed file that is not there is refused", (dir) => rmSync(join(dir, "images/logo.svg")), /images\/logo.svg is listed but is not there/],
  ["a listed file of another size is refused", (dir) => writeFileSync(join(dir, "theme.json"), "{}\n"), /theme.json is 3 bytes; the manifest says 15/],
  ["a file listed twice is refused", (_, m) => m.files.push({ ...file(m, "Shell.qml") }), /Shell.qml is listed twice/],
  ["a path out of the bundle is refused", (_, m) => m.files.push({ path: "../outside.qml", bytes: 1 }), /\.\.\/outside.qml is not a plain path below the bundle/],
  ["an absolute path is refused", (_, m) => m.files.push({ path: "/etc/hostname", bytes: 1 }), /\/etc\/hostname is not a plain path below the bundle/],
  ["a manifest's block whose file is not listed is refused", (_, m) => m.blocks.push({ block: "Shop.Gone", file: "Gone.qml" }), /the block Shop.Gone's file Gone.qml is not a listed file/],
  ["a file said to be left out that is in the bundle is refused", (_, m) => m.left_out.push({ path: "Shell.qml", why: "too big" }), /Shell.qml is said to be left out but is in the bundle/],
  ["a designer's mock module is refused", (dir, m) => add(dir, m, "mocks/App/Media/Player.qml", "import QtQuick\nItem {}\n"), /mocks\/App\/Media\/Player.qml is a designer's, not the site's/],
  ["types written in Rust are refused", (dir, m) => add(dir, m, "ljostypes.json", "{}\n"), /ljostypes.json declares types written in Rust/],
  ["a link in the bundle is refused", (dir) => symlinkSync("images", join(dir, "pictures")), /pictures is a link/],
  ["an entry that is not a listed document is refused", (_, m) => (m.entry = "Main.qml"), /the entry Main.qml is not a listed document/],
  ["a theme that is not a listed file is refused", (_, m) => (m.theme = "dark.json"), /the theme dark.json is not a listed file/],
  ["a module whose qmldir is not listed is refused", (_, m) => (m.modules[0].qmldir = "App/Player/qmldir"), /App.Media's qmldir App\/Player\/qmldir is not a listed qmldir/],
  ["a module its qmldir does not declare is refused", (_, m) => (m.modules[0].module = "App.Music"), /App\/Media\/qmldir declares App.Media; the manifest says App.Music/],
  ["a module named twice is refused", (_, m) => m.modules.push({ ...m.modules[0] }), /App.Media is in modules twice/],
  // `ljos-web/QtQuick/Shapes` is the runtime's module whatever the bundle
  // holds: a project module of a name ljos-web provides would be two
  // modules behind one name, and the manifest could leave the runtime's out.
  ["a project module of a name ljos-web provides is refused", (dir, m) => {
    add(dir, m, "QtQuick/Shapes/qmldir", "module QtQuick.Shapes\n");
    m.modules.push({ module: "QtQuick.Shapes", qmldir: "QtQuick/Shapes/qmldir" });
    add(dir, m, "parts/shape.ts", 'import * as Shapes from "ljos-web/QtQuick/Shapes";\nexport const path = Shapes.ShapePath;\n');
  }, /QtQuick.Shapes is the project's own and a module ljos-web provides: one name would be two modules/],
  ["a qmldir that declares a module the manifest does not name is refused", (_, m) => (m.modules = []) && (m.imports = [...m.imports, "App.Media"].sort()), /App\/Media\/qmldir declares module App.Media, which modules does not name/],
  ["a type a qmldir names that is not listed is refused", (dir, m) => {
    rmSync(join(dir, "App/Media/Player.qml"));
    m.files = m.files.filter((entry) => entry.path !== "App/Media/Player.qml");
  }, /App\/Media\/qmldir names App\/Media\/Player.qml, which is not listed/],
  ["an import ljos-web does not provide is refused", (_, m) => (m.imports = [...m.imports, "QtWebEngine"].sort()), /it imports QtWebEngine, which ljos-web does not provide/],
  ["imports out of order are refused", (_, m) => m.imports.reverse(), /imports is not sorted, each once/],
  ["a document's import the manifest does not say is refused", (_, m) => (m.imports = m.imports.filter((module) => module !== "Ljos.Design")), /Shell.qml imports Ljos.Design, which the manifest neither lists as a module nor imports/],
  ["a path import out of the bundle is refused", (dir, m) => edit(dir, m, "Shell.qml", 'import "../outside"\n'), /Shell.qml imports \.\.\/outside, which is outside the bundle/],
  ["a script import out of the bundle is refused", (dir, m) => edit(dir, m, "Shell.qml", 'import "../secret.js" as S\n'), /Shell.qml imports \.\.\/secret.js, which is outside the bundle/],
  ["a path import that climbs out from below is refused", (dir, m) => edit(dir, m, "App/Media/Player.qml", 'import "../../../outside"\n'), /App\/Media\/Player.qml imports \.\.\/\.\.\/\.\.\/outside, which is outside the bundle/],
  ["an absolute path import is refused", (dir, m) => edit(dir, m, "Shell.qml", 'import "/etc/qml"\n'), /Shell.qml imports \/etc\/qml, which is outside the bundle/],
  ["a URL import is refused", (dir, m) => edit(dir, m, "Shell.qml", 'import "https://example.com/Module"\n'), /Shell.qml imports https:\/\/example.com\/Module, which is outside the bundle/],
  ["a .js module's import of a package is refused", (dir, m) => add(dir, m, "parts/own.js", 'import pad from "some-package";\nexport function one() { return pad(1) }\n'), /parts\/own.js imports the package some-package; a site imports only its own files and the modules ljos-web provides/],
  ["a .js module's bare import is a package's though a listed directory has its name", (dir, m) => {
    add(dir, m, "parts/solid-js/marker.txt", "x\n");
    add(dir, m, "parts/own.js", 'import "solid-js";\nexport const one = 1;\n');
  }, /parts\/own.js imports the package solid-js/],
  ["a TypeScript module's bare import is a package's though a listed file has its name", (dir, m) => {
    add(dir, m, "parts/solid-js", "x\n");
    add(dir, m, "parts/own.ts", 'import "solid-js";\nexport const one = 1;\n');
  }, /parts\/own.ts imports the package solid-js/],
  ["a .js module's export from a URL is refused", (dir, m) => add(dir, m, "parts/own.js", 'export * from "https://example.com/more.js";\n'), /parts\/own.js imports https:\/\/example.com\/more.js, which is outside the bundle/],
  ["a .js module's import of a QML module the manifest does not say is refused", (dir, m) => add(dir, m, "parts/own.js", 'import * as Media from "ljos-web/QtMultimedia";\nexport const player = Media.MediaPlayer;\n'), /parts\/own.js imports QtMultimedia, which the manifest neither lists as a module nor imports/],
  ["a .js module's import out of the bundle is refused", (dir, m) => add(dir, m, "parts/own.js", 'export { secret } from "../../secret.js";\n'), /parts\/own.js imports \.\.\/\.\.\/secret.js, which is outside the bundle/],
  ["a path import of a file not listed is refused", (dir, m) => edit(dir, m, "Shell.qml", 'import "absent.js" as A\n'), /Shell.qml imports absent.js, which is not listed/],
  ["a path import of a directory with nothing listed is refused", (dir, m) => edit(dir, m, "Shell.qml", 'import "absent"\n'), /Shell.qml imports absent, which is not listed/],
  ["a path import in single quotes is seen", (dir, m) => edit(dir, m, "Shell.qml", "import '../outside'\n"), /Shell.qml imports \.\.\/outside, which is outside the bundle/],
  ["a path import after a comment is seen", (dir, m) => edit(dir, m, "Shell.qml", '/* c */ import "../outside"\n'), /Shell.qml imports \.\.\/outside, which is outside the bundle/],
  ["a path import after another with no semicolon is refused as the parser reads it", (dir, m) => edit(dir, m, "Shell.qml", 'import QtQuick import "../outside"\n'), /Shell\.qml:1:16: Expected `;` or a new line after the import/],
  ["a document the parser cannot read is refused where it is wrong", (dir, m) => edit(dir, m, "Shell.qml", "import\n"), /Shell\.qml:\d+:\d+: /],
  ["a path import after another on its line is seen", (dir, m) => edit(dir, m, "Shell.qml", 'import QtQuick; import "../outside"\n'), /Shell.qml imports \.\.\/outside, which is outside the bundle/],
  // What a script imports once its program gets there is read when the
  // site is built, as what it imports at once is: each kind of file that
  // holds a script, and each kind of specifier.
  ["a document's dynamic import out of the bundle is refused", (dir, m) => use(dir, m, "Shell.qml", "Column {", 'Column {\n    function later() { return import("../secret.js") }'), /Shell.qml imports \.\.\/secret.js, which is outside the bundle/],
  ["a .ljos document's dynamic import out of the bundle is refused", (dir, m) => add(dir, m, "parts/Later.ljos", 'import QtQuick\n\nItem {\n    function later() { return import("../../secret.js") }\n}\n'), /parts\/Later.ljos imports \.\.\/\.\.\/secret.js, which is outside the bundle/],
  ["a script's dynamic import out of the bundle is refused", (dir, m) => add(dir, m, "parts/later.js", '.pragma library\nfunction later() { return import("../../secret.js"); }\n'), /parts\/later.js imports \.\.\/\.\.\/secret.js, which is outside the bundle/],
  ["a TypeScript module's dynamic import out of the bundle is refused", (dir, m) => add(dir, m, "parts/later.ts", 'export function later(): Promise<unknown> { return import("../../secret.ts") }\n'), /parts\/later.ts imports \.\.\/\.\.\/secret.ts, which is outside the bundle/],
  ["a .lts module's dynamic import out of the bundle is refused", (dir, m) => add(dir, m, "parts/later.lts", 'export function later(): Promise<unknown> { return import("../../secret.lts") }\n'), /parts\/later.lts imports \.\.\/\.\.\/secret.lts, which is outside the bundle/],
  ["a dynamic import of a URL is refused", (dir, m) => add(dir, m, "parts/later.js", '.pragma library\nfunction later() { return import("https://example.com/m.js"); }\n'), /parts\/later.js imports https:\/\/example.com\/m.js, which is outside the bundle/],
  ["a dynamic import of a file not listed is refused", (dir, m) => add(dir, m, "parts/later.js", '.pragma library\nfunction later() { return import("./absent.js"); }\n'), /parts\/later.js imports \.\/absent.js, which is not listed/],
  ["a dynamic import of a package is refused", (dir, m) => add(dir, m, "parts/later.js", '.pragma library\nfunction later() { return import("left-pad"); }\n'), /parts\/later.js imports the package left-pad; a site imports only its own files/],
  // A bare name is a package's to the bundler, though a listed file has it.
  ["a dynamic import of a package named as a listed file is refused", (dir, m) => {
    add(dir, m, "parts/sql.js", ".pragma library\nfunction one() { return 1 }\n");
    add(dir, m, "parts/later.js", '.pragma library\nfunction later() { return import("sql.js"); }\n');
  }, /parts\/later.js imports the package sql.js/],
  // The compiler writes `@ljos/core` to the runtime only in an `import`
  // statement; an `import()` of it is left as written, a package's.
  ["a dynamic import of @ljos/core is refused", (dir, m) => add(dir, m, "parts/later.ts", 'export function later(): Promise<unknown> { return import("@ljos/core") }\n'), /parts\/later.ts imports the package @ljos\/core/],
  ["a dynamic import written as a template is seen", (dir, m) => add(dir, m, "parts/later.js", ".pragma library\nfunction later() { return import(`../../secret.js`); }\n"), /parts\/later.js imports \.\.\/\.\.\/secret.js, which is outside the bundle/],
  ["a dynamic import of a module of ljos-web's the manifest does not import is refused", (dir, m) => add(dir, m, "parts/later.js", '.pragma library\nfunction later() { return import("ljos-web/QtQuick/Shapes"); }\n'), /parts\/later.js imports QtQuick.Shapes, which the manifest neither lists as a module nor imports/],
  ["a module's import out of the bundle is refused", (dir, m) => add(dir, m, "parts/glue.js", 'import init from "../../secret.js";\nawait init(new URL("glue_bg.wasm", import.meta.url));\n'), /parts\/glue.js imports \.\.\/\.\.\/secret.js, which is outside the bundle/],
  ["an import with a query the bundler reads, out of the bundle, is refused", (dir, m) => add(dir, m, "parts/later.mjs", 'import secret from "../../secret.json?raw";\nexport default secret;\n'), /parts\/later.mjs imports \.\.\/\.\.\/secret.json\?raw, which is outside the bundle/],
  ["an import with a query of a file not listed is refused", (dir, m) => add(dir, m, "parts/later.mjs", 'import absent from "./absent.json?raw";\nexport default absent;\n'), /parts\/later.mjs imports \.\/absent.json\?raw, which is not listed/],
  // What the bundler expands when it builds (a template, a sum or a
  // `.concat()` in an `import()`, `import.meta.glob`, an asset's `new URL`)
  // can reach past the bundle: the glob it forms is held to the bundle.
  ["a dynamic import of a template that leaves the bundle is refused", (dir, m) => add(dir, m, "parts/later.ts", "export function later(name: string): Promise<unknown> { return import(`../../secret/${name}.js`) }\n"), /parts\/later.ts imports \.\.\/\.\.\/secret\/\*\.js, which is outside the bundle/],
  ["a dynamic import of a sum that leaves the bundle is refused", (dir, m) => add(dir, m, "parts/later.js", '.pragma library\nfunction later(name) { return import("../../secret/" + name + ".js"); }\n'), /parts\/later.js imports \.\.\/\.\.\/secret\/\*\.js, which is outside the bundle/],
  ["a document's dynamic import of a concat that leaves the bundle is refused", (dir, m) => use(dir, m, "Shell.qml", "Column {", 'Column {\n    function later(name) { return import("../secret/".concat(name, ".js")) }'), /Shell.qml imports \.\.\/secret\/\*\.js, which is outside the bundle/],
  ["a glob that climbs out after its wildcard is refused", (dir, m) => add(dir, m, "parts/later.ts", "export function later(name: string): Promise<unknown> { return import(`./${name}/../../../secret.js`) }\n"), /parts\/later.ts imports \.\/\*\/\.\.\/\.\.\/\.\.\/secret\.js, which is outside the bundle/],
  // A brace, an extglob or an escape is read as the text it stands for, so
  // a climb it spells out is held to the bundle too.
  ...[
    ["braces", "./a/{..,x}/{..,y}/{..,z}/secret.js"],
    ["braces that join into a climb", "./a/{.,x}{.,y}/{.,x}{.,y}/{.,x}{.,y}/secret.js"],
    ["extglobs", "./a/@(..|x)/@(..|y)/@(..|z)/secret.js"],
    ["escapes", String.raw`./a/\.\./\.\./\.\./secret.js`],
  ].map(([how, glob]) => [`a glob that climbs out through ${how} is refused`, (dir, m) => add(dir, m, "parts/later.ts", `export const secrets = import.meta.glob(${JSON.stringify(glob)})\n`), new RegExp(`parts/later.ts imports ${glob.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}, which is outside the bundle`)]),
  ["a glob with more alternatives than the preflight reads is refused", (dir, m) => add(dir, m, "parts/later.ts", `export const pages = import.meta.glob("./${"{a,b,c,d}".repeat(6)}.js")\n`), /parts\/later.ts imports \.\/\{a,b,c,d\}.*\.js, which has more alternatives than the preflight reads/],
  // What the preflight reads is bounded as it reads it, not after: a group
  // of alternatives it has read before, or nested past any glob's, is
  // refused as one, never read until it runs out of time or stack.
  ["a glob whose alternatives repeat past what the preflight reads is refused", (dir, m) => add(dir, m, "parts/later.ts", `export const pages = import.meta.glob("./+(${Array(100).fill("{a,b}".repeat(10)).join("|")})/*.js")\n`), /parts\/later.ts imports \.\/\+\(\{a,b\}.*\.js, which has more alternatives than the preflight reads/],
  ["a glob nested deeper than the preflight reads is refused", (dir, m) => add(dir, m, "parts/later.ts", `export const pages = import.meta.glob("./${"{".repeat(5000)}a${"}".repeat(5000)}.js")\n`), /parts\/later.ts imports \.\/\{+a\}+\.js, which has more alternatives than the preflight reads, or nests deeper/],
  ["a glob that names a scheme before its wildcard is refused", (dir, m) => add(dir, m, "parts/later.ts", "export function later(host: string): Promise<unknown> { return import(`https:${host}/later.ts`) }\n"), /parts\/later.ts imports https:\*\/later\.ts, which is outside the bundle/],
  ["an import.meta.glob from the root is refused whatever its base", (dir, m) => add(dir, m, "parts/later.ts", 'export const pages = import.meta.glob("/*.ts", { base: "./" })\n'), /parts\/later.ts imports \/\*\.ts, which is outside the bundle/],
  ["an import.meta.glob is held to each base it names", (dir, m) => add(dir, m, "parts/later.mjs", 'export const pages = import.meta.glob("./*.ts", { base: "./", base: "../../secret" });\n'), /parts\/later.mjs imports \.\.\/\.\.\/secret\/\*\.ts, which is outside the bundle/],
  ["a dynamic import of a template into a directory with nothing listed is refused", (dir, m) => add(dir, m, "parts/later.ts", "export function later(name: string): Promise<unknown> { return import(`./absent/${name}.js`) }\n"), /parts\/later.ts imports \.\/absent\/\*\.js, which is not listed/],
  ["an import.meta.glob that leaves the bundle is refused", (dir, m) => add(dir, m, "parts/later.ts", 'export const secrets = import.meta.glob("../../secret/*.js")\n'), /parts\/later.ts imports \.\.\/\.\.\/secret\/\*\.js, which is outside the bundle/],
  ["an import.meta.glob whose base leaves the bundle is refused", (dir, m) => add(dir, m, "parts/later.ts", 'export const secrets = import.meta.glob("./*.js", { base: "../../secret" })\n'), /parts\/later.ts imports \.\.\/\.\.\/secret\/\*\.js, which is outside the bundle/],
  ["an asset's URL out of the bundle is refused", (dir, m) => add(dir, m, "parts/later.ts", 'export const secret = new URL("../../secret.txt", import.meta.url)\n'), /parts\/later.ts imports \.\.\/\.\.\/secret.txt, which is outside the bundle/],
  ["an asset's URL of a template that leaves the bundle is refused", (dir, m) => add(dir, m, "parts/later.ts", "export const secret = (name: string) => new URL(`../../secret/${name}.txt`, import.meta.url)\n"), /parts\/later.ts imports \.\.\/\.\.\/secret\/\*\.txt, which is outside the bundle/],
  // Vite bundles every kind of module it resolves, not only those the
  // compiler compiles: each is read for what it imports.
  ...[
    ["mjs", 'import secret from "../../secret.js";\nexport default secret;\n'],
    ["mts", 'import secret from "../../secret.js";\nexport default secret as unknown;\n'],
    ["jsx", 'import secret from "../../secret.js";\nexport const view = <div>{secret}</div>;\n'],
    ["tsx", 'import secret from "../../secret.js";\nexport const view = <div>{secret as string}</div>;\n'],
    ["cjs", 'module.exports = require("../../secret.js");\n'],
    ["cts", 'import secret = require("../../secret.js");\nexport = secret;\n'],
  ].map(([kind, text]) => [
    `a .${kind} module's import out of the bundle is refused`,
    (dir, m) => add(dir, m, `parts/helper.${kind}`, text),
    new RegExp(`parts/helper\\.${kind} imports \\.\\./\\.\\./secret\\.js, which is outside the bundle`),
  ]),
  // Vite reads a stylesheet a module imports and what it names: an
  // `@import` it inlines, and a `url()` or an `image-set()` it copies
  // into the site as an asset.
  ["a stylesheet's @import out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", '@import "../../secret.css";\n'), /parts\/look.css imports \.\.\/\.\.\/secret.css, which is outside the bundle/],
  ["a stylesheet's @import url() out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", "@import url(../../secret.css) screen;\n"), /parts\/look.css imports \.\.\/\.\.\/secret.css, which is outside the bundle/],
  ["a stylesheet's url() out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", ".mark { background: url( '../../secret.png' ) no-repeat; }\n"), /parts\/look.css imports \.\.\/\.\.\/secret.png, which is outside the bundle/],
  ["a stylesheet's image-set() out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", '.mark { background-image: image-set("../../secret.png" 1x, "../../secret@2x.png" 2x); }\n'), /parts\/look.css imports \.\.\/\.\.\/secret.png, which is outside the bundle/],
  ["a stylesheet's absolute url() is refused", (dir, m) => add(dir, m, "parts/look.css", ".mark { background: url(/etc/secret.png); }\n"), /parts\/look.css imports \/etc\/secret.png, which is outside the bundle/],
  ["a stylesheet's url() of a file not listed is refused", (dir, m) => add(dir, m, "parts/look.css", ".mark { background: url(./absent.png?inline#top); }\n"), /parts\/look.css imports \.\/absent.png\?inline#top, which is not listed/],
  ["a stylesheet's bare @import of a file not listed is refused", (dir, m) => add(dir, m, "parts/look.css", "@import 'absent.css' layer(base);\n"), /parts\/look.css imports absent.css, which is not listed/],
  // A stylesheet is read as PostCSS and Vite read it: `/*` in a string opens
  // no comment, and Vite finds a `url()` in a declaration's strings too.
  ["a stylesheet's url() after a string holding /* is refused", (dir, m) => add(dir, m, "parts/look.css", '.a { content: "/* "; } .b { background: url(../../secret.png); }\n'), /parts\/look.css imports \.\.\/\.\.\/secret.png, which is outside the bundle/],
  ["a stylesheet's @import between strings holding /* and */ is refused", (dir, m) => add(dir, m, "parts/look.css", ".a { content: '/*'; }\n@import '../../secret.css';\n.c { content: '*/'; }\n"), /parts\/look.css imports \.\.\/\.\.\/secret.css, which is outside the bundle/],
  ["a stylesheet's url() in a string out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", '.a::before { content: "url(../../secret.png)"; }\n'), /parts\/look.css imports \.\.\/\.\.\/secret.png, which is outside the bundle/],
  ["a stylesheet's unquoted image-set() out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", ".mark { background-image: image-set(../../secret.png 1x, mark.svg 2x); }\n"), /parts\/look.css imports \.\.\/\.\.\/secret.png, which is outside the bundle/],
  // Vite reads an asset's address as a URL, and one that does not decode
  // as written; an `@import`'s target is the first string or url() of its
  // prelude, as postcss-import takes it, whatever conditions follow.
  ["a stylesheet's url() that decodes to out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", '.mark { background: url("./%2E%2E/%2E%2E/secret.png"); }\n'), /parts\/look.css imports \.\/\.\.\/\.\.\/secret.png, which is outside the bundle/],
  ["a stylesheet's url() that does not decode is held as written", (dir, m) => add(dir, m, "parts/look.css", ".mark { background: url(../../secret%zz.png); }\n"), /parts\/look.css imports \.\.\/\.\.\/secret%zz.png, which is outside the bundle/],
  ["a stylesheet's @import url() with a layer out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", "@import url(../../secret.css) layer(x);\n"), /parts\/look.css imports \.\.\/\.\.\/secret.css, which is outside the bundle/],
  ["a stylesheet's @import with conditions out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", '@import "../../secret.css" layer(base) supports(font-family: "Open Sans") screen;\n'), /parts\/look.css imports \.\.\/\.\.\/secret.css, which is outside the bundle/],
  // A declaration is read wherever it is: in a nested rule, an at-rule's
  // block, a custom property, beside a comment, and in a string whose
  // escaped quote does not end it.
  ["a stylesheet's url() in a nested rule out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", ".a { color: red; .b { background: url(../../secret.png); } }\n"), /parts\/look.css imports \.\.\/\.\.\/secret.png, which is outside the bundle/],
  ["a stylesheet's url() in an at-rule's block out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", '@media screen { .b { background: url("../../secret.png") } }\n'), /parts\/look.css imports \.\.\/\.\.\/secret.png, which is outside the bundle/],
  ["a stylesheet's font out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", '@font-face { font-family: Mark; src: url(../../secret.woff2) format("woff2"); }\n'), /parts\/look.css imports \.\.\/\.\.\/secret.woff2, which is outside the bundle/],
  ["a stylesheet's custom property url() out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", ":root { --mark: url(../../secret.png); }\n"), /parts\/look.css imports \.\.\/\.\.\/secret.png, which is outside the bundle/],
  ["a stylesheet's url() after a comment in a value is refused", (dir, m) => add(dir, m, "parts/look.css", ".a { background: /* url(mark.svg) */ url(../../secret.png); }\n"), /parts\/look.css imports \.\.\/\.\.\/secret.png, which is outside the bundle/],
  ["a stylesheet's url() in a string past an escaped quote is refused", (dir, m) => add(dir, m, "parts/look.css", '.a::before { content: "\\" url(../../secret.png)"; }\n'), /parts\/look.css imports \.\.\/\.\.\/secret.png, which is outside the bundle/],
  ["a stylesheet's -webkit-image-set() out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", '.mark { background-image: -webkit-image-set(linear-gradient(red, blue) 1x, url(../../secret.png) 2x); }\n'), /parts\/look.css imports \.\.\/\.\.\/secret.png, which is outside the bundle/],
  // A declaration is what PostCSS, which Vite walks declarations with,
  // takes for one: its name may start with any character (`*background`,
  // the old hacks), and a stylesheet PostCSS splits where CSS does not (a
  // string over a line end, `\/*`) is read as PostCSS splits it. A url()
  // Vite's own pattern matches counts, though CSS calls it a bad url.
  ["a stylesheet's url() in a *-hacked declaration out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", ".x { *background: url(../../secret.png); }\n"), /parts\/look.css imports \.\.\/\.\.\/secret.png, which is outside the bundle/],
  ["a stylesheet's url() in a #-hacked declaration out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", "@media screen { .x { #background: url(../../secret.png) !important } }\n"), /parts\/look.css imports \.\.\/\.\.\/secret.png, which is outside the bundle/],
  ["a stylesheet's url() in a custom property named -->x out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", "-->x: url(../../secret.png) {}\n"), /parts\/look.css imports \.\.\/\.\.\/secret.png, which is outside the bundle/],
  ["a stylesheet's url() after strings PostCSS runs over a line end is refused", (dir, m) => add(dir, m, "parts/look.css", '.a[title="x\n"] { } .b { background: url(../../secret.png) } .c[title="\n"] { }\n'), /parts\/look.css imports \.\.\/\.\.\/secret.png, which is outside the bundle/],
  ["a stylesheet's url() after a \\/* PostCSS reads as a comment is refused", (dir, m) => add(dir, m, "parts/look.css", '.a\\/* " */ { } .b { background: url(../../secret.png) } .c[x="\n"] { }\n'), /parts\/look.css imports \.\.\/\.\.\/secret.png, which is outside the bundle/],
  ["a stylesheet's url() with a space Vite reads out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", ".b { background: url(../../my secret.png); }\n"), /parts\/look.css imports \.\.\/\.\.\/my secret.png, which is outside the bundle/],
  ...ESCAPES.map(([css, target]) => [`a stylesheet Vite reads out of the bundle for, ${css.trim()}, is refused`, (dir, m) => add(dir, m, "parts/look.css", css), new RegExp(`parts/look\\.css imports ${escaped(target)}, which is outside the bundle`)]),
  // `\/\/h/../..` unescapes to `//h/../..`, which Vite reads from the root
  // of the file system.
  ["a stylesheet's url() Vite unescapes to // is refused", (dir, m) => add(dir, m, "parts/look.css", ".a { background: url(\\/\\/h/../../etc/secret.png); }\n"), /parts\/look.css imports \/\/h\/\.\.\/\.\.\/etc\/secret.png, which is outside the bundle/],
  ["a stylesheet's url() trimmed of a no-break space out of the bundle is refused", (dir, m) => add(dir, m, "parts/look.css", ".a { background: url(\u00a0../../secret.png　); }\n"), /parts\/look.css imports \.\.\/\.\.\/secret.png, which is outside the bundle/],
  ...["pcss", "postcss"].map((kind) => [`a .${kind} stylesheet's @import out of the bundle is refused`, (dir, m) => add(dir, m, `parts/look.${kind}`, '@import "../../secret.css";\n'), new RegExp(`parts/look\\.${kind} imports \\.\\./\\.\\./secret\\.css, which is outside the bundle`)]),
  ["a block whose file is outside the bundle is refused", (dir, m) => edit(dir, m, "App/Media/qmldir", "# block Secret 1.0 ../../../Secret.qml\n"), /App\/Media\/qmldir names \.\.\/\.\.\/\.\.\/Secret.qml, which is outside the bundle/],
  ["a block whose file is not listed is refused", (dir, m) => edit(dir, m, "App/Media/qmldir", "# block Absent 1.0 Absent.qml\n"), /App\/Media\/qmldir names App\/Media\/Absent.qml, which is not listed/],
];

for (const [name, change, refusal] of REFUSED) {
  test(name, async () => {
    const made = bundle("project", change);
    try {
      await expect(buildSite({ dir: made.dir, out: made.out, qmlc, with: [design] })).rejects.toThrow(refusal);
      expect(existsSync(made.out)).toBe(false);
    } finally {
      made.remove();
    }
  });
}

test("a directory without a manifest is no site bundle", async () => {
  const made = bundle("project");
  try {
    rmSync(join(made.dir, "ljos-site.json"));
    await expect(buildSite({ dir: made.dir, out: made.out, qmlc })).rejects.toThrow(/holds no ljos-site.json/);
  } finally {
    made.remove();
  }
});

test("a site is not built inside its own bundle", async () => {
  const made = bundle("project");
  try {
    await expect(buildSite({ dir: made.dir, out: join(made.dir, "site"), qmlc, with: [design] })).rejects.toThrow(/is inside the bundle/);
  } finally {
    made.remove();
  }
});

test("what only looks like an import is not one, and a directory may end in a slash", async () => {
  const made = bundle("project", (dir, m) => {
    add(dir, m, "parts/Own.qml", 'import QtQuick\nItem { property string s: "done; import nothing" }\n');
    edit(dir, m, "Shell.qml", '/*\nimport "../old"\nimport Gone\n*/\nimport "parts/"\n');
  });
  try {
    await expect(buildSite({ dir: made.dir, out: made.out, qmlc, with: [design] })).resolves.toMatchObject({ out: made.out });
  } finally {
    made.remove();
  }
});

// A face `ljos-web faces` writes is a .js module of the runtime's API:
// `ljos-web/web/face` and `ljos-web/object` are ljos-web's, no file the
// manifest lists.
test("a .js module that imports the runtime's own API is built", async () => {
  const made = bundle("project", (dir, m) => {
    add(dir, m, "parts/own.js", 'import { defineFace } from "ljos-web/web/face";\nimport { QtObject } from "ljos-web/object";\nexport const face = [defineFace, QtObject];\n');
  });
  try {
    await expect(buildSite({ dir: made.dir, out: made.out, qmlc, with: [design] })).resolves.toMatchObject({ out: made.out });
  } finally {
    made.remove();
  }
});

test("what a document imports by path from the bundle's own files is built", async () => {
  const made = bundle("project", (dir, m) => {
    add(dir, m, "parts/Own.qml", "import QtQuick\nItem {}\n");
    add(dir, m, "parts/own.js", "function one() { return 1 }\n");
    edit(dir, m, "Shell.qml", 'import "parts"\nimport "parts/own.js" as Own\n');
  });
  try {
    await expect(buildSite({ dir: made.dir, out: made.out, qmlc, with: [design] })).resolves.toMatchObject({ out: made.out });
  } finally {
    made.remove();
  }
});

// What a script imports later from the bundle, of ljos-web's, or by a name
// only the running program knows (a fetch then, which the bundler leaves
// alone), is built.
test("what a script imports later from the bundle and ljos-web is built", async () => {
  const made = bundle("project", (dir, m) => {
    add(dir, m, "parts/own.js", "function one() { return 1 }\n");
    add(
      dir,
      m,
      "parts/later.js",
      '.pragma library\nfunction own() { return import("./own.js"); }\nfunction player() { return import("../App/Media/Player.qml"); }\nfunction compiler() { return import("ljos-web/compiler"); }\nfunction asked(name) { return import(name); }\n',
    );
    add(dir, m, "parts/later.ts", 'export function design(): Promise<unknown> { return import("ljos-web/Ljos/Design") }\n');
  });
  try {
    await expect(buildSite({ dir: made.dir, out: made.out, qmlc, with: [design] })).resolves.toMatchObject({ out: made.out });
  } finally {
    made.remove();
  }
});

// A `.js` file that is an ES module, as a wasm-bindgen glue file is, with
// `import.meta` and a top-level `await`: the bundler bundles it as it is.
test("a script that is an ES module is read as one and built", async () => {
  const made = bundle("project", (dir, m) => {
    add(dir, m, "parts/own.js", "export function one() { return 1 }\n");
    add(dir, m, "parts/glue_bg.wasm", "\0asm\u0001\0\0\0");
    add(
      dir,
      m,
      "parts/glue.js",
      'import { one } from "./own.js";\nexport * from "./own.js";\nconst bytes = await fetch(new URL("glue_bg.wasm", import.meta.url));\nexport function later() { return [one(), bytes, import("ljos-web/compiler")]; }\n',
    );
  });
  try {
    await expect(buildSite({ dir: made.dir, out: made.out, qmlc, with: [design] })).resolves.toMatchObject({ out: made.out });
  } finally {
    made.remove();
  }
});

// A site's builder (site-ljos's build.mjs) writes the manifest's imports
// from the reader the preflight holds them to: the same files, and a file
// that does not parse stops it rather than reading as one that imports
// nothing.
test("what a bundle imports is read as the preflight reads it, and a file that does not parse stops it", () => {
  const made = bundle("project", (dir, m) => add(dir, m, "parts/later.js", '.pragma library\nfunction later() { return import("ljos-web/QtQuick/Shapes"); }\n'));
  try {
    const { files } = JSON.parse(readFileSync(join(made.dir, "ljos-site.json"), "utf8"));
    const read = files.map(({ path }) => path).filter(readsImports);
    expect(read).toEqual(expect.arrayContaining(["Shell.qml", "parts/later.js"]));
    expect(importsOf(made.dir, read, qmlc).find(({ file }) => file === "parts/later.js").modules).toEqual(["QtQuick.Shapes"]);
    writeFileSync(join(made.dir, "Shell.qml"), `import\n${readFileSync(join(made.dir, "Shell.qml"), "utf8")}`);
    expect(() => importsOf(made.dir, read, qmlc)).toThrow(/Shell\.qml:\d+:\d+: /);
  } finally {
    made.remove();
  }
});

// A glob the bundler forms of the bundle's own files, and a module of each
// kind it reads that imports only those, is built.
test("what the bundler expands within the bundle, and each module kind it reads, is built", async () => {
  const made = bundle("project", (dir, m) => {
    add(dir, m, "parts/pages/one.mjs", "export default 1;\n");
    add(dir, m, "parts/pages/two.mjs", "export default 2;\n");
    add(dir, m, "parts/later.ts", "export function page(name: string): Promise<unknown> { return import(`./pages/${name}.mjs`) }\nexport const pages = import.meta.glob(\"./pages/*.mjs\")\nexport const one = new URL(\"./pages/one.mjs\", import.meta.url)\n");
    add(dir, m, "parts/later.mjs", 'import one from "./pages/one.mjs";\nexport const two = () => import("./pages/" + "two.mjs");\nexport default one;\n');
    add(dir, m, "parts/later.cjs", 'module.exports = require("./pages/one.mjs");\n');
    add(dir, m, "parts/types.d.mts", 'import { Rect } from "geometry";\nexport declare const width: number;\n');
  });
  try {
    await expect(buildSite({ dir: made.dir, out: made.out, qmlc, with: [design] })).resolves.toMatchObject({ out: made.out });
  } finally {
    made.remove();
  }
});

// Vite reads what follows a `?` or `#` in what a module imports as how to
// load the file (`?raw`, `?url`), not as part of its name, as ljos-charts'
// `charts.mjs` imports `./charts-types.json?raw`.
test("what a module imports with a query or a hash is the file before it", async () => {
  const made = bundle("project", (dir, m) => {
    add(dir, m, "parts/types.json", "{}\n");
    add(dir, m, "parts/mark.svg", "<svg xmlns=\"http://www.w3.org/2000/svg\"/>\n");
    add(dir, m, "parts/later.mjs", 'import types from "./types.json?raw";\nimport mark from "./mark.svg?url#top";\nexport default [types, mark];\n');
  });
  try {
    await expect(buildSite({ dir: made.dir, out: made.out, qmlc, with: [design] })).resolves.toMatchObject({ out: made.out });
  } finally {
    made.remove();
  }
});

// A stylesheet's addresses, fragments and comments name nothing the
// bundler reads from disk; what it imports from the bundle is built.
test("what a stylesheet imports from the bundle, and what it only names, is built", async () => {
  const made = bundle("project", (dir, m) => {
    add(dir, m, "parts/base.css", ".base { color: black; }\n");
    add(dir, m, "parts/mark.svg", '<svg xmlns="http://www.w3.org/2000/svg"/>\n');
    add(dir, m, "parts/mark one.svg", '<svg xmlns="http://www.w3.org/2000/svg"/>\n');
    add(dir, m, "parts/\u00a0mark.svg", '<svg xmlns="http://www.w3.org/2000/svg"/>\n');
    add(dir, m, "parts/ mark.svg", '<svg xmlns="http://www.w3.org/2000/svg"/>\n');
    add(dir, m, "parts/it's.svg", '<svg xmlns="http://www.w3.org/2000/svg"/>\n');
    add(dir, m, "parts/look.css", [
      '@import "./base.css" layer(base) supports(font-family: "Open Sans") screen;',
      "@import url(./base.css) layer(x);",
      "@import url(https://fonts.example.com/face.css);",
      "/* @import \"../../old.css\"; url(../../old.png) */",
      '.mark { background: url("mark.svg?url#top") no-repeat, url(data:image/png;base64,AAAA); }',
      ".fill { fill: url(#gradient); mask: url(//cdn.example.com/m.svg); }",
      '.set { background-image: image-set(url(./mark.svg) 1x, "mark.svg" type("image/svg+xml") 2x, linear-gradient(red, blue) 3x); }',
      // An address is a URL to Vite, `%20` a space; what a quote holds is
      // the file's name to its last character.
      '.spaced { background: url("./mark%20one.svg"), url(mark%20one.svg); }',
      '.wide { background: url("\u00a0mark.svg"); }',
      ".quoted { background: url('it\\'s.svg'); }",
      // Vite trims an unquoted target of any space JavaScript trims, and
      // reads an image-set()'s spaces as one.
      ".trimmed { background: url(\u00a0mark.svg\u3000); }",
      '.folded { background-image: image-set("\u00a0mark.svg" 1x); }',
      // Vite leaves a target that starts like a function call as written.
      '.called { background: url("mark(1).svg"); }',
      // A selector and an at-rule's prelude name nothing Vite reads.
      '[data-icon="url(missing.svg)"] { color: red; }',
      "@supports (background: url(missing.svg)) { .s { color: red; } }",
      ".c { background: /* url(../../old.png) */ red; }",
      // An old hack's declaration is one, and what it names in the bundle
      // is built.
      ".ie { *zoom: 1; _height: 1px; *background: url(mark.svg); }",
      "",
    ].join("\n"));
  });
  try {
    await expect(buildSite({ dir: made.dir, out: made.out, qmlc, with: [design] })).resolves.toMatchObject({ out: made.out });
  } finally {
    made.remove();
  }
});

// A stylesheet's tokens each end where the next begins, so a stylesheet of
// any shape is read once: an url( that never closes is not read again from
// each url( after it.
test("a stylesheet of any shape is read in one pass", () => {
  test.setTimeout(10_000);
  const opened = "url(".repeat(100_000);
  expect(stylesheetTargets(`.a { b: ${opened}x }`)).toEqual([]);
  expect(stylesheetTargets(`.a { b: image-set(${opened}x }`)).toEqual([]);
  expect(stylesheetTargets(`.a { content: "${opened}x" }`)).toEqual([]);
  expect(stylesheetTargets("{".repeat(100_000))).toEqual([]);
  expect(stylesheetTargets(`.a { b: ${"'\"".repeat(100_000)} }`)).toEqual([]);
});

// Vite reads from disk what its url rewrite matches in a declaration's
// value as its own PostCSS parses the stylesheet, so each of those is a
// target here, whatever shape of stylesheet hides it from CSS's reading: a
// declaration named with any leading character (the old hacks), in a rule,
// an at-rule's block or at the top, a custom property's `{}` block, a
// string PostCSS runs over a line end, `\/*`, a url() CSS calls bad. Vite's
// own parser and pattern say which cases it reads, so the table cannot
// drift from what Vite does.
test("each declaration Vite's own PostCSS finds a url() in is read", () => {
  const postcss = createRequire(import.meta.resolve("vite"))("postcss");
  // Vite 8.3.6's cssUrlRE and cssImageSetRE.
  const viteUrl = /(?<!@import\s+)(?<=^|[^\w\-\u0080-\uffff])url\((\s*('[^']+'|"[^"]+")\s*|(?:\\.|[^'")\\])+)\)/;
  const viteImageSet = /(?<=image-set\()((?:[\w-]{1,256}\([^)]*\)|[^)])*)(?=\))/;
  const viteReads = (css) => {
    let root;
    try {
      root = postcss.parse(css);
    } catch {
      return false;
    }
    let read = false;
    root.walkDecls((declaration) => {
      if ((viteUrl.test(declaration.value) || viteImageSet.test(declaration.value)) && declaration.value.includes("secret")) read = true;
    });
    return read;
  };
  const leading = [..."*_+#.!$&%/|~`>=?^<,"].concat(["1", "-->", "<!--", '"s"', "'s'", "(a)", "[a]", ":", "\\2a", "-", "--", " *", "*/**/", "**", "a b"]);
  const shapes = leading.flatMap((first) => [
    `.x { ${first}background: url(../../secret.png); }`,
    `.x { ${first}background:url(../../secret.png) }`,
    `${first}background: url(../../secret.png);`,
    `@media screen { .x { ${first}background: url(../../secret.png) !important } }`,
    `.x { ${first}b : image-set("../../secret.png" 1x); }`,
    `.x { ${first}--b: {} url(../../secret.png); }`,
    `.x { ${first}--b: url(../../secret.png) {}; }`,
  ]);
  const split = [
    "-->x: url(../../secret.png) {}",
    ".a { b: c; } d: url(../../secret.png)",
    ".a { b\\:c: url(../../secret.png) }",
    '.a[title="x\n"] { } .b { background: url(../../secret.png) } .c[title="\n"] { }',
    '@media "x\n" { } .b { background: url(../../secret.png) } @media "\n" { }',
    '.a { content: "x\n"; background: url(../../secret.png); --y: "; }',
    '.a { "x\n": url(../../secret.png); b: "" }',
    '.a\\/* " */ { } .b { background: url(../../secret.png) } .c[x="\n"] { }',
    ".b { background: url(../../my secret.png); }",
    ".b { background: url( ../../secret.png ); }",
    '.b { background: url(a"b) url(../../secret.png); }',
  ];
  const read = [...shapes, ...split].filter(viteReads);
  expect(read.length).toBeGreaterThan(150);
  const missed = read.filter((css) => !stylesheetTargets(css).some((target) => target.includes("secret")));
  expect(missed).toEqual([]);
});

// What Vite itself reads from disk for a stylesheet at `parts/look.css`
// that a module imports: each of `files` (paths from `parts/`, `../../x` out
// of Vite's root) is made with a mark of its own, and what Vite copies as an
// asset or inlines into the stylesheet is found again by its mark. Null when
// Vite's build fails, which reads nothing into a site.
const viteReads = async (css, files) => {
  const top = mkdtempSync(join(tmpdir(), "vite-reads-"));
  const root = join(top, "root");
  try {
    mkdirSync(join(root, "parts"), { recursive: true });
    const marks = files.map((path, index) => {
      const mark = `m${index}m`;
      mkdirSync(join(root, "parts", path, ".."), { recursive: true });
      writeFileSync(join(root, "parts", path), path.includes(".css") ? `.${mark} { color: red; }\n` : `<svg xmlns="http://www.w3.org/2000/svg"><!--${mark}--></svg>\n`);
      return [path, mark];
    });
    writeFileSync(join(root, "parts/look.css"), css);
    writeFileSync(join(root, "index.js"), 'import "./parts/look.css";\n');
    let built;
    try {
      built = await viteBuild({ root, configFile: false, logLevel: "silent", base: "./", build: { write: false, assetsInlineLimit: 0, cssMinify: false, rollupOptions: { input: join(root, "index.js") } } });
    } catch {
      return null;
    }
    const written = [built]
      .flat()
      .flatMap(({ output }) => output)
      .map((item) => (item.type === "asset" ? Buffer.from(item.source).toString() : item.code))
      .join("\n");
    return marks.filter(([, mark]) => written.includes(mark)).map(([path]) => path);
  } finally {
    rmSync(top, { recursive: true, force: true });
  }
};

// Every space JavaScript's `trim` takes off, which Vite trims an unquoted
// `url()` of, the ones CSS does not call a space too.
const SPACES = [...Array(0x10000).keys()].map((code) => String.fromCharCode(code)).filter((c) => c.trim() === "");
const code = (c) => `U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`;

// For each space, a stylesheet that puts it before and after a target of
// each shape Vite reads (`url()` and an `@import` bare and quoted, an
// `image-set()` candidate bare, quoted and in a `url()`), inside a quote and
// outside it; and the files of each target's name with the space, without
// it, and with a plain space for it, at either end.
const spaced = (space) => {
  const files = [];
  let count = 0;
  const named = (kind) => {
    const name = `n${count++}.${kind}`;
    files.push(...new Set([name, `${space}${name}`, `${name}${space}`, `${space}${name}${space}`, ` ${name}`, `${name} `, ` ${name} `]));
    return name;
  };
  const statements = [];
  for (const at of [(name) => `${space}${name}`, (name) => `${name}${space}`]) {
    for (const shape of ["url(_)", 'url("_")', "url('_')", "image-set(_ 1x)", 'image-set("_" 1x)', "image-set('_' 1x)", "image-set(url(_) 1x)", 'image-set(url("_") 1x)']) {
      statements.push(`.r${count} { background: ${shape.replace("_", at(named("svg")))}; }`);
    }
    for (const shape of ['"_"', "'_'", "url(_)", 'url("_")']) statements.unshift(`@import ${shape.replace("_", at(named("css")))};`);
  }
  for (const shape of [`url(${space}"_")`, `url("_"${space})`, `image-set(${space}"_" 1x)`, `image-set("_"${space} 1x)`, `image-set(url(${space}"_") 1x)`]) {
    statements.push(`.r${count} { background: ${shape.replace("_", named("svg"))}; }`);
  }
  for (const shape of [`url(${space}"_")`, `url("_"${space})`, `"_"${space}`]) statements.unshift(`@import ${shape.replace("_", named("css"))};`);
  return { statements, files };
};

// What the preflight holds of `css`, as `check` reads each: the file before
// a `?` or `#`, its path as the file system reads it.
const held = (css) => [...new Set(stylesheetTargets(css).map((target) => posix.normalize(target.replace(/[?#].*$/s, "") || target)))].sort();

// The preflight holds what Vite reads of a stylesheet, as Vite reads it,
// for every space JavaScript trims, at either end of a target of each
// shape, inside a quote and out: so a file the bundle lists builds, and one
// it does not is refused. Vite builds each stylesheet itself; one whose
// build fails is built a statement at a time, and a statement that fails
// Vite's build reads nothing.
test("the preflight holds what Vite reads of a target with spaces around it", async () => {
  test.setTimeout(300_000);
  expect(SPACES.map(code)).toEqual(["U+0009", "U+000A", "U+000B", "U+000C", "U+000D", "U+0020", "U+00A0", "U+1680", ...[...Array(11).keys()].map((n) => code(String.fromCharCode(0x2000 + n))), "U+2028", "U+2029", "U+202F", "U+205F", "U+3000", "U+FEFF"]);
  const wrong = [];
  for (const space of SPACES) {
    const { statements, files } = spaced(space);
    const whole = await viteReads(statements.join("\n"), files);
    const parts = whole === null ? statements : [statements.join("\n")];
    for (const css of parts) {
      const read = whole === null ? await viteReads(css, files) : whole;
      if (read === null) continue;
      const holds = held(css);
      const vite = [...new Set(read)].sort();
      if (JSON.stringify(holds) !== JSON.stringify(vite)) {
        wrong.push({ space: code(space), css, onlyVite: vite.filter((path) => !holds.includes(path)), onlyHeld: holds.filter((path) => !vite.includes(path)) });
      }
    }
  }
  expect(wrong).toEqual([]);
});

// Each of ESCAPES is a stylesheet Vite reads a file out of its root for,
// and the preflight holds the target the refusal names.
test("each stylesheet that reads out of the bundle is one Vite reads", async () => {
  test.setTimeout(120_000);
  const secret = mkdtempSync(join(tmpdir(), "vite-secret-"));
  try {
    for (const [css, target] of ESCAPES) {
      const read = await viteReads(css, ["../../secret.css", "../../secret.png", "base.css", "mark.svg"]);
      expect({ css, read }).toEqual({ css, read: expect.arrayContaining([expect.stringMatching(/^\.\.\/\.\.\/secret/)]) });
      expect(stylesheetTargets(css)).toContain(target);
    }
    // `\/\/run/../..` is `//run/../..` to Vite, which hands it to the file
    // system as it is, so its first name has to be a directory there.
    writeFileSync(join(secret, "secret.png"), '<svg xmlns="http://www.w3.org/2000/svg"><!--rooted--></svg>\n');
    const first = secret.split("/")[1];
    const rooted = `.a { background: url(\\/\\/${first}/../..${secret}/secret.png); }\n`;
    expect(stylesheetTargets(rooted)).toContain(`//${first}/../..${secret}/secret.png`);
    // Vite's own read of the root one, the mark only that file holds.
    const top = mkdtempSync(join(tmpdir(), "vite-reads-"));
    try {
      mkdirSync(join(top, "parts"), { recursive: true });
      writeFileSync(join(top, "parts/look.css"), rooted);
      writeFileSync(join(top, "index.js"), 'import "./parts/look.css";\n');
      const built = await viteBuild({ root: top, configFile: false, logLevel: "silent", base: "./", build: { write: false, assetsInlineLimit: 0, cssMinify: false, rollupOptions: { input: join(top, "index.js") } } });
      const written = [built].flat().flatMap(({ output }) => output).filter((item) => item.type === "asset").map((item) => Buffer.from(item.source).toString());
      expect(written.some((text) => text.includes("rooted"))).toBe(true);
    } finally {
      rmSync(top, { recursive: true, force: true });
    }
  } finally {
    rmSync(secret, { recursive: true, force: true });
  }
});

// Vite leaves some targets as written, for the browser to fetch, and reads
// the rest: an address (`https://`, but `HTTPS://` only in an `@import`),
// `data:`, a fragment, a `url()` that starts like a function call as it is
// written (`logo(1).png`, though not `foo\(bar.png`), an `@import` with a
// query. The preflight holds just what Vite reads, and each case builds.
test("what Vite leaves as written the preflight leaves, and what it reads is held", async () => {
  test.setTimeout(120_000);
  const cases = [
    ['.a { background: url("logo(1).png"); }', ["logo(1).png"]],
    [".a { background: url(foo\\(bar.png); }", ["foo(bar.png"]],
    [".a { background: url(var(--x)); }", ["var(--x)"]],
    ['@import "a(b).css";', ["a(b).css"]],
    [".a { background: url(https://h/x.png); }", []],
    [".a { background: url(HTTPS://h/x.png); }", ["HTTPS:/h/x.png"]],
    ['@import "HTTPS://h/x.css";', []],
    ['@import "//h/x.css";', []],
    ['.a { background: url(" data:image/png,x"); }', []],
    [".a { background: url(#x); }", []],
    ['@import "q.css?x";', ["q.css"]],
    ['.a { background: url("q.svg?x"); }', ["q.svg"]],
    // An image-set()'s match ends at the `)` an url() escapes until that
    // url() is rewritten, and its url()s are matched again folded, where a
    // `\` and a line end is an escaped space.
    [".a { background: image-set(url(a\\).svg) 1x, x.svg 2x); }", ["a).svg", "x.svg"]],
    [".a { background: image-set(url(a\\\nb.svg) 1x); }", ["a b.svg"]],
    // postcss-import reads an @import's url() as postcss-value-parser does,
    // trimmed of U+000B, which CSS calls a bad url.
    ["@import url(\vq.css);", ["q.css"]],
  ];
  const wrong = [];
  for (const [css, files] of cases) {
    const read = await viteReads(`${css}\n`, files);
    const holds = held(css);
    if (read === null || JSON.stringify(holds) !== JSON.stringify([...read].sort())) wrong.push({ css, read, holds });
  }
  expect(wrong).toEqual([]);
});

// An app's tsconfig.json extends the one `ljos check` writes into `.ljos/`
// (ljos-ui's `ljos check`), which a clean checkout does not have yet: it is
// for the editor and the checker, and the site builds without it.
test("a tsconfig that extends a file Ljós's checker writes builds before the checker has run", async () => {
  const made = bundle("project", (dir, m) => {
    add(dir, m, "tsconfig.json", '{\n  "extends": "./.ljos/tsconfig.base.json"\n}\n');
    // A module a module imports is the bundler's to read, as TypeScript.
    add(dir, m, "parts/twice.ts", "export function twice(n: number): number { return n * 2 }\n");
    add(dir, m, "parts/half.lts", 'import { twice } from "./twice.ts"\nexport function half(n: number): number { return twice(n) / 4 }\n');
    edit(dir, m, "Shell.qml", 'import "parts/half.lts" as Half\n');
    use(dir, m, "Shell.qml", "Column {", 'Column {\n    Text { text: "half " + Half.half(8) }');
  });
  try {
    await expect(buildSite({ dir: made.dir, out: made.out, qmlc, with: [design] })).resolves.toMatchObject({ out: made.out });
  } finally {
    made.remove();
  }
});

test("a declaration file beside a module is the editor's, and not read for what it imports", async () => {
  const made = bundle("project", (dir, m) => {
    add(dir, m, "parts/half.lts", "export function half(n: number): number { return n / 2 }\n");
    add(dir, m, "parts/half.d.ts", 'import type { Rect } from "geometry"\nexport declare function half(n: number): number\n');
    edit(dir, m, "Shell.qml", 'import "parts/half.lts" as Half\n');
    use(dir, m, "Shell.qml", "Column {", 'Column {\n    Text { text: "half " + Half.half(8) }');
  });
  try {
    await expect(buildSite({ dir: made.dir, out: made.out, qmlc, with: [design] })).resolves.toMatchObject({ out: made.out });
  } finally {
    made.remove();
  }
});
