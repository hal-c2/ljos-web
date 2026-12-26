// What the compiler warns of in a project's files (an animation given to a
// signal handler, which Qt runs and warns of; a file another of its name
// leaves out) is said by the build that compiles them, with the place, once.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, createLogger, createServer } from "vite";
import { buildSite } from "../site.js";
import qml from "../vite.js";
import { bundle, manifest, compilerFile as qmlc } from "./bundle.js";
import { expect, test } from "./served.js";

const BUILD = 60_000;

const PANEL = `import QtQuick

Item {
    id: panel
    signal go
    onGo: NumberAnimation { id: slide; target: panel; property: "x"; to: 9 }
}
`;
const SCRIPT = `import QtQuick

Item {
    id: panel
    signal go
    onGo: slide.start()
    NumberAnimation { id: slide; target: panel; property: "x"; to: 9 }
}
`;
const SHELL = `import QtQuick

Item {
    Panel { }
    Panel { }
    Badge { }
}
`;
const SAID = "Panel.qml:6:11: an object given to a signal handler is deprecated: write the NumberAnimation outside `onGo` with an id, and start it here (`onGo: slide.start()`)";

test("the Vite plugin says what the compiler warns of, once and where", async () => {
  const stage = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-warnings-"));
  const root = join(stage, "app");
  const none = join(stage, "no-qt");
  mkdirSync(root);
  mkdirSync(none);
  const files = { "Shell.qml": SHELL, "Panel.qml": PANEL, "Badge.qml": "import QtQuick\n\nItem { }\n", "Badge.ljos": "import Ljos.Ui\n\nItem { }\n" };
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name), text);
  const warned = new Map();
  const said = (title) =>
    test.step(
      title,
      async () => {
        const warnings = [];
        await build({
          configFile: false,
          root,
          logLevel: "silent",
          plugins: [qml({ qmlc, qt: [none], warned })],
          build: {
            outDir: join(stage, "dist"),
            emptyOutDir: true,
            target: "esnext",
            lib: { entry: join(root, "Shell.qml"), formats: ["es"], fileName: "page" },
            rollupOptions: { onwarn: (warning) => warnings.push(warning.message) },
          },
        });
        expect(warnings.join("\n"), "files are named from the root").not.toContain(stage);
        return warnings.filter((message) => /Panel|Badge/.test(message));
      },
      { timeout: BUILD },
    );
  try {
    const first = await said("build it");
    expect(first.filter((message) => message.includes(SAID)), `the animation is said:\n${first.join("\n")}`).toHaveLength(1);
    expect(first.filter((message) => message.includes("Badge.qml is left out")), `the file left out is said:\n${first.join("\n")}`).toHaveLength(1);
    expect(first, "and nothing else").toHaveLength(2);
    expect(await said("build it again, sharing what was said"), "what was said is not said again").toEqual([]);
    // Said again where it was put right and is written once more.
    writeFileSync(join(root, "Panel.qml"), SCRIPT);
    expect(await said("build it put right")).toEqual([]);
    writeFileSync(join(root, "Panel.qml"), PANEL);
    const back = await said("build it as it was");
    expect(back).toHaveLength(1);
    expect(back[0]).toContain(SAID);
    // And where nothing used the file for a build, which left it as it is.
    writeFileSync(join(root, "Shell.qml"), SHELL.replaceAll("    Panel { }\n", ""));
    expect(await said("build it without the panel")).toEqual([]);
    writeFileSync(join(root, "Shell.qml"), SHELL);
    const used = await said("build it with the panel again");
    expect(used).toHaveLength(1);
    expect(used[0]).toContain(SAID);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
});

test("a dev server says again what the compiler warns of in a file that was taken away and is back", async () => {
  const stage = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-warnings-"));
  const root = join(stage, "app");
  const none = join(stage, "no-qt");
  mkdirSync(root);
  mkdirSync(none);
  const file = join(root, "Panel.qml");
  writeFileSync(file, PANEL);
  const warnings = [];
  const customLogger = createLogger("silent");
  customLogger.warn = (message) => warnings.push(message);
  const warned = new Map();
  const said = () => warnings.filter((message) => message.includes(SAID)).length;
  const server = await createServer({ configFile: false, root, customLogger, appType: "custom", server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true }, plugins: [qml({ qmlc, qt: [none], warned })] });
  try {
    await server.transformRequest("/Panel.qml");
    expect(said(), warnings.join("\n")).toBe(1);
    rmSync(file);
    await expect.poll(() => warned.size, "what was said of it is let go of").toBe(0);
    writeFileSync(file, PANEL);
    await expect.poll(async () => (await server.transformRequest("/Panel.qml").catch(() => null), said())).toBe(2);
  } finally {
    await server.close();
    rmSync(stage, { recursive: true, force: true });
  }
});

test("a page with a live shell says once what the lookup of its blocks and its compile both warn of", async () => {
  const stage = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-warnings-"));
  const root = join(stage, "app");
  const none = join(stage, "no-qt");
  mkdirSync(root);
  mkdirSync(none);
  const files = {
    "index.html": '<!doctype html><script type="module" src="/main.js"></script>',
    "main.js": 'import Shell from "./Shell.qml";\nwindow.shell = Shell;\n',
    "Shell.qml": "import QtQuick\n\nItem {\n    Badge { }\n}\n",
    "Badge.qml": "import QtQuick\n\nItem { }\n",
    "Badge.ljos": "import Ljos.Ui\n\nItem { }\n",
  };
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name), text);
  const warned = new Map();
  const warnings = [];
  const live = () =>
    build({
      configFile: false,
      root,
      logLevel: "silent",
      plugins: [qml({ qmlc, qt: [none], warned, liveShell: true })],
      build: { outDir: join(stage, "dist"), emptyOutDir: true, target: "esnext", chunkSizeWarningLimit: 4000, rolldownOptions: { onLog: (level, log) => level === "warn" && warnings.push(log.message) } },
      worker: { format: "es" },
    });
  try {
    await test.step("build it", live, { timeout: BUILD });
    const said = warnings.filter((message) => message.includes("is left out"));
    expect(said, warnings.join("\n")).toHaveLength(1);
    expect(said[0], "the file is named from the root").not.toContain(stage);
    await test.step("build it again, sharing what was said", live, { timeout: BUILD });
    expect(warnings.filter((message) => message.includes("is left out"))).toHaveLength(1);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
});

test("a site built with its pages prerendered says it once between its builds", async () => {
  const made = bundle("prerender", (dir, written) => {
    writeFileSync(join(dir, "Panel.qml"), PANEL);
    writeFileSync(join(dir, "Shell.qml"), SHELL.replace("    Badge { }\n", ""));
    Object.assign(written, manifest(dir));
  });
  const logged = [];
  const warn = console.warn;
  console.warn = (...said) => logged.push(said.join(" "));
  try {
    await test.step("build it", () => buildSite({ dir: made.dir, out: made.out, qmlc, prerender: true }), { timeout: BUILD });
  } finally {
    console.warn = warn;
    made.remove();
  }
  const place = SAID.slice(SAID.indexOf(":"));
  expect(logged.filter((line) => line.includes(`Panel.qml${place}`)), logged.join("\n")).toHaveLength(1);
});
