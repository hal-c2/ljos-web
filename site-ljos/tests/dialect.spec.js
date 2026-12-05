// The site's QML is written in Ljós's dialect (docs/DIALECT.md): Ljos.Ui,
// Ljos.Layout and Ljos.Core, t`` for words a reader sees, the styled
// Ljos.Controls. A file still on a Qt module is named below with what
// keeps it there, so the list is the record of what Ljós does not cover
// yet, and a file that moves on drops off it.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { demos, targetOf } from "../scripts/pro.mjs";
import { PLAY } from "../scripts/play.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
// What a visitor sees or remixes: the site's own QML, the Astro reference's
// and the showcase's, and the text of a QML file shown as a `.qml.txt`;
// a `.ljos` file (ljos-ui's docs/DIALECT.md §4.23) is one of them too.
const roots = ["site-ljos/bundle", "site/src"];
const qml = (path) => /\.(?:qml|ljos)(?:\.txt)?$/.test(path);

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

// ljos-ui's examples the pro demos run, placed by the build from the
// commit site-ljos/ljos-ui.sha pins (scripts/ljos-ui-dir.mjs): ljos-ui's
// files, held to its dialect there, and not in a checkout that has not
// been built.
// hal-c2/ljos-play's example and engine, which the showcase's Snail Post
// runs, are placed the same way from the commit site-ljos/ljos-play.sha
// pins (scripts/ljos-play-dir.mjs): ljos-play's files, in its own words.
const placed = [...demos.map((demo) => targetOf(demo)), join(repo, "site-ljos/bundle", PLAY.module), join(repo, "site-ljos/bundle", PLAY.example)].map((dir) => dir + sep);

const files = roots
  .flatMap((root) => walk(join(repo, root)))
  .filter((path) => !placed.some((dir) => path.startsWith(dir)))
  .filter(qml)
  .map((path) => ({ file: relative(repo, path), text: readFileSync(path, "utf8") }));

// The first load: every page loads the site's shell before a reader does
// anything, and Ljos.Ui and Ljos.Layout are each one module a bundler keeps
// whole, about 23 kB gzip a docs page does not load yet (payload.spec.js
// holds every page to 405 kB). The chrome moves over in a change of its own.
const firstLoad = "on every page's first load, where Ljos.Ui and Ljos.Layout add about 23 kB gzip to a docs page; it moves over on its own";

const site = (names, reason) => Object.fromEntries(names.map((name) => [`site-ljos/bundle/${name}.qml`, reason]));

// Files that import QtQuick itself, and why.
const qtQuick = {
  ...site(["Site/MotionToggle"], firstLoad),
  // A Qt type Ljos.Ui lacks, in a file of Qt's API of its own: a `.ljos`
  // file may not import QtQuick (ljos-qt-import), so CodeBlock.ljos and
  // Shader.ljos name these instead.
  ...site(["Site/StageWindow"], "Ljos.Ui has no WindowContainer"),
  ...site(["Demos/ShaderSurface"], "Ljos.Ui has no ShaderEffect"),
  // With Qt Quick Controls (below), which a `.ljos` file may not import.
  ...site(["Site/ControlsHost"], "it builds the page with Qt Quick Controls, which readers' in-page compiles import"),
  // ShowcaseApp's recording, loaded when a reader asks (Loader.source given
  // an import), with what it sets on the item loaded and reads of it;
  // Ljos.Ui's Loader takes a url only and its item is a QtObject with none
  // of those.
  ...site(["Site/ShowcasePlayer"], "Ljos.Ui's Loader takes a url, not a lazy import, and its item is untyped"),
  "site/src/demos/shader/Shader.qml": "Ljos.Ui has no ShaderEffect",
  "site/src/islands/ControlsHost.qml": "it builds the Astro reference's page with Qt Quick Controls, which readers' in-page compiles import",
  // The Astro reference's Motion demo calms its own motion (a softer
  // spring, shorter glides) when a reader asks for less, its own way;
  // Ljos.Ui's animations calm themselves (no overshoot, a spring that
  // never swings past). site-ljos's steps its springs itself from a
  // FrameAnimation, which runs on under reduced motion, so it needs no
  // QtQuick.
  "site/src/demos/motion/Motion.qml": "its animations calm themselves its own way, not as Ljos.Ui's do under reduced motion",
};

// Files that import a module of QtQuick's other than QtQuick3D's, and why.
const qtQuickModules = {
  "QtQuick.Controls": {
    ...site(["Site/ControlsHost"], "it builds the page with Qt Quick Controls, which readers' in-page compiles import"),
    "site/src/islands/ControlsHost.qml": "it builds the Astro reference's page with Qt Quick Controls, which readers' in-page compiles import",
  },
  "QtQuick.Effects": {},
};

// `import QtQuick`, with a version, a qualifier or a comment after it.
const imports = (text, module) =>
  new RegExp(`^import ${module.replaceAll(".", "\\.")}(\\s+\\d+(\\.\\d+)*)?(\\s+as\\s+\\w+)?\\s*(//.*)?$`, "m").test(text);

test("no QML file imports QtQuick but those named with what keeps them there", () => {
  expect(files.length).toBeGreaterThan(100);
  const on = files.filter(({ text }) => imports(text, "QtQuick")).map(({ file }) => file).sort();
  expect(on).toEqual(Object.keys(qtQuick).sort());
});

for (const [module, allowed] of Object.entries(qtQuickModules)) {
  test(`no QML file imports ${module} but those named with what keeps them there`, () => {
    const on = files.filter(({ text }) => imports(text, module)).map(({ file }) => file).sort();
    expect(on).toEqual(Object.keys(allowed).sort());
  });
}

// QtQuick3D stays (the 3D demos have no Ljós module to move to); any other
// module of QtQuick's is one of those above, each named with its reason.
test("no QML file imports a module of QtQuick's the lists above do not name", () => {
  const named = new Set(["QtQuick", ...Object.keys(qtQuickModules)]);
  const other = files.flatMap(({ file, text }) =>
    [...text.matchAll(/^import (QtQuick[\w.]*)/gm)]
      .map(([, module]) => module)
      .filter((module) => !named.has(module) && module !== "QtQuick3D" && !module.startsWith("QtQuick3D."))
      .map((module) => `${file}: ${module}`),
  );
  expect(other).toEqual([]);
});

test("no QML file imports QtQuick.Layouts, QtQuick.Shapes or QtQml", () => {
  const on = files.filter(({ text }) => /^import (QtQuick\.Layouts|QtQuick\.Shapes|QtQml)\b/m.test(text)).map(({ file }) => file);
  expect(on).toEqual([]);
});

// Files that hold other frameworks' code as data, quoted as they write it.
const quoted = {
  // The framework review's data (written by scripts/build.mjs): the Qt
  // Quick inbox translates with qsTr, and the review shows its code.
  "site-ljos/bundle/Site/ReviewData.qml": "the review quotes Qt Quick's inbox, which says qsTr",
};

test("no QML file says qsTr: words a reader sees are t``", () => {
  // Generated, so a checkout not yet built has no such file to name.
  expect(files.filter(({ file, text }) => !(file in quoted) && /\bqsTr\s*\(/.test(text)).map(({ file }) => file)).toEqual([]);
});

test("no QML file imports Ljos.Controls.Basic: the site's controls are the styled Ljos.Controls", () => {
  expect(files.filter(({ text }) => /^import Ljos\.Controls\.Basic\b/m.test(text)).map(({ file }) => file)).toEqual([]);
});
