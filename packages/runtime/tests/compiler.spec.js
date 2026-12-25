// QML compiled in the page (`ljos-web/compiler`): what `qmlc` makes of a
// project, from its files as texts, run against the modules the page has.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test as plain } from "@playwright/test";
import { modules } from "../compiler/modules.js";
import { CONTROLS, LOOKS } from "../controls.js";
import { expect, rect, test } from "./open.js";

const scenes = join(import.meta.dirname, "scenes");
const qmlc = process.env.QMLC ?? join(import.meta.dirname, "../../../target/debug/qmlc");
const COMPILER = /ljos_web_compiler\w*\.wasm|\/compiler\/link\.js/;
const SCHEMAS = /ljos_web_compiler_schemas\.wasm/;

// The scenes' directory as a project's files: its texts by path.
function project() {
  const files = {};
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(qml|js|mjs|json|conf)$|^qmldir$/.test(name)) files[relative(scenes, path)] = readFileSync(path, "utf8");
    }
  };
  walk(scenes);
  return files;
}

// What `qmlc --root scenes` prints for `file`, with no Qt installed.
function native(file) {
  const env = { ...process.env, QT_INSTALL_QML: join(scenes, "no-qt-here") };
  delete env.QML_IMPORT_PATH;
  return execFileSync(qmlc, ["--root", scenes, join(scenes, file)], { env, encoding: "utf8" }).replace(/\n$/, "");
}

// The compiler's requests a page made.
function fetched(page) {
  const seen = [];
  page.on("request", (request) => COMPILER.test(request.url()) && seen.push(request.url()));
  return seen;
}

async function opened(page) {
  await page.goto("/compiler.html");
  await page.waitForFunction(() => window.ready);
}

const show = (page, request) => page.evaluate((request) => window.show(request), request);

plain("compiled QML may import every module the runtime package exports", () => {
  const { exports } = JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8"));
  // What no compiled QML imports: the build plugin, the site builder, the
  // compiler itself, the faces' seam, the prerender's server side and
  // the browser that measures its text for a site's build, the
  // Markdown content source a site's build reads, and what a page's own
  // script asks before any QML runs (whether WebAssembly runs, and the
  // early fetch of View3D's renderer), and the check of a translator's
  // catalogue, which tooling asks for. The code blocks' halves are an
  // editor a page mounts, not a QML module. Nor is the reading of a page's
  // arguments, or what runs the transitions of views: the build imports each
  // for compiled code that has them, and what a page compiles has both from
  // the compiler and its `whole` modules (ljos-web#406, #504).
  const host = [
    "./vite.js",
    "./site.js",
    "./server.js",
    "./server/measure.js",
    "./compiler/index.js",
    "./compiler/modules.js",
    "./web/faces.js",
    "./markdown.js",
    "./wasm-check.js",
    "./QtQuick3D/early-at-once.js",
    "./QtQuick3D/early-held.js",
    "./Ljos/Core/catalogCheck.ts",
    "./QtQml/started.ts",
    "./QtQuick/viewtransitions.js",
    "./QtQuick/delayremove.js",
  ];
  const kept = Object.entries(exports)
    .filter(([name, file]) => /\.[jt]s$/.test(file) && !host.includes(file) && !file.startsWith("./codeblocks/"))
    // Ljós's own modules of QML (`controls/`, `looks/`) are as Qt's Controls: the
    // Vite plugin puts them together, so only a page built with them has
    // them, and it gives them to `createCompiler({ modules })`.
    .filter(([name]) => !(name.startsWith("./Ljos/") && [CONTROLS, LOOKS].some((root) => existsSync(join(root, name.slice(2), "qmldir")))))
    .map(([name]) => name.replace(/^\./, "ljos-web"));
  expect(Object.keys(modules).sort()).toEqual(["solid-js", ...kept].sort());
});

test("a page that never compiles fetches no compiler", async ({ page }) => {
  const seen = fetched(page);
  // One that never imports it, and one that does and has not compiled yet.
  await page.goto("/?scene=components");
  await page.waitForFunction(() => window.ready);
  await opened(page);
  await page.waitForLoadState("networkidle");
  expect(seen).toEqual([]);
});

test("a compile in the page is what qmlc makes of the same files", async ({ page }) => {
  await opened(page);
  const files = project();
  for (const entry of ["components.qml", "singletons.qml", "through.qml", "kinds.qml"]) {
    const made = await page.evaluate((request) => window.compiler.translate(request), { files, entry });
    expect(made.diagnostics, entry).toBeUndefined();
    expect(made.modules.length, `${entry} compiles with the files it imports`).toBeGreaterThan(1);
    for (const { file, code } of made.modules) expect(code, file).toBe(native(file));
  }
});

// `import QtQuick as Math`, `import QtQuick.Layouts as JSON` and
// `component Date`: names of JavaScript's globals, bound under names of
// their own (kernel.spec.js's scene).
test("a type named as a global of JavaScript compiles in the page as qmlc compiles it, and runs", async ({ page }) => {
  await opened(page);
  const files = project();
  const made = await page.evaluate((request) => window.compiler.translate(request), { files, entry: "globalnames.qml" });
  expect(made.diagnostics).toBeUndefined();
  for (const { file, code } of made.modules) expect(code, file).toBe(native(file));
  expect(await show(page, { files, entry: "globalnames.qml" })).toMatchObject({ mounted: true });
  expect(await page.evaluate(() => window.scene.read())).toEqual([4, 5, 10, 150, 5, 0, "number", 2, 2, 1, "[1]", 1, 1]);
});

test("QML compiled in the page mounts on the modules the page has", async ({ page }) => {
  await opened(page);
  expect(await show(page, { files: project(), entry: "components.qml" })).toMatchObject({ mounted: true });
  const read = await page.evaluate(() => {
    const { first, second } = window.objects;
    return [first.title, first.padding, first.width, second.title, second.padding, second.width, second.x];
  });
  expect(read).toEqual(["first", 20, 200, "untitled", 10, 100, 200]);
  expect(await rect(page, "first")).toEqual({ x: 0, y: 0, width: 200, height: 80 });
});

// The page's `flush` is the kernel the compiled bindings are in.
test("a singleton compiled in the page is one object for every file", async ({ page }) => {
  await opened(page);
  expect(await show(page, { files: project(), entry: "singletons.qml" })).toMatchObject({ mounted: true });
  expect(await rect(page, "first")).toEqual({ x: 0, y: 0, width: 40, height: 10 });
  await page.evaluate(() => {
    window.scene.theme.grid = 25;
    window.flush();
  });
  expect(await rect(page, "first")).toEqual({ x: 0, y: 0, width: 100, height: 25 });
  expect(await rect(page, "second")).toEqual({ x: 100, y: 0, width: 25, height: 50 });
});

test("a syntax error is a diagnostic with its file, line and column", async ({ page }) => {
  await opened(page);
  const files = {
    "Main.qml": "import QtQuick\nItem { Panel { } }\n",
    "Panel.qml": "import QtQuick\nRectangle {\n    width: 10 +\n}\n",
  };
  const made = await show(page, { files, entry: "Main.qml" });
  expect(made.diagnostics[0]).toEqual({
    file: "Panel.qml",
    line: 4,
    column: 1,
    endLine: 4,
    endColumn: 2,
    message: expect.any(String),
    severity: "error",
    code: "syntax",
  });
});

// features/language/lts-modules.feature, and match.feature: the sugar a
// match is lowered to is the page's, and a match no arm fits says so as
// `ljos run` does.
test("a match in an .lts module compiled in the page runs on the page's sugar", async ({ page }) => {
  await opened(page);
  const files = {
    "Main.qml": 'import QtQuick\nimport "size.lts" as Size\nItem {\n    property int big: Size.size("big")\n    function sized(name) { return Size.size(name) }\n}\n',
    "size.lts": 'export function size(name: string): number {\n  return match (name) {\n    when "big": 2;\n    when "small": 1;\n  } |> % * 10\n}\n',
  };
  expect(await show(page, { files, entry: "Main.qml" })).toMatchObject({ mounted: true });
  expect(await page.evaluate(() => [window.scene.big, window.scene.sized("small")])).toEqual([20, 10]);
  expect(await page.evaluate(() => {
    try {
      return window.scene.sized("huge");
    } catch (error) {
      return `${error.name}: ${error.message}`;
    }
  })).toBe('TypeError: no arm of the `match` matches "huge"');
});

// match.feature: an extractor reads its list on the page's `$extract`,
// a custom matcher's and a primitive constructor's alike.
test("an extractor in an .lts module compiled in the page reads its list on the page's sugar", async ({ page }) => {
  await opened(page);
  const files = {
    "Main.qml": 'import QtQuick\nimport "where.lts" as Where\nItem {\n    function at(p) { return Where.where(p) }\n}\n',
    "where.lts": [
      "const Point = {",
      "  [Symbol.customMatcher](subject: unknown, hint: string): false | number[] {",
      "    return match (subject) {",
      "      when { x: Number and let x, y: Number and let y }: [x, y];",
      "      default: false;",
      "    }",
      "  },",
      "};",
      "export function where(p: unknown): string {",
      "  return match (p) {",
      "    when Point(let x, 0): `on the x axis at ${x}`;",
      "    when Point(...let xy): `at ${xy}`;",
      "    when String(let s): `named ${s}`;",
      '    default: "nowhere";',
      "  }",
      "}",
      "",
    ].join("\n"),
  };
  expect(await show(page, { files, entry: "Main.qml" })).toMatchObject({ mounted: true });
  expect(await page.evaluate(() => [
    window.scene.at({ x: 3, y: 0 }),
    window.scene.at({ x: 1, y: 2 }),
    window.scene.at("home"),
    window.scene.at(7),
  ])).toEqual(["on the x axis at 3", "at 1,2", "named home", "nowhere"]);
});

test("an export a module reassigns is read as it is now, by a file and by a module that import it", async ({ page }) => {
  await opened(page);
  const files = {
    "Main.qml": 'import QtQuick\nimport "count.lts" as Count\nimport "tally.ts" as Tally\nItem {\n    function bump() { return Tally.bumped() }\n    function now() { return Count.count }\n}\n',
    "count.lts": "export let count: number = 0;\nexport function inc(): void {\n  count += 1;\n}\n",
    "tally.ts": 'import { count, inc } from "./count.lts";\nexport function bumped(): number {\n  inc();\n  return count;\n}\n',
  };
  expect(await show(page, { files, entry: "Main.qml" })).toMatchObject({ mounted: true });
  expect(await page.evaluate(() => [window.scene.bump(), window.scene.bump(), window.scene.now()])).toEqual([1, 2, 2]);
});

test("modules that import each other run, each with the other's names", async ({ page }) => {
  await opened(page);
  const files = {
    "Main.qml": 'import QtQuick\nimport "even.lts" as Even\nItem {\n    function parities() { return [Even.even(4), Even.even(7)] }\n}\n',
    "even.lts": 'import { odd } from "./odd.lts";\nexport function even(n: number): boolean {\n  return n === 0 ? true : odd(n - 1);\n}\n',
    "odd.lts": 'import { even } from "./even.lts";\nexport function odd(n: number): boolean {\n  return n === 0 ? false : even(n - 1);\n}\n',
  };
  expect(await show(page, { files, entry: "Main.qml" })).toMatchObject({ mounted: true });
  expect(await page.evaluate(() => window.scene.parities())).toEqual([true, false]);
});

test("the new syntax in a .ts module is a diagnostic that names the rename", async ({ page }) => {
  await opened(page);
  const files = {
    "Main.qml": 'import QtQuick\nimport "size.ts" as Size\nItem { property int big: Size.size("big") }\n',
    "size.ts": 'export function size(name: string): number {\n  return match (name) {\n    when "big": 2;\n    default: 1;\n  }\n}\n',
  };
  expect((await show(page, { files, entry: "Main.qml" })).diagnostics).toEqual([
    {
      file: "size.ts",
      line: 2,
      column: 10,
      endLine: 2,
      endColumn: 15,
      message: "`match` is Ljós syntax, which stock TypeScript tools cannot read in a `.ts` file; rename `size.ts` to `size.lts`",
      severity: "error",
      code: "ts-lts-syntax",
    },
  ]);
});

// The type table the compiler carries is what tells it a module's types:
// a table cut below what the page has makes QML that runs stop compiling
// in the page. So each type a module of the page's exports is one the
// compiler knows, named as a value (which every type may be, creatable
// or not). A module is a specifier whose path starts with a capital, as
// modules.js reads the package's exports.
//
// One test per module: what costs is loading the module, which a dev
// server compiles on first asking (a style's controls take seconds cold),
// and fifty of them in one test ran up to its timeout in CI. Loaded side
// by side they contend for the server and take longer still. Each test
// loads one, so its time is bounded and a slow one names its module.
const typed = Object.keys(modules).flatMap((specifier) => {
  const module = specifier.match(/^ljos-web\/([A-Z].*)$/)?.[1]?.replaceAll("/", ".");
  return module ? [{ specifier, module }] : [];
});

// What the runtime gives a module and Qt's module does not, so QML has
// no name for it there either: the type table is right not to know them.
// SwipeDelegateSwipe is the type of a SwipeDelegate's `swipe` group, which
// ljos-ui's table lists from 2dafe70a: QML never names it, only reads
// `swipe.` through a delegate.
const templated = ["AbstractDayOfWeekRow", "AbstractMonthGrid", "AbstractWeekNumberColumn", "HeaderViewDelegate", "SwipeDelegateSwipe"];
const UNKNOWN = {
  // QtQuick.Templates' types, which a style's module carries; QML names
  // them through QtQuick.Templates, which the walk finds known.
  "QtQuick.Controls.Basic": templated,
  "QtQuick.Controls.Fusion": templated,
  "QtQuick.Controls.Material": templated,
  "QtQuick.Controls.Universal": templated,
  // SearchField, which the module brings from Basic's QML, is known since
  // ljos-ui#1062: the table's macOS row follows the Basic the page has.
  "QtQuick.Controls.macOS": templated,
  // This page's stand-in Qt adds them to the module (tests/qt/QtQuick/Layouts).
  "QtQuick.Layouts": ["Flexed", "Rack"],
  // QtQuick3D.Particles3D has none since 2dafe70a: ljos-ui's own table of
  // it names the bases of its directions and shapes, which Qt's does not.
};

// The walk names what it goes through, so a filter that lets nothing
// through fails here, not passes; and each module the list above names
// is one it goes through, so none of it is said of a module no test asks.
plain("the type walk goes through the page's modules", () => {
  const walked = typed.map(({ module }) => module);
  expect(walked).toEqual(
    expect.arrayContaining(["QtQuick", "QtQuick.Layouts", "QtQml", "QtQml.Models", "QtCore", "QtCharts", "QtQuick3D", "Qt.labs.settings", "Ljos.Ui"]),
  );
  expect(walked.length).toBeGreaterThanOrEqual(40);
  expect(walked).toEqual(expect.arrayContaining(Object.keys(UNKNOWN)));
});

for (const { specifier, module } of typed) {
  test(`every type ${module} gives is one QML compiled in the page may name`, async ({ page }) => {
    await opened(page);
    const { names, missing } = await page.evaluate(
      async ({ specifier, module }) => {
        const { modules, translate } = window.compiler;
        const names = Object.keys(await modules[specifier]()).filter((name) => /^[A-Z]/.test(name));
        if (names.length === 0) return { names, missing: [] };
        const files = { "Main.qml": `import QtQuick\nimport ${module}\n\nQtObject { property var types: [${names.join(", ")}] }\n` };
        const made = await translate({ files, entry: "Main.qml" });
        return { names, missing: (made.diagnostics ?? []).map(({ message }) => message) };
      },
      { specifier, module },
    );
    // A module that gives no type has nothing to name; say so where the run is read.
    if (names.length === 0) test.info().annotations.push({ type: "no types", description: module });
    expect(missing).toEqual((UNKNOWN[module] ?? []).map(notDefined));
  });
}

const notDefined = (name) => `\`${name}\` is not defined`;

// `Qt.labs.settings` is QtCore's `Settings` under its old name; the
// table Qt's types are written from had no row of it.
test("Qt.labs.settings' Settings compiles in the page as QtCore's does", async ({ page }) => {
  await opened(page);
  const files = { "Main.qml": 'import QtQuick\nimport Qt.labs.settings\n\nItem {\n    property alias kept: kept\n    Settings { id: kept; category: "reader" }\n}\n' };
  expect(await show(page, { files, entry: "Main.qml" })).toMatchObject({ mounted: true });
  expect(await page.evaluate(() => window.objects.kept.category)).toBe("reader");
});

test("an unknown module is a diagnostic where it is imported", async ({ page }) => {
  await opened(page);
  const files = { "Main.qml": "import QtQuick\nimport No.Such.Module\n\nItem { }\n" };
  const made = await show(page, { files, entry: "Main.qml" });
  expect(made.diagnostics).toEqual([
    { file: "Main.qml", line: 2, column: 1, endLine: 2, endColumn: 22, message: 'module "No.Such.Module" is not installed', severity: "error" },
  ]);
});

test("Qt Quick Controls a page was not built with is a diagnostic naming requests 13 and 36", async ({ page }) => {
  await opened(page);
  const files = { "Main.qml": "import QtQuick\nimport QtQuick.Controls\nItem { Button { } }\n" };
  const made = await show(page, { files, entry: "Main.qml" });
  expect(made.diagnostics).toEqual([
    {
      file: "Main.qml",
      line: 2,
      column: 1,
      endLine: 2,
      endColumn: 24,
      message: expect.stringMatching(/QtQuick\.Controls.*requests 13 and 36/),
      severity: "error",
    },
  ]);
});

test("an aliased module is the directory it names", async ({ page }) => {
  await opened(page);
  const files = {
    "Main.qml": "import QtQuick\nimport App.Media\nItem {\n    property alias player: player\n    Player { id: player }\n}\n",
    "src/media/qmldir": "module App.Media\nPlayer 1.0 Player.qml\n",
    "src/media/Player.qml": 'import QtQuick\nRectangle { width: 30; height: 20; color: "blue" }\n',
  };
  const made = await show(page, { files, entry: "Main.qml", aliases: [{ module: "App.Media", dir: "src/media" }] });
  expect(made).toMatchObject({ mounted: true });
  expect(await rect(page, "player")).toEqual({ x: 0, y: 0, width: 30, height: 20 });
});

// `"compat": "lower"` (docs/LJOS_WEB.md A35): the answer says which files
// the pass kept and why, as `qmlc --compat-report` does, so a page can tell
// a lowered project from one kept whole. A file that makes objects from QML
// text through an object other than `Qt` is kept, and the module of the
// project it uses with it; the same files without that lower whole.
test("a compile under compat lower answers which files the pass kept and why", async ({ page }) => {
  await opened(page);
  const card = 'import QtQuick\nRectangle { objectName: "card"; width: 30; height: 20; color: "blue" }\n';
  const kept = {
    "Main.qml":
      'import QtQuick\nimport Parts\nItem {\n    property alias card: card\n    function copy(q) { return q.createQmlObject("import QtQuick; Item {}", this) }\n    Card { id: card }\n}\n',
    "Parts/qmldir": "module Parts\nCard 1.0 Card.qml\n",
    "Parts/Card.qml": card,
  };
  const made = await page.evaluate((request) => window.compiler.translate(request), { files: kept, entry: "Main.qml", compat: "lower" });
  expect(made.diagnostics).toBeUndefined();
  expect(made.kept.map(({ file }) => file)).toEqual(["Main.qml", "Parts/Card.qml"]);
  for (const { file, cause } of made.kept) expect(cause, file).not.toEqual("");
  const shown = await show(page, { files: kept, entry: "Main.qml", compat: "lower" });
  expect(shown).toMatchObject({ mounted: true });
  expect(shown.kept).toEqual(made.kept);
  expect(await rect(page, "card")).toEqual({ x: 0, y: 0, width: 30, height: 20 });

  const whole = {
    "Main.qml": "import QtQuick\nItem {\n    property alias card: card\n    Card { id: card }\n}\n",
    "Card.qml": card,
  };
  const lowered = await page.evaluate((request) => window.compiler.translate(request), { files: whole, entry: "Main.qml", compat: "lower" });
  expect(lowered.diagnostics).toBeUndefined();
  expect(lowered.kept, "a lowered group is not said").toEqual([]);
  expect(lowered.modules[0].code, "it is compiled from the lowered text").toContain("ljos-web/Ljos/Ui");
  const asWritten = await page.evaluate((request) => window.compiler.translate(request), { files: whole, entry: "Main.qml" });
  expect(asWritten.kept, "keep keeps nothing for a cause").toEqual([]);
  expect(asWritten.modules[0].code).not.toContain("ljos-web/Ljos/Ui");
});

// A `.ljos` entry is Ljós's API already and is compiled as written, but the
// `.qml` files of its project are lowered around it, and the ones the pass
// kept are said: a badge that lowers alone, and a panel that makes objects
// from QML text through an object other than `Qt`, which is kept with the
// module of the project it uses.
test("a .ljos entry has its project's Qt files lowered under compat lower, and says which were kept", async ({ page }) => {
  await opened(page);
  const card = 'import QtQuick\nRectangle { objectName: "card"; width: 30; height: 20; color: "blue" }\n';
  const files = {
    "Main.ljos": "import QtQuick\nItem {\n    Badge { }\n    Panel { }\n}\n",
    "Badge.qml": card,
    "Panel.qml": 'import QtQuick\nimport Parts\nItem {\n    function copy(q) { return q.createQmlObject("import QtQuick; Item {}", this) }\n    Card { }\n}\n',
    "Parts/qmldir": "module Parts\nCard 1.0 Card.qml\n",
    "Parts/Card.qml": card,
  };
  const translated = (compat) => page.evaluate((request) => window.compiler.translate(request), { files, entry: "Main.ljos", ...(compat ? { compat } : {}) });
  const lowered = await translated("lower");
  expect(lowered.diagnostics).toBeUndefined();
  expect(lowered.kept.map(({ file }) => file)).toEqual(["Panel.qml", "Parts/Card.qml"]);
  for (const { file, cause } of lowered.kept) expect(cause, file).not.toEqual("");
  const asWritten = await translated();
  expect(asWritten.kept, "keep keeps nothing for a cause").toEqual([]);
  const code = (answer, file) => answer.modules.find((module) => module.file === file)?.code;
  expect(code(lowered, "Main.ljos"), "the entry is compiled as written").toEqual(code(asWritten, "Main.ljos"));
  expect(code(lowered, "Badge.qml"), "the badge is lowered").toContain("ljos-web/Ljos/Ui");
  expect(code(asWritten, "Badge.qml")).not.toContain("ljos-web/Ljos/Ui");
  expect(code(lowered, "Panel.qml"), "the panel is kept as written").toEqual(code(asWritten, "Panel.qml"));
  expect(await show(page, { files, entry: "Main.ljos", compat: "lower" })).toMatchObject({ mounted: true });
});

test("a second compile reuses the compiler the first loaded", async ({ page }) => {
  const seen = fetched(page);
  await opened(page);
  const files = { "Main.qml": "import QtQuick\nRectangle { width: 10; height: 10 }\n" };
  expect(await show(page, { files, entry: "Main.qml" })).toMatchObject({ mounted: true });
  expect(await show(page, { files: { ...files, "Main.qml": files["Main.qml"].replace("10;", "20;") }, entry: "Main.qml" })).toMatchObject({
    mounted: true,
  });
  expect(await page.evaluate(() => window.scene.width)).toBe(20);
  expect(seen.filter((url) => url.endsWith(".wasm"))).toHaveLength(1);
  expect(seen.filter((url) => url.endsWith("link.js"))).toHaveLength(1);
});

// The scene of mcp.spec.js whose tools have types, a module's among them.
const tooled = () => Object.fromEntries(["mcptyped.ljos", "mcptypes/filter.lts", "mcptypes/shapes.ts"].map((path) => [path, readFileSync(join(scenes, path), "utf8")]));

test("a tool compiled in the page has the schemas of its types, as qmlc writes them", async ({ page }) => {
  const seen = fetched(page);
  await opened(page);
  const made = await page.evaluate((request) => window.compiler.translate(request), { files: tooled(), entry: "mcptyped.ljos" });
  expect(made).toMatchObject({ warnings: [] });
  const [{ code }] = made.modules;
  expect(code).toBe(native("mcptyped.ljos"));
  expect(code).toContain('inputSchema: "{');
  expect(await show(page, { files: tooled(), entry: "mcptyped.ljos" })).toMatchObject({ mounted: true, warnings: [] });
  expect(seen.filter((url) => SCHEMAS.test(url)), "fetched once").toHaveLength(1);
});

test("the compiler that writes schemas is fetched only for a tool whose types write one", async ({ page }) => {
  const seen = fetched(page);
  await opened(page);
  const tool = (members) => `import Ljos.Mcp\nimport Ljos.Ui\nItem { McpTool { name: "row"; ${members}call: (args: { row: number }): number => args.row } }\n`;
  for (const files of [
    { "Main.ljos": "import Ljos.Ui\nItem { property var call: 1 }\n" },
    { "Main.ljos": tool(`inputSchema: '{"type": "object"}'; outputSchema: '{"type": "object"}'; `) },
    { "Main.qml": "import QtQuick\nimport Ljos.Mcp\nItem { McpTool { name: \"row\"; call: args => args.row } }\n" },
  ]) {
    const [entry] = Object.keys(files);
    expect(await show(page, { files, entry }), entry).toMatchObject({ mounted: true, warnings: [] });
  }
  expect(seen.filter((url) => SCHEMAS.test(url))).toEqual([]);
  expect(await show(page, { files: { "Main.ljos": tool("") }, entry: "Main.ljos" })).toMatchObject({ mounted: true, warnings: [] });
  expect(seen.filter((url) => SCHEMAS.test(url))).toHaveLength(1);
});

test.describe("where the compiler that writes schemas does not load", () => {
  // What the browser says of it.
  test.use({ told: [/^Failed to load resource: net::ERR_FAILED/] });

  test("the page runs, and a warning says why its tools have no schemas from their types", async ({ page }) => {
    await page.route(SCHEMAS, (route) => route.abort());
    await opened(page);
    const request = { files: tooled(), entry: "mcptyped.ljos" };
    const made = await show(page, request);
    expect(made.mounted).toBe(true);
    expect(made.warnings).toEqual([
      expect.stringMatching(/^the tools in mcptyped\.ljos have no schemas from their types, only those written by hand: the compiler that writes them did not load: ./),
    ]);
    // The next compile asks for it again.
    await page.unroute(SCHEMAS);
    expect(await show(page, request)).toMatchObject({ mounted: true, warnings: [] });
  });
});

test("what the compiler that writes schemas fails on once it is in use, the first compiles", async ({ page }) => {
  // `window.broken` makes that compiler trap, as a panic in it does.
  await page.addInitScript(() => {
    const { compileStreaming, instantiate } = WebAssembly;
    let full;
    WebAssembly.compileStreaming = async (response) => {
      const module = await compileStreaming(response);
      if (/_schemas\.wasm/.test((await response).url)) full = module;
      return module;
    };
    WebAssembly.instantiate = async (module, ...more) => {
      const made = await instantiate(module, ...more);
      if (module !== full) return made;
      const compile = (...given) => {
        if (window.broken) throw new WebAssembly.RuntimeError("unreachable");
        return made.exports.compile(...given);
      };
      return { exports: { ...made.exports, compile } };
    };
  });
  await opened(page);
  const request = { files: tooled(), entry: "mcptyped.ljos" };
  expect(await show(page, request)).toMatchObject({ mounted: true, warnings: [] });
  await page.evaluate(() => (window.broken = true));
  const plain = { files: { "Main.qml": "import QtQuick\nItem { }\n" }, entry: "Main.qml" };
  expect(await show(page, plain), "a project with no tools").toMatchObject({ mounted: true, warnings: [] });
  const unwritten = [expect.stringMatching(/^the tools in mcptyped\.ljos have no schemas from their types, only those written by hand: the compiler failed: unreachable$/)];
  expect(await show(page, request)).toMatchObject({ mounted: true, warnings: unwritten });
  expect(await page.evaluate((request) => window.compiler.translate(request), request)).toMatchObject({ warnings: unwritten });
  // What neither compiles says what is wrong with it.
  const wrong = await page.evaluate((request) => window.compiler.translate(request), { files: { "Main.qml": "import QtQuick\nItem {\n" }, entry: "Main.qml" });
  expect(wrong.diagnostics[0]).toMatchObject({ file: "Main.qml", line: 3 });
  await page.evaluate(() => (window.broken = false));
  expect(await show(page, request)).toMatchObject({ mounted: true, warnings: [] });
});

// A project whose types are written in Rust, as its `ljostypes.json`
// files describe them (`scenes/dumped`).
const dumped = (more = {}) => {
  const files = Object.fromEntries(
    Object.entries(project())
      .filter(([path]) => path.startsWith("dumped/"))
      .map(([path, text]) => [path.slice("dumped/".length), text]),
  );
  return { ...files, ...more };
};

test("a type the project's dump describes stands in, compiled in the page", async ({ page }) => {
  await opened(page);
  expect(await show(page, { files: dumped(), entry: "Main.qml" })).toMatchObject({ mounted: true });
  expect(await page.evaluate(() => window.scene.read())).toEqual(["Volume 3", 3, "", 1, undefined, []]);
  await page.evaluate(() => {
    window.scene.give(7);
    window.flush();
  });
  expect(await page.evaluate(() => window.scene.read()[0])).toBe("Volume 7");
});

test("a type the page has a face of is that face, compiled in the page", async ({ page }) => {
  await opened(page);
  const made = await page.evaluate((files) => window.show({ files, entry: "Main.qml", faces: window.faces }), dumped());
  expect(made).toMatchObject({ mounted: true });
  expect(await page.evaluate(() => window.scene.read())).toEqual(["Volume 3", 3, "faced", 1, "sought 2", []]);
  await page.evaluate(() => {
    window.scene.give(7);
    window.flush();
  });
  expect(await page.evaluate(() => window.scene.read()[0])).toBe("Volume 7");
});

test("a compiler made with faces links them in every compile", async ({ page }) => {
  await opened(page);
  const made = await page.evaluate(
    (files) => window.show({ files, entry: "Main.qml" }, window.compiler.createCompiler({ faces: window.faces })),
    dumped(),
  );
  expect(made).toMatchObject({ mounted: true });
  expect(await page.evaluate(() => window.scene.read()[2])).toBe("faced");
});

test("the dumps of a project run as one, compiled in the page", async ({ page }) => {
  await opened(page);
  expect(await show(page, { files: dumped(), entry: "Both.qml" })).toMatchObject({ mounted: true });
  expect(await page.evaluate(() => window.scene.read())).toBe("Volume 4, level 9, its volume 2");
});

test("a dump that does not read is a diagnostic naming it", async ({ page }) => {
  await opened(page);
  const made = await show(page, { files: dumped({ "native/ljostypes.json": '{"format": 2, "modules": [\n' }), entry: "Main.qml" });
  expect(made.diagnostics).toEqual([
    { file: "native/ljostypes.json", line: 2, column: 1, endLine: 2, endColumn: 1, message: "EOF while parsing a list", severity: "error" },
  ]);
});

test("the dumps a compile is given are the ones it reads", async ({ page }) => {
  await opened(page);
  const files = dumped();
  const one = { ...files, "rust/player.json": files["native/ljostypes.json"] };
  delete one["native/ljostypes.json"];
  delete one["sensors/ljostypes.json"];
  expect(await show(page, { files: one, entry: "Main.qml", types: ["rust/player.json"] })).toMatchObject({ mounted: true });
  const none = await show(page, { files, entry: "Main.qml", types: [] });
  expect(none.diagnostics).toEqual([
    { file: "Main.qml", line: 2, column: 1, endLine: 2, endColumn: 17, message: 'module "App.Media" is not installed', severity: "error" },
  ]);
});
