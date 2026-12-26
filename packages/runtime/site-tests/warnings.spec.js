// What the compiler warns of in a project's files (an animation given to a
// signal handler, which Qt runs and warns of; a file another of its name
// leaves out) is said by the build that compiles them, with the place, once.
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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

// A directory a project may be in, whose name has what the plugin names a
// lookup of a file's blocks by.
const NAMED_AS_A_LOOKUP = "app--shell demo";

test("a build does not say again what it said of a file whose path has what names a lookup", async () => {
  const stage = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-warnings-"));
  const root = join(stage, NAMED_AS_A_LOOKUP);
  const none = join(stage, "no-qt");
  mkdirSync(root);
  mkdirSync(none);
  writeFileSync(join(root, "Panel.qml"), PANEL);
  const warned = new Map();
  const warnings = [];
  const said = async () => {
    await build({
      configFile: false,
      root,
      logLevel: "silent",
      plugins: [qml({ qmlc, qt: [none], warned })],
      build: { write: false, target: "esnext", lib: { entry: join(root, "Panel.qml"), formats: ["es"], fileName: "page" }, rollupOptions: { onwarn: (warning) => warnings.push(warning.message) } },
    });
    return warnings.filter((message) => message.includes(SAID)).length;
  };
  try {
    expect(await test.step("build it", said, { timeout: BUILD }), warnings.join("\n")).toBe(1);
    expect(await test.step("build it again, sharing what was said", said, { timeout: BUILD }), "what was said is not said again").toBe(1);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
});

// A dev server of the files of a directory `name`, with what it warned of
// and which files it was told are deleted.
async function serve(name, files, options = {}) {
  const stage = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-warnings-"));
  const root = join(stage, name);
  const none = join(stage, "no-qt");
  mkdirSync(root);
  mkdirSync(none);
  for (const [file, text] of Object.entries(files)) writeFileSync(join(root, file), text);
  const warnings = [];
  const deleted = [];
  const customLogger = createLogger("silent");
  customLogger.warn = (message) => warnings.push(message);
  const told = { name: "told", watchChange: (id, { event }) => void (event === "delete" && deleted.push(id)) };
  const server = await createServer({
    configFile: false,
    root,
    customLogger,
    appType: "custom",
    server: { middlewareMode: true, ws: false },
    optimizeDeps: { noDiscovery: true },
    plugins: [qml({ qmlc: options.compiler?.(stage) ?? qmlc, qt: [none], ...options.plugin }), told],
  });
  return {
    stage,
    root,
    server,
    deleted,
    said: (what = SAID) => warnings.filter((message) => message.includes(what)).length,
    async close() {
      await server.close();
      rmSync(stage, { recursive: true, force: true });
    },
  };
}

for (const name of ["app", NAMED_AS_A_LOOKUP]) {
  test(`a dev server says again what the compiler warns of in a file that was taken away and is back (${name})`, async () => {
    const warned = new Map();
    const { root, server, said, close } = await serve(name, { "Panel.qml": PANEL }, { plugin: { warned } });
    const file = join(root, "Panel.qml");
    try {
      await server.transformRequest("/Panel.qml");
      expect(said()).toBe(1);
      rmSync(file);
      await expect.poll(() => warned.size, "what was said of it is let go of").toBe(0);
      writeFileSync(file, PANEL);
      await expect.poll(async () => (await server.transformRequest("/Panel.qml").catch(() => null), said())).toBe(2);
    } finally {
      await close();
    }
  });
}

// The compiler, whose first answer about a QML file waits until the file
// `go` is there: it has read the file by the time `read` is.
const held = (stage) => {
  const compiler = join(stage, "qmlc");
  const at = (name) => `'${join(stage, name)}'`;
  writeFileSync(
    compiler,
    `#!/bin/sh
for last; do :; done
case "$last" in
  *.qml) [ -e ${at("go")} ] && exec '${qmlc}' "$@";;
  *) exec '${qmlc}' "$@";;
esac
'${qmlc}' "$@" > ${at("out")} 2> ${at("err")}
code=$?
: > ${at("read")}
i=0
while [ ! -e ${at("go")} ] && [ $i -lt 600 ]; do sleep 0.05; i=$((i+1)); done
cat ${at("out")}
cat ${at("err")} >&2
exit $code
`,
    { mode: 0o755 },
  );
  return compiler;
};

// A lookup of a file's blocks warns of the files left out for others, and
// not of what is in the file.
for (const [what, text, saying, asked] of [
  ["a compile", PANEL, SAID, async () => "/Panel.qml"],
  [
    "a lookup of its blocks",
    "import QtQuick\n\nItem {\n    Badge { }\n}\n",
    "Badge.qml is left out",
    async (server) => (await server.transformRequest("/main.js")).code.match(/"(\/@id\/__x00__ljos-web-entry[^"]*)"/)[1],
  ],
]) {
  test(`${what} under way as its file was taken away does not keep what is said of the file once it is back`, async () => {
    const files = {
      "Panel.qml": text,
      "Badge.qml": "import QtQuick\n\nItem { }\n",
      "Badge.ljos": "import Ljos.Ui\n\nItem { }\n",
      "main.js": 'import Panel from "./Panel.qml";\nwindow.panel = Panel;\n',
    };
    const { stage, root, server, deleted, said, close } = await serve("app", files, { compiler: held, plugin: { liveShell: true } });
    const file = join(root, "Panel.qml");
    try {
      const url = await asked(server);
      const before = server.transformRequest(url).catch(() => null);
      await expect.poll(() => existsSync(join(stage, "read")), "the compiler has read the file").toBe(true);
      rmSync(file);
      await expect.poll(() => deleted, "the server is told that it is gone").toContain(file);
      writeFileSync(join(stage, "go"), "");
      await before;
      const earlier = said(saying);
      writeFileSync(file, text);
      await expect.poll(async () => (await server.transformRequest("/Panel.qml").catch(() => null), said(saying)), "the file that is back is warned of").toBe(earlier + 1);
    } finally {
      writeFileSync(join(stage, "go"), "");
      await close();
    }
  });
}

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
