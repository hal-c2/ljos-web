// Every page that imports Ljos.Blocks compiles the same Qt and Ljós QML,
// some 240 files, and the test workers build such pages side by side: each
// build compiling all of them again ran past its time on a loaded machine
// (#442). Builds that share a compile cache compile each of those files
// once between them, whether they run in one process or in several.
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, isAbsolute, join } from "node:path";
import { build } from "vite";
import { cachedRun, compilerStamp, treeDigest, treeDigestSince } from "../compile-cache.js";
import { buildSite } from "../site.js";
import qml from "../vite.js";
import { bundle, compilerFile } from "./bundle.js";
import { expect, part, test } from "./served.js";

// Each run of the compiler, what it was asked, one run to a line: the
// stand-in logs it and runs the real one.
// Where LJOS_TEST_TABLES_FAIL is set, it fails every question of the
// compiler's tables, as a compiler that cannot be run would.
function counting(root) {
  const log = join(root, "asked.log");
  const file = join(root, "qmlc");
  writeFileSync(
    file,
    `#!/bin/sh\n{ printf '%s\\037' "$@"; echo; } >> '${log}'\ncase "$LJOS_TEST_TABLES_FAIL $1" in ?*\\ --types|?*\\ --qml-types) exit 1 ;; esac\nexec '${compilerFile}' "$@"\n`,
  );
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

test("the compiler's type tables are asked once a process for each environment it reads", async () => {
  const made = bundle("project");
  const elsewhere = mkdtempSync(join(tmpdir(), "ljos-web-imports-"));
  const saved = process.env.QML_IMPORT_PATH;
  try {
    const qmlc = counting(made.root);
    const tablesAsked = (from) => qmlc.asked().slice(from).filter((line) => /^--(qml-)?types\x1f/.test(line)).length;
    const build = () => buildSite({ dir: made.dir, out: made.out, qmlc: qmlc.file });
    await part("build the site", build);
    expect(tablesAsked(0)).toBeGreaterThan(0);
    let from = qmlc.asked().length;
    await part("build it again", build);
    expect(tablesAsked(from)).toBe(0);
    // Another Qt's modules on the import path: what was asked under the
    // first is not this one's.
    process.env.QML_IMPORT_PATH = elsewhere;
    from = qmlc.asked().length;
    await part("build it with another import path", build);
    expect(tablesAsked(from)).toBeGreaterThan(0);
  } finally {
    if (saved === undefined) delete process.env.QML_IMPORT_PATH;
    else process.env.QML_IMPORT_PATH = saved;
    made.remove();
    rmSync(elsewhere, { recursive: true, force: true });
  }
});

test("a tree's digest reads through links to directories, and a link back up ends", async () => {
  const tree = mkdtempSync(join(tmpdir(), "ljos-web-tree-"));
  const outside = mkdtempSync(join(tmpdir(), "ljos-web-linked-"));
  try {
    mkdirSync(join(outside, "Controls"));
    writeFileSync(join(outside, "Controls", "Button.qml"), "Item {}\n");
    symlinkSync(outside, join(tree, "QtQuick"));
    symlinkSync(tree, join(tree, "QtQuick", "Controls", "loop"));
    const before = await treeDigest(tree);
    writeFileSync(join(outside, "Controls", "Button.qml"), "Rectangle {}\n");
    expect(await treeDigest(tree)).not.toBe(before);
  } finally {
    rmSync(tree, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test("a lock its process has stopped touching is taken over, though a process of that number runs", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ljos-web-compiles-"));
  try {
    let lock;
    const ask = (answer) =>
      cachedRun(dir, { qmlc: process.execPath, argv: ["Button.qml"], inputs: {} }, async () => {
        lock ??= readdirSync(dir).find((name) => name.endsWith(".lock"));
        return answer;
      });
    // A failure is not kept: the next ask runs again, if it may take the lock.
    await ask({ status: 1, stdout: "", stderr: "failed" });
    expect(lock).toBeTruthy();
    // Held by a process that runs (this one, under another holding), and
    // touched just now: waited for.
    writeFileSync(join(dir, lock), `${process.pid} another`);
    let settled = false;
    const waiting = ask({ status: 0, stdout: "waited", stderr: "" }).then((ran) => ((settled = true), ran));
    await new Promise((go) => setTimeout(go, 1500));
    expect(settled).toBe(false);
    rmSync(join(dir, lock));
    expect((await waiting).stdout).toBe("waited");
    // The same, untouched for two minutes: its number is no proof of a
    // holder, and it is taken over.
    rmSync(join(dir, readdirSync(dir).find((name) => !name.endsWith(".lock"))));
    writeFileSync(join(dir, lock), `${process.pid} another`);
    const then = new Date(Date.now() - 120_000);
    utimesSync(join(dir, lock), then, then);
    expect((await ask({ status: 0, stdout: "taken over", stderr: "" })).stdout).toBe("taken over");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a table the compiler could not be asked for is asked again by a later build", async () => {
  const made = bundle("project");
  try {
    const qmlc = counting(made.root);
    // Each module's table asked for, as `kind module`.
    const tablesAsked = (from) =>
      new Set(
        qmlc
          .asked()
          .slice(from)
          .map((line) => line.split("\x1f").filter(Boolean))
          .filter(([kind]) => kind === "--types" || kind === "--qml-types")
          .flatMap(([kind, ...modules]) => modules.map((module) => `${kind} ${module}`)),
      );
    const build = () => buildSite({ dir: made.dir, out: made.out, qmlc: qmlc.file });
    process.env.LJOS_TEST_TABLES_FAIL = "1";
    // What it builds without the tables is not what this asks.
    await part("build the site while the tables cannot be asked for", () => build().catch(() => null));
    const failed = tablesAsked(0);
    expect(failed.size).toBeGreaterThan(0);
    delete process.env.LJOS_TEST_TABLES_FAIL;
    const from = qmlc.asked().length;
    await part("build it once they can", build);
    const askedAgain = tablesAsked(from);
    expect([...failed].filter((table) => !askedAgain.has(table))).toEqual([]);
  } finally {
    delete process.env.LJOS_TEST_TABLES_FAIL;
    made.remove();
  }
});

test("the compiler kept under is the file the PATH runs, and none where the PATH depends on where it runs", () => {
  const root = mkdtempSync(join(tmpdir(), "ljos-web-path-"));
  const path = process.env.PATH;
  try {
    const [unrunnable, directory, runs] = ["unrunnable", "directory", "runs"].map((name) => join(root, name));
    for (const dir of [unrunnable, directory, runs]) mkdirSync(dir);
    writeFileSync(join(unrunnable, "compiler"), "#!/bin/sh\n");
    mkdirSync(join(directory, "compiler"));
    writeFileSync(join(runs, "compiler"), "#!/bin/sh\n");
    chmodSync(join(runs, "compiler"), 0o755);
    process.env.PATH = [unrunnable, directory, runs].join(delimiter);
    expect(compilerStamp("compiler")).toMatch(new RegExp(`^${join(runs, "compiler")}:`));
    process.env.PATH = ["bin", runs].join(delimiter);
    expect(compilerStamp("compiler")).toBe("absent compiler");
  } finally {
    process.env.PATH = path;
    rmSync(root, { recursive: true, force: true });
  }
});

test("a compile whose inputs changed while it ran is not kept, and a tree is read again since a time", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ljos-web-compiles-"));
  const tree = mkdtempSync(join(tmpdir(), "ljos-web-tree-"));
  try {
    writeFileSync(join(tree, "Button.qml"), "Item {}\n");
    const before = await treeDigestSince(tree);
    writeFileSync(join(tree, "Button.qml"), "Rectangle {}\n");
    // Read before the edit, and kept for whatever asks of no later time.
    expect(await treeDigestSince(tree)).toBe(before);
    expect(await treeDigestSince(tree, performance.now())).not.toBe(before);
    let runs = 0;
    const ask = (unchanged) =>
      cachedRun(dir, { qmlc: process.execPath, argv: ["Button.qml"], inputs: { trees: [before] }, unchanged }, async () => {
        runs += 1;
        return { status: 0, stdout: `run ${runs}`, stderr: "" };
      });
    expect((await ask(async () => false)).stdout).toBe("run 1");
    expect((await ask(async () => true)).stdout).toBe("run 2");
    expect((await ask(async () => true)).stdout).toBe("run 2");
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(tree, { recursive: true, force: true });
  }
});

test("a type dump the build's arguments name is part of what a compile of Qt's or Ljós's is kept under", async () => {
  const made = bundle("controls");
  const cache = mkdtempSync(join(tmpdir(), "ljos-web-compiles-"));
  try {
    const qmlc = counting(cache);
    const dump = join(cache, "ljostypes.json");
    const dumped = (properties) =>
      writeFileSync(
        dump,
        JSON.stringify({
          format: 2,
          modules: [
            {
              uri: "App.Extra",
              versions: ["1.0"],
              types: [{ name: "Meter", since: "1.0", base: "QtObject", baseModule: "QtQml", creatable: true, defaultProperty: null, attached: null, properties, signals: [], methods: [] }],
            },
          ],
        }),
      );
    const built = () =>
      build({
        configFile: false,
        root: made.dir,
        logLevel: "silent",
        plugins: [qml({ qmlc: qmlc.file, args: ["--root", made.dir, "--types", dump], compileCache: cache })],
        build: { outDir: made.out, emptyOutDir: true, target: "esnext", lib: { entry: join(made.dir, "Shell.qml"), formats: ["es"], fileName: "page" } },
      });
    // Compiles told a root, of a file under none of the page's (a check
    // of the page's theme is told one too, and names no file).
    const own = () =>
      qmlc.asked().filter((line) => {
        const said = line.split("\x1f").filter(Boolean);
        return said.includes("--root") && isAbsolute(said.at(-1)) && !said.at(-1).startsWith(made.dir);
      }).length;
    dumped([]);
    await part("build the page", built);
    const first = own();
    expect(first).toBeGreaterThan(0);
    await part("build it again", built);
    expect(own()).toBe(first);
    dumped([{ name: "level", type: "int", kind: "value", readonly: false, final: true, required: false, constant: false, group: false, notify: "levelChanged" }]);
    await part("build it with the dump changed", built);
    expect(own()).toBe(2 * first);
  } finally {
    made.remove();
    rmSync(cache, { recursive: true, force: true });
  }
});
