// A QML file that both QML and something else import (`fixtures/entry`): a
// script's import of it is an entry, given the page's theme and what a
// dropped shell is compiled against, and QML's is not. Which of the two the
// bundler comes to first is chance, so nothing may go by it.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { build, createServer } from "vite";
import qml from "../vite.js";
import { design, fixtures, qmlc } from "./bundle.js";
import { expect, serve, test } from "./served.js";

const root = join(fixtures, "entry");
const THEMED = "rgb(11, 61, 145)";
const LIVE = { liveShell: { site: "entry" } };

// Has the imports of `name` that `later` says of their importer wait until
// the file has been compiled for another import of it. `held` are the
// importers that waited.
function holding(name, later) {
  let compiled;
  const read = new Promise((resolve) => (compiled = resolve));
  const held = [];
  return {
    name: "test:holding",
    enforce: "pre",
    held,
    async resolveId(source, importer) {
      if (!importer || basename(source.split("?")[0]) !== name || !later(importer)) return null;
      held.push(importer);
      await read;
      return null;
    },
    transform(_, id) {
      if (!id.startsWith("\0") && basename(id.split("?")[0]) === name) compiled();
      return null;
    },
  };
}

const plugin = (options) => qml({ qmlc, args: ["--with", design], ...options });

// Every file of the build of `input`, by its name, with the imports of
// `name` that `later` says held back.
async function files(input, name, later, options, out) {
  const order = holding(name, later);
  const { output } = await build({
    configFile: false,
    root,
    logLevel: "silent",
    plugins: [order, plugin(options)],
    build: { write: Boolean(out), outDir: out, target: "esnext", rollupOptions: { input: join(root, input) } },
  });
  expect(order.held.length, "imports held back").toBeGreaterThan(0);
  return Object.fromEntries(output.map((file) => [file.fileName, String(file.code ?? file.source)]).sort(([a], [b]) => (a < b ? -1 : 1)));
}

const byScript = (importer) => importer.endsWith(".js");
const byQml = (importer) => importer.endsWith("Main.qml");

for (const [says, options] of [
  ["its theme", {}],
  ["what a dropped shell may use of it", LIVE],
]) {
  test(`a file QML and a script import is built the same whichever import comes first, with ${says}`, async () => {
    const [qmlFirst, scriptFirst] = await Promise.all([files("index.html", "Panel.qml", byScript, options), files("index.html", "Panel.qml", byQml, options)]);
    expect(Object.keys(qmlFirst)).toEqual(Object.keys(scriptFirst));
    expect(qmlFirst).toEqual(scriptFirst);
  });
}

test("a file QML and a module the plugin writes import is built the same whichever import comes first, and is no entry", async () => {
  const bySession = (importer) => importer.endsWith("InspectorSession.qml");
  const [sessionLater, sessionFirst] = await Promise.all([files("observed.js", "Inspector.qml", bySession), files("observed.js", "Inspector.qml", (importer) => !bySession(importer))]);
  expect(Object.keys(sessionLater)).toEqual(Object.keys(sessionFirst));
  expect(sessionLater).toEqual(sessionFirst);
  // Its importers are QML's: nothing gives it the theme beside the script.
  expect(Object.values(sessionLater).join("\n")).not.toContain("#0b3d91");
});

// What the page at `address` is given: the colour its panel is drawn in, and
// the site a shell dropped on it is of.
async function given(page, address) {
  await page.goto(address);
  const color = await page.getByText("panel").evaluate((text) => getComputedStyle(text).color, undefined, { timeout: 60_000 });
  return { color, site: await page.evaluate(() => window.shown.$live?.site) };
}

test("a script's import that comes after QML's has the page's theme and its live shell, built", async ({ page }) => {
  const stage = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-entry-"));
  let server;
  try {
    await files("index.html", "Panel.qml", byScript, LIVE, join(stage, "dist"));
    server = await serve(join(stage, "dist"));
    expect(await given(page, `${server.origin}/?panel`)).toEqual({ color: THEMED, site: "entry" });
    expect(await given(page, `${server.origin}/?main`)).toEqual({ color: THEMED, site: "entry" });
  } finally {
    await server?.stop();
    rmSync(stage, { recursive: true, force: true });
  }
});

test("a script's import that comes after QML's has the page's theme and its live shell, in a dev server", async ({ page }) => {
  const stage = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-entry-"));
  let server;
  try {
    server = await createServer({
      configFile: false,
      root,
      cacheDir: join(stage, "cache"),
      logLevel: "error",
      plugins: [plugin(LIVE)],
      server: { host: "127.0.0.1", port: 0, watch: null },
      // With no scan of the scripts before the first page, as when the
      // cache is there from an earlier start: the scan would come to the
      // script's import first.
      optimizeDeps: { noDiscovery: true },
    });
    await server.listen();
    // The page that has the panel in its QML is the first the server makes.
    const address = server.resolvedUrls.local[0];
    expect(await given(page, `${address}?main`)).toEqual({ color: THEMED, site: "entry" });
    expect(await given(page, `${address}?panel`)).toEqual({ color: THEMED, site: "entry" });
  } finally {
    await server?.close();
    rmSync(stage, { recursive: true, force: true });
  }
});

test("a file asked of a dev server by its address is its own module, with the page's theme", async () => {
  const stage = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-entry-"));
  const server = await createServer({
    configFile: false,
    root,
    cacheDir: join(stage, "cache"),
    logLevel: "silent",
    plugins: [plugin()],
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const { code } = await server.transformRequest("/Panel.qml");
    expect(code).toContain("function Panel(");
    expect(code).toContain("Panel.$theme = ");
  } finally {
    await server.close();
    rmSync(stage, { recursive: true, force: true });
  }
});

const runtime = join(import.meta.dirname, "..");

function write(dir, files) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
}

// A page mounts an entry. A save replaces what is mounted with the file's
// own module, which its entry has no part in.
test("a save of an entry is refused as the entry is, and what replaces it has its theme and its blocks", async ({ page }) => {
  const stage = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-entry-"));
  const app = join(stage, "app");
  const shop = (...blocks) => `module Shop\n${blocks.map((name) => `# block ${name} 1.0 ${name}.qml Shop "Holds"\n${name} 1.0 ${name}.qml\n`).join("")}`;
  const main = (says, more = "") => `import QtQuick\nimport Ljos.Design\nimport Shop\n\nItem {\n    Basket {}\n    ${more}\n    Text { objectName: "says"; color: Colors.text; text: "${says}" }\n}\n`;
  const theme = '{"Colors": {"text": {"light": "#0b3d91"}}}';
  write(app, {
    "index.html": '<!doctype html><div id="page"></div><script type="module" src="/main.js"></script>',
    "main.js": 'import { mount } from "ljos-web/object";\nimport Main from "./Main.qml";\nwindow.handle = mount(Main, document.getElementById("page"));\nwindow.first = Main;\n',
    "Main.qml": main("one"),
    "theme.json": theme,
    "Shop/qmldir": shop("Basket"),
    "Shop/Basket.qml": "import QtQuick\nItem {}\n",
    "Shop/Crate.qml": "import QtQuick\nItem {}\n",
  });
  let server;
  try {
    server = await createServer({
      configFile: false,
      root: app,
      cacheDir: join(stage, "cache"),
      logLevel: "silent",
      plugins: [plugin({ root: app, ...LIVE })],
      resolve: { alias: { "ljos-web/object": join(runtime, "object.ts") } },
      server: { host: "127.0.0.1", port: 0, watch: null },
      optimizeDeps: { noDiscovery: true },
    });
    await server.listen();
    const save = (files) => {
      write(app, files);
      server.watcher.emit("change", join(app, "Main.qml"));
    };
    const refusal = page.locator("vite-error-overlay");
    const blocks = (of) => page.evaluate((of) => (of === "first" ? window.first : window.handle.Component).$live?.blocks.map(({ name }) => name), of);
    const says = page.getByText(/^(one|two|three|four|five)$/);
    await page.goto(server.resolvedUrls.local[0]);
    await expect(says).toHaveText("one", { timeout: 60_000 });

    save({ "Main.qml": main("two"), "theme.json": '{"Colours": {}}' });
    await expect(refusal).toContainText("theme.json");
    await expect(says).toHaveText("one");

    save({ "Main.qml": main("three"), "theme.json": theme });
    await expect(says).toHaveText("three");
    await expect(says).toHaveCSS("color", THEMED);
    expect(await blocks()).toEqual(["Basket"]);

    // `Lost.qml` is not there, which only what asks for the blocks reads.
    save({ "Main.qml": main("four"), "Shop/qmldir": `${shop("Basket")}# block Lost 1.0 Lost.qml Shop "Holds"\n` });
    await expect(refusal).toContainText("Lost.qml");
    await expect(says).toHaveText("three");

    save({ "Main.qml": main("five", "Crate {}"), "Shop/qmldir": shop("Basket", "Crate") });
    await expect(says).toHaveText("five");
    expect(await blocks()).toEqual(["Basket", "Crate"]);
    await page.reload();
    await expect(says).toHaveText("five");
    expect(await blocks("first")).toEqual(["Basket", "Crate"]);
  } finally {
    await server?.close();
    rmSync(stage, { recursive: true, force: true });
  }
});

// The names of the modules the plugin writes have paths in them, and Vite
// serves whatever file a module it made imports.
test("a dev server makes none of the plugin's modules that no import of the page came to", async () => {
  const stage = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-entry-"));
  const app = join(stage, "app");
  const out = join(stage, "out");
  write(app, { "index.html": '<script type="module" src="/main.js"></script>', "main.js": 'import "./Main.qml";\n', "Main.qml": "import QtQuick\nItem {}\n" });
  const QML = 'import QtQuick\nItem { objectName: "secret" }\n';
  write(out, { "Main.qml": QML, "theme.json": '{"Colors": {"text": {"light": "#0b3d91"}}}', "note.txt": "secret", "Mod/qmldir": "module Mod\nPart 1.0 Part.qml\n", "Mod/Part.qml": QML, "Look/Button.qml": QML });
  const server = await createServer({
    configFile: false,
    root: app,
    cacheDir: join(stage, "cache"),
    logLevel: "silent",
    plugins: [plugin()],
    server: { host: "127.0.0.1", port: 0, watch: null, fs: { allow: [app, runtime] } },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    await server.listen();
    const [local] = server.resolvedUrls.local;
    const ask = async (path) => {
      const answer = await fetch(new URL(path, local));
      return { status: answer.status, text: await answer.text() };
    };
    const named = (id) => `/@id/${id.replaceAll("\0", "__x00__")}${id.includes("?") ? "&" : "?"}import`;
    for (const id of [
      `\0ljos-web-entry:${out}/Main.qml`,
      `\0ljos-web-whole:${out}/note.txt?raw`,
      `\0ljos-web-page:${out}\x000`,
      `\0ljos-web-offer:${out}\x000`,
      `\0ljos-web:QtQuick/Controls?style=${out}/Look`,
    ]) {
      const { status, text } = await ask(named(id));
      expect(status, id).toBe(500);
      expect(text).toContain("is not served: no import of the page came to it");
      expect(text).not.toContain("secret");
    }
    const { status, text } = await ask(`/@fs${join(runtime, "controls/QtQuick/Controls/Material/Button.qml")}?for=${out}/Look&import`);
    expect(status).toBe(500);
    expect(text).toContain("is not served");
    for (const file of ["Main.qml", "note.txt", "Mod/Part.qml", "Look/Button.qml"]) expect((await ask(`/@fs${out}/${file}?raw&import`)).status, file).toBe(403);

    // The page's own are, once the script that imports them has been.
    const [, own] = /import "([^"]+)"/.exec((await ask("/main.js")).text);
    expect(own).toContain("ljos-web-entry:");
    expect(await ask(own)).toMatchObject({ status: 200, text: expect.stringContaining("$$entry.$theme") });
  } finally {
    await server.close();
    rmSync(stage, { recursive: true, force: true });
  }
});
