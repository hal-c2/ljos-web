// `compat: "lower"` (docs/LJOS_WEB.md A35): a site's Qt QML lowered to
// Ljós's API before it compiles, as `ljos run --compat lower` lowers it
// (ljos-ui's ADR 0004), draws and acts as the same site built as written,
// on whichever kernel the run is on (`LJOS_KERNEL`). A group the pass
// cannot lower is built as written.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { buildSite } from "../site.js";
import qml from "../vite.js";
import { bundle, manifest, compilerFile as qmlc, fixtures } from "./bundle.js";
import { expect, serve, test } from "./served.js";

const BUILD = 60_000;
const PART = 15_000;

// The site's scripts, in the order of their names, as one text.
function scripts(out) {
  const assets = join(out, "assets");
  return readdirSync(assets)
    .filter((name) => name.endsWith(".js"))
    .sort()
    .map((name) => readFileSync(join(assets, name), "utf8"))
    .join("\n");
}

// Taps the compat fixture's page, and gives what it drew before and after.
async function tapped(page) {
  await expect(page.getByText("taps 0", { exact: true })).toBeVisible();
  await expect(page.getByText("lowered", { exact: true })).toBeVisible();
  const before = await page.screenshot({ clip: { x: 0, y: 0, width: 320, height: 200 } });
  await page.mouse.click(30, 30);
  await expect(page.getByText("taps 1", { exact: true })).toBeVisible();
  const after = await page.screenshot({ clip: { x: 0, y: 0, width: 320, height: 200 } });
  return { before, after };
}

// Clicks the compat-controls fixture's button, and gives what it drew
// before and after.
async function clicked(page) {
  await expect(page.getByText("taps 0", { exact: true })).toBeVisible();
  const before = await page.screenshot({ clip: { x: 0, y: 0, width: 320, height: 200 } });
  await page.getByRole("button", { name: "Tap" }).click();
  await expect(page.getByText("taps 1", { exact: true })).toBeVisible();
  // The pointer is moved off, so that the button is drawn as it rests.
  await page.mouse.move(300, 190);
  const after = await page.screenshot({ clip: { x: 0, y: 0, width: 320, height: 200 } });
  return { before, after };
}

// Presses the compat-faces fixture's page, and gives what it drew before and
// while it was pressed.
async function pressed(page) {
  await expect(page.getByText("points", { exact: true })).toBeVisible();
  await expect(page.getByText("A one", { exact: true })).toBeVisible();
  await expect(page.getByText("B two", { exact: true })).toBeVisible();
  const before = await page.screenshot({ clip: { x: 0, y: 0, width: 320, height: 200 } });
  await page.mouse.move(240, 100);
  await page.mouse.down();
  await expect(page.getByText("pressed", { exact: true })).toBeVisible();
  const after = await page.screenshot({ clip: { x: 0, y: 0, width: 320, height: 200 } });
  await page.mouse.up();
  await expect(page.getByText("points", { exact: true })).toBeVisible();
  return { before, after };
}

// Builds the fixture `name` with `compat`, opens it, and gives what `act`
// saw it draw, and its scripts. Fails on anything the page logs as an
// error. `change` is given the bundle's directory and manifest, as
// `bundle`'s is.
async function built(page, name, compat, act = tapped, change = undefined) {
  const made = bundle(name, change);
  try {
    await test.step(`build it with compat ${compat}`, () => buildSite({ dir: made.dir, out: made.out, qmlc, compat }), { timeout: BUILD });
    const server = await serve(made.out);
    try {
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
      await test.step("open the site", () => page.goto(`${server.origin}/`), { timeout: PART });
      const drawn = await test.step("act on it", () => act(page), { timeout: PART });
      page.removeAllListeners("pageerror");
      page.removeAllListeners("console");
      expect(errors).toEqual([]);
      return { ...drawn, scripts: scripts(made.out) };
    } finally {
      await server.stop();
    }
  } finally {
    made.remove();
  }
}

// `ljos-web migrate --write` (docs/LJOS_WEB.md A38) writes the files in
// Ljós's API, renamed `.ljos`, and the site whose entry is then
// `Shell.ljos` is the one the lowered build was: it draws and acts the
// same, built as it is written.
function migrated(dir, written) {
  const bin = join(import.meta.dirname, "../bin/ljos-web.js");
  const ran = spawnSync(process.execPath, [bin, "migrate", "--write", "--root", dir, "--qmlc", qmlc, dir], { encoding: "utf8" });
  expect(ran.stderr).toBe("");
  expect(ran.status).toBe(0);
  expect(ran.stdout).toMatch(/^lowered .*Card\.qml \(\d+ edits\)$/m);
  expect(ran.stdout).toMatch(/^renamed .*Shell\.qml to Shell\.ljos/m);
  expect(ran.stdout.trim().split("\n").at(-1)).toBe("2 files, 2 lowered, 0 kept");
  expect(existsSync(join(dir, "Shell.qml"))).toBe(false);
  Object.assign(written, manifest(dir, "Shell.ljos"));
}

// A path that starts with `-` reaches qmlc as `./-…`, so qmlc never
// reads it as a flag: after `--`, `--write` is a directory, not a write.
// A stand-in qmlc says each word it was given, one to a line.
test("a migrate path that starts with a dash reaches qmlc as a path", () => {
  const dir = mkdtempSync(join(tmpdir(), "ljos-migrate-dash-"));
  try {
    const stub = join(dir, "qmlc");
    writeFileSync(stub, '#!/bin/sh\nprintf \'%s\\n\' "$@"\n', { mode: 0o755 });
    const bin = join(import.meta.dirname, "../bin/ljos-web.js");
    const words = (...rest) => {
      const ran = spawnSync(process.execPath, [bin, "migrate", "--qmlc", stub, ...rest], { cwd: dir, encoding: "utf8" });
      expect(ran.stderr).toBe("");
      expect(ran.status).toBe(0);
      return ran.stdout.trim().split("\n");
    };
    expect(words("--", "-foo.qml", "--write")).toEqual(["--migrate", "./-foo.qml", "./--write"]);
    expect(words("Main.qml", "--", "-foo.qml")).toEqual(["--migrate", "Main.qml", "./-foo.qml"]);
    expect(words("--write", "--", "-foo.qml")).toEqual(["--migrate", "--write", "./-foo.qml"]);
    // Before `--` a dash word is a flag of ljos-web's own, and one it does
    // not know is refused before qmlc runs.
    const refused = spawnSync(process.execPath, [bin, "migrate", "--qmlc", stub, "-foo.qml"], { cwd: dir, encoding: "utf8" });
    expect(refused.status).toBe(2);
    expect(refused.stdout).toBe("");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a Qt site migrated runs the same as built under compat lower", async ({ page }) => {
  const lowered = await built(page, "compat", "lower");
  const written = await built(page, "compat", "keep", tapped, migrated);
  expect(written.before.equals(lowered.before), "it draws the same before a tap").toBe(true);
  expect(written.after.equals(lowered.after), "and after one").toBe(true);
});

test("a Qt site built under compat lower runs the same as built as written", async ({ page }) => {
  const kept = await built(page, "compat", "keep");
  const lowered = await built(page, "compat", "lower");
  expect(lowered.scripts, "the lowered site is compiled from the lowered QML").not.toEqual(kept.scripts);
  expect(lowered.before.equals(kept.before), "it draws the same before a tap").toBe(true);
  expect(lowered.after.equals(kept.after), "and after one").toBe(true);
});

test("a site of Qt's controls built under compat lower runs the same as built as written", async ({ page }) => {
  const kept = await built(page, "compat-controls", "keep", clicked);
  const lowered = await built(page, "compat-controls", "lower", clicked);
  expect(lowered.scripts, "the lowered site is compiled from the lowered QML").not.toEqual(kept.scripts);
  expect(lowered.before.equals(kept.before), "it draws the same before a click").toBe(true);
  expect(lowered.after.equals(kept.after), "and after one").toBe(true);
});

// Lowering names what the web had no face for (ljos-web#280): Pointer,
// Screen.points, a ListView's enter and exit, Ljos.Core's DelegateChooser
// and DelegateChoice, and a gesture's takeOver. No file of Qt's examples
// lowers to them (each that uses them is kept for another cause), so the
// fixture is one file that uses them all.
test("a Qt site whose lowering names Ljós's own faces runs the same as built as written", async ({ page }) => {
  const kept = await built(page, "compat-faces", "keep", pressed);
  const lowered = await built(page, "compat-faces", "lower", pressed);
  expect(lowered.scripts, "the lowered site is compiled from the lowered QML").not.toEqual(kept.scripts);
  for (const name of ["Pointer", "DelegateChooser", "takeOver"]) expect(lowered.scripts, `the lowered site names ${name}`).toContain(name);
  expect(lowered.before.equals(kept.before), "it draws the same before a press").toBe(true);
  expect(lowered.after.equals(kept.after), "and while pressed").toBe(true);
});

// The Vite plugin tells the pass the style (`--style`): Basic's controls
// are Ljos.Controls.Basic's, another style's are its own, and a file that
// imports them is built as written.
// Qt's controls are lowered to Ljós's look of the style they run in:
// Basic's to Ljos.Controls.Basic, Material's to Ljos.Controls.Material.
// Where Ljós's controls lowered to have no look of that style, as for
// Imagine's here, the file is built as written.
test("the Vite plugin lowers Qt's controls where Ljós has their style, and builds them as written in another", async () => {
  const stage = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-compat-style-"));
  // No Qt: the controls are Ljós's, whichever Qt the machine has.
  const none = join(stage, "no-qt");
  mkdirSync(none);
  const root = join(fixtures, "compat-controls");
  const page = async (options) => {
    const out = join(stage, "dist");
    await build({
      configFile: false,
      root,
      logLevel: "silent",
      plugins: [qml({ qmlc, qt: [none], ...options })],
      build: { outDir: out, emptyOutDir: true, target: "esnext", lib: { entry: join(root, "Shell.qml"), formats: ["es"], fileName: "page" } },
    });
    return readdirSync(out)
      .sort()
      .map((file) => readFileSync(join(out, file), "utf8"))
      .join("\n");
  };
  try {
    for (const style of ["Basic", "Material", "Imagine"]) {
      const kept = await test.step(`build ${style} as written`, () => page({ style, compat: "keep" }), { timeout: BUILD });
      const lowered = await test.step(`build ${style} lowered`, () => page({ style, compat: "lower" }), { timeout: BUILD });
      if (style === "Imagine") expect(lowered, `${style}'s controls are built as written`).toEqual(kept);
      else expect(lowered, `${style}'s controls are lowered`).not.toEqual(kept);
    }
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
});

// A function of the file (`compat: (file) => …`) is asked of a QML file:
// the rows module lowering it writes (`Shell.rows.ts`) is on no disk, and
// is lowered with it, whatever the function says of the module's own name.
// Compiled QML imports the module for its types alone today, so the page is
// made to import it as a value import of it would.
test("the Vite plugin lowers a file's rows module with the file, whatever a function of the file says of its name", async () => {
  const stage = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-compat-rows-"));
  const none = join(stage, "no-qt");
  mkdirSync(none);
  const root = join(fixtures, "compat-rows");
  const asked = [];
  const compat = (file) => {
    asked.push(file);
    return file.endsWith(".qml") ? "lower" : "keep";
  };
  const importsRows = {
    name: "imports-rows",
    enforce: "post",
    transform(code, id) {
      if (id.split("?")[0].endsWith("Shell.qml")) return { code: `import "./Shell.rows.ts";\n${code}`, map: null };
    },
  };
  try {
    const out = join(stage, "dist");
    await test.step("build it with a function of the file", () =>
      build({
        configFile: false,
        root,
        logLevel: "silent",
        plugins: [qml({ qmlc, qt: [none], compat }), importsRows],
        build: { outDir: out, emptyOutDir: true, target: "esnext", lib: { entry: join(root, "Shell.qml"), formats: ["es"], fileName: "page" } },
      }),
      { timeout: BUILD },
    );
    expect(asked.filter((file) => file.endsWith(".rows.ts")), "the rows module is asked of by its QML file").toEqual([]);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
});

test("a site whose group the pass cannot lower is built as written under compat lower", async ({ page }) => {
  const kept = await built(page, "compat-kept", "keep");
  const lowered = await built(page, "compat-kept", "lower");
  expect(lowered.scripts).toEqual(kept.scripts);
});

// What the pass kept is said, as `qmlc --compat-report` says it: a build
// under lower cannot otherwise tell a lowered app from one kept whole.
// `compat-kept` makes objects from QML text through an object other than
// `Qt`, which the pass keeps with the files it uses; `compat` lowers whole.
const KEPT = ["Parts/Card.qml", "Shell.qml"];

test("the Vite plugin warns of each file the pass kept, with why", async () => {
  const stage = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "ljos-compat-kept-"));
  const none = join(stage, "no-qt");
  mkdirSync(none);
  const warned = async (name, compat, root = join(fixtures, name)) => {
    const warnings = [];
    await build({
      configFile: false,
      root,
      logLevel: "silent",
      plugins: [qml({ qmlc, qt: [none], compat })],
      build: {
        outDir: join(stage, "dist"),
        emptyOutDir: true,
        target: "esnext",
        lib: { entry: join(root, "Shell.qml"), formats: ["es"], fileName: "page" },
        rollupOptions: { onwarn: (warning) => warnings.push(warning.message) },
      },
    });
    return warnings.filter((message) => message.includes("compat lower"));
  };
  try {
    const kept = await test.step("build a kept group lowered", () => warned("compat-kept", "lower"), { timeout: BUILD });
    for (const file of KEPT) {
      const said = kept.filter((message) => message.includes(`compat lower kept ${file} as written: `));
      expect(said, `${file} is warned of once, with its cause:\n${kept.join("\n")}`).toHaveLength(1);
      expect(said[0].split("as written: ")[1].trim(), "with a cause").not.toEqual("");
    }
    expect(kept, "and nothing else").toHaveLength(KEPT.length);
    expect(await test.step("build a lowered group", () => warned("compat", "lower"), { timeout: BUILD }), "a lowered group is not warned of").toEqual([]);
    expect(await test.step("build it as written", () => warned("compat-kept", "keep"), { timeout: BUILD }), "keep keeps nothing for a cause").toEqual([]);
    // A directory whose name has `: ` in it is named whole: the compiler
    // says what it kept as records, not as a line to be split.
    const odd = join(stage, "demo: old");
    cpSync(join(fixtures, "compat-kept"), odd, { recursive: true });
    const there = await test.step("build a kept group from a directory named with ': '", () => warned("compat-kept", "lower", odd), { timeout: BUILD });
    for (const file of KEPT) {
      expect(there.filter((message) => message.includes(`compat lower kept ${file} as written: `)), `${file} is named whole:\n${there.join("\n")}`).toHaveLength(1);
    }
    expect(there, "and nothing else").toHaveLength(KEPT.length);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
});

test("buildSite says which files the pass kept, and gives them back", async () => {
  const made = bundle("compat-kept");
  const logged = [];
  const warn = console.warn;
  console.warn = (...said) => logged.push(said.join(" "));
  try {
    const built = await test.step("build it with compat lower", () => buildSite({ dir: made.dir, out: made.out, qmlc, compat: "lower" }), { timeout: BUILD });
    expect(built.kept.map(({ file }) => file)).toEqual(KEPT);
    for (const { file, cause } of built.kept) {
      expect(cause, `${file} has a cause`).not.toEqual("");
      expect(logged.filter((line) => line.includes(`compat lower kept ${file} as written: ${cause}`)), `${file} is said once:\n${logged.join("\n")}`).toHaveLength(1);
    }
  } finally {
    console.warn = warn;
    made.remove();
  }
  const whole = bundle("compat");
  try {
    const built = await test.step("build a lowered group", () => buildSite({ dir: whole.dir, out: whole.out, qmlc, compat: "lower", logLevel: "silent" }), { timeout: BUILD });
    expect(built.kept, "a lowered group is not said").toEqual([]);
  } finally {
    whole.remove();
  }
});

test("compat is keep or lower", async () => {
  const made = bundle("compat");
  try {
    await expect(buildSite({ dir: made.dir, out: made.out, qmlc, compat: "migrate" })).rejects.toThrow('compat is "keep" or "lower", not "migrate"');
  } finally {
    made.remove();
  }
});
