// Every page that imports Ljos.Blocks compiles the same Qt and Ljós QML,
// some 240 files, and the test workers build such pages side by side: each
// build compiling all of them again ran past its time on a loaded machine
// (#442). Builds that share a compile cache compile each of those files
// once between them, whether they run in one process or in several.
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cachedRun, treeDigest } from "../compile-cache.js";
import { buildSite } from "../site.js";
import { bundle, compilerFile } from "./bundle.js";
import { expect, part, test } from "./served.js";

// Each run of the compiler, what it was asked, one run to a line: the
// stand-in logs it and runs the real one.
function counting(root) {
  const log = join(root, "asked.log");
  const file = join(root, "qmlc");
  writeFileSync(file, `#!/bin/sh\n{ printf '%s\\037' "$@"; echo; } >> '${log}'\nexec '${compilerFile}' "$@"\n`);
  chmodSync(file, 0o755);
  const asked = () => (existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : []);
  return { file, asked };
}

// The runs that compiled a file of Qt's or Ljós's: told the root it is
// under, which is none of the bundles'.
const ownCompiles = (asked, bundles) => asked.filter((line) => line.startsWith("--root\x1f") && !bundles.some((made) => line.startsWith(`--root\x1f${made.dir}\x1f`)));

test("builds that share a compile cache compile each of Qt's and Ljós's files once between them", async () => {
  const one = bundle("prerender");
  const two = bundle("prerender");
  const three = bundle("prerender");
  const cache = mkdtempSync(join(tmpdir(), "ljos-web-compiles-"));
  try {
    const qmlc = counting(cache);
    const build = (made) => buildSite({ dir: made.dir, out: made.out, qmlc: qmlc.file, prerender: true, defaultFamily: "Ljos Site Face", compileCache: cache });
    await part("build two sites at once", () => Promise.all([build(one), build(two)]));
    const together = qmlc.asked();
    const own = ownCompiles(together, [one, two]);
    const runs = new Map();
    for (const line of own) runs.set(line, (runs.get(line) ?? 0) + 1);
    const again = [...runs].filter(([, count]) => count > 1).map(([line, count]) => `${count}× ${line.split("\x1f").join(" ")}`);
    expect(again).toEqual([]);
    // They were compiled, through the stand-in, and kept.
    expect(runs.size).toBeGreaterThan(100);

    await part("build a third site", () => build(three));
    const later = qmlc.asked().slice(together.length);
    expect(ownCompiles(later, [three])).toEqual([]);
    // Its own entry is still compiled: no file of the bundle's is kept.
    expect(later.some((line) => line.endsWith("Shell.qml\x1f"))).toBe(true);

    const page = (made) => readFileSync(join(made.out, "index.html"), "utf8");
    expect(page(three)).not.toContain('<div id="app"></div>');
    expect(page(three)).toBe(page(one));
  } finally {
    for (const made of [one, two, three]) made.remove();
    rmSync(cache, { recursive: true, force: true });
  }
});

// Node in a process of its own that asks the cache for `key` with a run
// that marks `marks`, takes a moment, and answers.
const asker = (dir, marks, key) => `
  import { appendFileSync } from "node:fs";
  import { cachedRun } from ${JSON.stringify(join(import.meta.dirname, "../compile-cache.js"))};
  const ran = await cachedRun(${JSON.stringify(dir)}, { qmlc: process.execPath, argv: [${JSON.stringify(key)}], inputs: {} }, async () => {
    appendFileSync(${JSON.stringify(marks)}, process.pid + "\\n");
    await new Promise((go) => setTimeout(go, 500));
    return { status: 0, stdout: "compiled " + ${JSON.stringify(key)}, stderr: "" };
  });
  process.stdout.write(ran.stdout);
`;

function run(source) {
  return new Promise((done) => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", source], { stdio: ["ignore", "pipe", "pipe"] });
    let said = "";
    child.stdout.on("data", (chunk) => (said += chunk));
    child.stderr.on("data", (chunk) => (said += chunk));
    child.on("close", (status) => done({ status, said }));
  });
}

test("processes that ask the cache for one compile at once run it once, and all have its answer", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ljos-web-compiles-"));
  const elsewhere = mkdtempSync(join(tmpdir(), "ljos-web-marks-"));
  try {
    const marks = join(elsewhere, "ran");
    const answers = await Promise.all(Array.from({ length: 6 }, () => run(asker(dir, marks, "Button.qml"))));
    expect(answers).toEqual(Array.from({ length: 6 }, () => ({ status: 0, said: "compiled Button.qml" })));
    expect(readFileSync(marks, "utf8").split("\n").filter(Boolean)).toHaveLength(1);
    // Only the answer is left: no lock, no half-written file.
    expect(readdirSync(dir)).toHaveLength(1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(elsewhere, { recursive: true, force: true });
  }
});

test("a compile is kept under all it read: a changed file is compiled again, a failed one is not kept", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ljos-web-compiles-"));
  const tree = mkdtempSync(join(tmpdir(), "ljos-web-tree-"));
  try {
    writeFileSync(join(tree, "Button.qml"), "Item {}\n");
    let runs = 0;
    const ask = async (status = 0) =>
      cachedRun(dir, { qmlc: process.execPath, argv: ["Button.qml"], inputs: { trees: [await treeDigest(tree)] } }, async () => {
        runs++;
        return { status, stdout: `run ${runs}`, stderr: "" };
      });
    expect((await ask()).stdout).toBe("run 1");
    expect((await ask()).stdout).toBe("run 1");
    writeFileSync(join(tree, "Button.qml"), "Rectangle {}\n");
    expect((await ask()).stdout).toBe("run 2");
    writeFileSync(join(tree, "Label.qml"), "Text {}\n");
    expect((await ask(1)).stdout).toBe("run 3");
    expect((await ask()).stdout).toBe("run 4");
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(tree, { recursive: true, force: true });
  }
});
