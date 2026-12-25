// A QML file that both QML and something else import (`fixtures/entry`): a
// script's import of it is an entry, given the page's theme and what a
// dropped shell is compiled against, and QML's is not. Which of the two the
// bundler comes to first is chance, so nothing may go by it.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { build, createServer } from "vite";
import qml from "../vite.js";
import { design, fixtures, qmlc } from "./bundle.js";
import { expect, serve, test } from "./served.js";

const root = join(fixtures, "entry");
const THEMED = "rgb(11, 61, 145)";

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
  ["what a dropped shell may use of it", { liveShell: { site: "entry" } }],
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

// The colour the panel is drawn in at `address`.
async function colour(page, address) {
  await page.goto(address);
  return page.getByText("panel").evaluate((text) => getComputedStyle(text).color, undefined, { timeout: 60_000 });
}

test("a script's import that comes after QML's has the page's theme, built", async ({ page }) => {
  const stage = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-entry-"));
  let server;
  try {
    await files("index.html", "Panel.qml", byScript, {}, join(stage, "dist"));
    server = await serve(join(stage, "dist"));
    expect(await colour(page, `${server.origin}/?panel`)).toBe(THEMED);
    expect(await colour(page, `${server.origin}/?main`)).toBe(THEMED);
  } finally {
    await server?.stop();
    rmSync(stage, { recursive: true, force: true });
  }
});

test("a script's import that comes after QML's has the page's theme, in a dev server", async ({ page }) => {
  const stage = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-entry-"));
  let server;
  try {
    server = await createServer({
      configFile: false,
      root,
      cacheDir: join(stage, "cache"),
      logLevel: "error",
      plugins: [plugin()],
      server: { host: "127.0.0.1", port: 0, watch: null },
      // With no scan of the scripts before the first page, as when the
      // cache is there from an earlier start: the scan would come to the
      // script's import first.
      optimizeDeps: { noDiscovery: true },
    });
    await server.listen();
    // The page that has the panel in its QML is the first the server makes.
    const address = server.resolvedUrls.local[0];
    expect(await colour(page, `${address}?main`)).toBe(THEMED);
    expect(await colour(page, `${address}?panel`)).toBe(THEMED);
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
