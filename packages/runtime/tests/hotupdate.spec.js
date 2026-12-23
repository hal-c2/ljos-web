// A dev server's QML that Qt's modules hold (a root `qt` names, or Ljós's own
// `controls/`) is compiled once, whichever programs come to it. A save is
// taken in: the saved file, the ones beside it and those that import them
// are compiled again, and the rest of what is kept is kept.
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { expect, test } from "@playwright/test";
import { createServer } from "vite";
import qml, { isComponentFile } from "../vite.js";

const qmlc = process.env.QMLC ?? join(import.meta.dirname, "../../../target/debug/qmlc");

// A Qt root whose `Mine.Shapes` has `Box` written as `box` names
// (`Box.qml`, or `Box.ljos` in Ljós's API: ljos-ui's docs/DIALECT.md
// §4.23), saved: Box, what is beside it and what imports it are compiled
// again, and nothing else.
async function savedAgain(box) {
  const dir = mkdtempSync(join(tmpdir(), "ljos-web-hot-"));
  const own = join(dir, "own");
  const boxText = box.endsWith(".ljos") ? "import Ljos.Ui\n\nItem { width: 1234 }\n" : "import QtQuick\n\nItem { width: 1234 }\n";
  const files = {
    "Mine/Shapes/qmldir": `module Mine.Shapes\nBox 1.0 ${box}\nFrame 1.0 Frame.qml\n`,
    [`Mine/Shapes/${box}`]: boxText,
    "Mine/Shapes/Frame.qml": "import QtQuick\n\nItem { height: 5 }\n",
    "Mine/Use/qmldir": "module Mine.Use\nUse 1.0 Use.qml\n",
    "Mine/Use/Use.qml": "import QtQuick\nimport Mine.Shapes\n\nBox {}\n",
    "Mine/Far/qmldir": "module Mine.Far\nFar 1.0 Far.qml\n",
    "Mine/Far/Far.qml": "import QtQuick\n\nItem { width: 7 }\n",
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(own, path)), { recursive: true });
    writeFileSync(join(own, path), text);
  }
  // The compiler, saying which file each run of it compiles (it is asked
  // about modules too, which is no compile).
  const log = join(dir, "compiled.log");
  const counting = join(dir, "qmlc");
  writeFileSync(counting, `#!/bin/sh\nfor last; do :; done\ncase "$last" in *.qml|*.ljos) echo "\${last##*/}" >> "${log}";; esac\nexec "${qmlc}" "$@"\n`);
  chmodSync(counting, 0o755);
  const runs = () => readFileSync(log, "utf8").trim().split("\n");
  let told;
  const hot = new Promise((resolve) => (told = resolve));
  const server = await createServer({
    configFile: false,
    root: dir,
    logLevel: "silent",
    server: { middlewareMode: true, ws: false, watch: null },
    plugins: [
      qml({ qmlc: counting, qt: [join(import.meta.dirname, "qt"), own], styles: "qt" }),
      // Runs after the plugin's own `hotUpdate`, on the same save.
      { name: "told", hotUpdate() { if (this.environment.name === "client") told(); } },
    ],
  });
  try {
    const client = (name) => server.environments.client.transformRequest(`/own/Mine/${name}`);
    const ssr = (name) => server.environments.ssr.transformRequest(`/own/Mine/${name}`);
    const all = [`Shapes/${box}`, "Shapes/Frame.qml", "Use/Use.qml", "Far/Far.qml"];
    for (const name of all) await client(name);
    expect(runs()).toEqual([box, "Frame.qml", "Use.qml", "Far.qml"]);

    const saved = join(own, `Mine/Shapes/${box}`);
    writeFileSync(saved, boxText.replace("1234", "5678"));
    server.watcher.emit("change", saved);
    await hot;

    expect((await client(`Shapes/${box}`)).code).toContain("5678");
    for (const name of ["Shapes/Frame.qml", "Use/Use.qml"]) await client(name);
    // Another environment asks for them all: what the save touched is
    // compiled again, once, and the rest is what was kept.
    for (const name of all) await ssr(name);
    expect(runs().slice(4).sort()).toEqual([box, "Frame.qml", "Use.qml"].sort());
    expect((await ssr(`Shapes/${box}`)).code).toContain("5678");
  } finally {
    await server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a saved QML file of a Qt root is compiled again, with what is beside it and what imports it, and nothing else", async () => {
  await savedAgain("Box.qml");
});

test("a saved `.ljos` file of a Qt root is compiled again, with what is beside it and what imports it, and nothing else", async () => {
  await savedAgain("Box.ljos");
});

// #409: `ljos check` keeps its types in a `.ljos/` directory beside the
// modules it reads. A directory is no component: a dev server that watched
// it as one took it for an import the page could not resolve.
test("the .ljos directory beside a component is no component of it", async () => {
  expect(isComponentFile(".ljos")).toBe(false);
  expect(isComponentFile("own/.ljos")).toBe(false);
  expect(isComponentFile("A.ljos")).toBe(true);
  expect(isComponentFile("own/A.qml")).toBe(true);
  const dir = mkdtempSync(join(tmpdir(), "ljos-web-checked-"));
  const files = {
    "own/A.ljos": 'import Ljos.Ui\nimport * as B from "./b.lts"\n\nItem { width: B.size() }\n',
    "own/b.lts": "export function size(): number { return 12 }\n",
    "own/.ljos/.gitignore": "*\n",
    "own/.ljos/types/b.d.lts.ts": "export declare function size(): number;\n",
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  const server = await createServer({
    configFile: false,
    root: dir,
    logLevel: "silent",
    server: { middlewareMode: true, ws: false, watch: null },
    plugins: [qml({ qmlc, qt: [join(import.meta.dirname, "qt")], styles: "qt" })],
  });
  try {
    // What failed was the import analysis of the dev server's client.
    const { code } = await server.environments.client.transformRequest("/own/A.ljos");
    expect(code).toContain("b.lts");
  } finally {
    await server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

// The schemas of an McpTool are the types of its `call`, which may be a
// module's that the compiled page imports nothing of. `own/filter.lts` is
// one, with a type of `own/kind.ts`; `own/other.ts` types nothing of the
// tool, and is imported by another component.
const TYPED = {
  "own/A.ljos":
    'import Ljos.Mcp\nimport Ljos.Ui\nimport type * as Types from "./filter.lts"\n\nItem {\n    McpTool { name: "find"; description: "Finds."; call: (args: Types.Filter): void => {} }\n}\n',
  "own/B.ljos": 'import Ljos.Ui\nimport * as Other from "./other.ts"\n\nItem { width: Other.size() }\n',
  "own/filter.lts": 'import type { Kind } from "./kind.ts"\n\nexport type Filter = { kind: Kind; most: number }\n',
  "own/kind.ts": 'export type Kind = "dot" | "dash";\n',
  "own/other.ts": "export function size(): number { return 12 }\n",
};

// The code of `own/A.ljos` before `saved` is written with `text` in the
// place of `was`, its code after, and the files of the modules a page that
// has it and `own/B.ljos` is told of.
async function typedSave(saved, was, text) {
  const dir = mkdtempSync(join(tmpdir(), "ljos-web-typed-"));
  for (const [path, text] of Object.entries(TYPED)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  let tell;
  const hot = new Promise((resolve) => (tell = resolve));
  const server = await createServer({
    configFile: false,
    root: dir,
    logLevel: "silent",
    server: { middlewareMode: true, ws: false, watch: null },
    plugins: [
      qml({ qmlc, qt: [join(import.meta.dirname, "qt")], styles: "qt" }),
      {
        name: "told",
        hotUpdate({ modules }) {
          // A component takes its own new code; another module's importers
          // run again with it.
          const reached = modules.flatMap((module) => (module.isSelfAccepting ? [module] : [module, ...module.importers]));
          if (this.environment.name === "client") tell([...new Set(reached.map(({ file }) => relative(dir, file)))].sort());
        },
      },
    ],
  });
  try {
    const code = async (file) => (await server.environments.client.transformRequest(`/own/${file}`)).code;
    const before = await code("A.ljos");
    await code("B.ljos");
    const file = join(dir, "own", saved);
    writeFileSync(file, TYPED[`own/${saved}`].replace(was, text));
    server.watcher.emit("change", file);
    const told = await hot;
    return { before, after: await code("A.ljos"), told };
  } finally {
    await server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

for (const [saved, was, text] of [["filter.lts", "most", "least"], ["kind.ts", "dash", "line"]])
  test(`a saved module that types a tool's call writes the tool's schemas anew (${saved})`, async () => {
    const { before, after, told } = await typedSave(saved, was, text);
    expect(before).toContain(was);
    expect(before, "the page imports nothing of the types' module").not.toContain("filter.lts");
    expect(after).toContain(text);
    expect(after).not.toContain(was);
    expect(told).toEqual(["own/A.ljos"]);
  });

test("a saved module that types nothing of a tool's call does not run the tool's component again", async () => {
  const { before, after, told } = await typedSave("other.ts", "12", "24");
  expect(after).toBe(before);
  expect(told).toEqual(["own/B.ljos", "own/other.ts"]);
});

test("a module that types a tool's call, saved with the types it had, tells the page nothing", async () => {
  const { before, after, told } = await typedSave("filter.lts", "\n\n", "\n\n\n");
  expect(after).toBe(before);
  expect(told).toEqual([]);
});
