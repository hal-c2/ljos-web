// The modules this commit of ljos-web provides, for a program that has to
// know before it builds (a designer that refuses to export what has no face
// on the web, a site builder that refuses a bundle that imports one):
// `modules.json` beside this file, which `ljos-web modules --json` prints.
//
// What the runtime has of a module is one of its package's exports
// (`./QtQuick/Layouts` is QtQuick.Layouts). More are compiled, not
// exported: `QtQuick.Controls` is put together by the Vite plugin from the
// QML of a style, Ljós's own (`controls/`) where no Qt 6 is installed, and
// `Ljos.Design` and `Ljos.Controls.impl` are Ljós's QML, held in
// `controls/` with Ljos.Controls', as Ljós's looks of its API
// (`Ljos.Controls.Material`) and the glass they share are in `looks/`. A
// style Ljós has none of (Imagine) is QML of Qt's own, and needs that Qt to
// be built.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CONTROLS, LOOKS, styled } from "./controls.js";

const runtime = import.meta.dirname;

export const FORMAT = "ljos-web-modules";
export const VERSION = 1;

// Where a module's types come from: the runtime's own JavaScript, Qt's QML,
// Ljós's QML.
// Of ljos_styles, a site imports the looks: the `impl` modules of Qt's
// styles they draw with are theirs.
const COMPILED = [
  { module: "QtQuick.Controls", from: "ljos" },
  { module: "Ljos.Controls.impl", from: "ljos" },
  { module: "Ljos.Design", from: "ljos" },
  ...styled()
    .filter((directory) => directory.startsWith("Ljos/"))
    .map((directory) => ({ module: directory.replaceAll("/", "."), from: "ljos" })),
];

// What a build of a site that imports `module` must be given besides
// ljos-web: `qt`, an installed Qt 6's QML modules; `with`, a directory of
// the module's QML (`--with`), for one of Ljós's QML `controls/` lacks.
function needs(module, from) {
  const held = [CONTROLS, LOOKS].some((root) => existsSync(join(root, ...module.split("."), "qmldir")));
  if (module.startsWith("QtQuick.Controls.")) return held ? [] : ["qt"];
  if (module === "QtQuick.Controls") return [];
  return from === "ljos" && !held ? ["with"] : [];
}

// The list as the package says it today: what `modules.json` must equal.
export function provided(packageJson = join(runtime, "package.json")) {
  const { exports } = JSON.parse(readFileSync(packageJson, "utf8"));
  const exported = Object.keys(exports)
    .filter((key) => /^\.\/[A-Z]/.test(key))
    .map((key) => ({ module: key.slice(2).replaceAll("/", "."), from: "runtime" }));
  const modules = [...exported, ...COMPILED]
    .map(({ module, from }) => ({ module, from, needs: needs(module, from) }))
    .sort((a, b) => (a.module < b.module ? -1 : a.module > b.module ? 1 : 0));
  return { format: FORMAT, version: VERSION, modules };
}

// The package's entries that are no QML module (`ljos-web/compiler`), as a
// file imports them: what a site may import of ljos-web besides its modules,
// which `qmlc --imports` says as modules (`ljos-web/QtQuick/Controls` is
// QtQuick.Controls).
export function entries(packageJson = join(runtime, "package.json")) {
  const { name, exports } = JSON.parse(readFileSync(packageJson, "utf8"));
  return Object.keys(exports)
    .filter((key) => !/^\.\/[A-Z]/.test(key))
    .map((key) => `${name}${key.slice(1)}`);
}

// The list as committed, which a program reads without running this one.
export function listed() {
  return JSON.parse(readFileSync(join(runtime, "modules.json"), "utf8"));
}
