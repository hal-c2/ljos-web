// The pro demos: whole apps on pages of their own (/demos/<name>/),
// each one entry of bundle/Demos/pro.json. What the site makes for one
// is made from its entry alone, so a second demo needs its entry and
// its files and no change to the build, the shell or the demos page.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { demos, filesOf, loaders, nativeLoaders, pages, picturesOf, placeDemos, projectOf, route, shippedBy, sourceAt, titles } from "../scripts/pro.mjs";
import { findLjosUiDir, ljosUiRev, MARKERS, PIN, pinned } from "../scripts/ljos-ui-dir.mjs";

const scratch = (name) => mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), name));
const write = (root, path, text = "1\n") => {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), text);
};

const second = {
  name: "harbour",
  dir: "Harbour",
  app: "HarbourDemo.qml",
  entry: "Main.qml",
  title: "Harbour board",
  description: "Ships coming in.",
  upstream: { repository: "example/apps", path: "harbour", leave: ["assets/raw.blend"] },
};

test("a second demo is its entry: its route, title, page, loaders and served files", () => {
  const two = [...demos, second];
  expect(two.map(route)).toEqual([...demos.map(route), "/demos/harbour/"]);
  expect(titles(two, " — Ljós")["/demos/harbour/"]).toBe("Harbour board — Ljós");
  expect(pages(two, " — Ljós").at(-1)).toEqual({ route: "/demos/harbour/", title: "Harbour board — Ljós", description: "Ships coming in.", props: { route: "/demos/harbour/" } });
  expect(sourceAt(second)).toBe("demos/harbour/source");
  const made = loaders(two);
  expect(made).toContain('case "harbour": return import("./HarbourDemo.qml");');
  expect(made).toContain('case "harbour": return import("./harbour-project.json");');
  for (const demo of demos) expect(made).toContain(`case ${JSON.stringify(demo.name)}: return import(${JSON.stringify(`./${demo.app}`)});`);
  // On the desktop the file's address, and the project read as a file.
  const native = nativeLoaders(two);
  expect(native).toContain('case "harbour": return Qt.resolvedUrl("HarbourDemo.qml");');
  expect(native).toContain('case "harbour": return read("harbour-project.json");');
});

// pro-later.js is committed, so a checkout that has not been built is
// still one project for `ljos check` (pro-live.js imports it); the build
// writes it again, and this keeps the two the same.
test("the committed loaders are the ones the table makes", () => {
  expect(readFileSync(new URL("../bundle/Demos/pro-later.js", import.meta.url), "utf8")).toBe(loaders(demos));
  expect(readFileSync(new URL("../bundle/Demos/pro-later.native.js", import.meta.url), "utf8")).toBe(nativeLoaders(demos));
});

test("a demo's editor holds its QML and TypeScript, at the commit it is given", () => {
  const root = scratch("pro-");
  write(root, "Main.qml", "import QtQuick\nItem {}\n");
  write(root, "logic/sea.ts", "export const tide = 1;\n");
  write(root, "assets/ship.glb");
  const project = projectOf(root, (code, lang) => [{ code, lang }], "c0ffee");
  expect(project.commit).toBe("c0ffee");
  expect(project.files.map(({ path, lang }) => [path, lang])).toEqual([
    ["Main.qml", "qml"],
    ["logic/sea.ts", "ts"],
  ]);
});

test("a demo ships its QML, TypeScript and assets, and leaves what made them", () => {
  const shipped = shippedBy(second);
  expect(["Main.qml", "logic/sea.ts", "assets/ship.glb"].every(shipped)).toBe(true);
  expect(["assets/raw.blend", "README.md", "Cargo.toml", "src/lib.rs"].some(shipped)).toBe(false);
});

// The demos are ljos-ui's examples themselves: the build places what an
// app ships from a checkout of ljos-ui, fresh each time, so a file gone
// there is gone here and nothing kept here can fall behind.
test("a demo is placed from ljos-ui's checkout: what it ships, and nothing it left or had before", () => {
  const ljosUi = scratch("ljos-ui-");
  for (const path of ["Main.qml", "logic/door controls.ts", "assets/hjól.glb", "assets/raw.blend", "README.md", "Cargo.toml", "src/lib.rs"]) write(ljosUi, `harbour/${path}`);
  const site = scratch("site-");
  const into = (demo) => join(site, demo.dir);
  const demo = { ...second, upstream: { ...second.upstream, path: "harbour" } };
  write(site, "Harbour/Gone.qml");
  placeDemos(ljosUi, [demo], into);
  expect(filesOf(join(site, "Harbour"))).toEqual(["Main.qml", "assets/hjól.glb", "logic/door controls.ts"]);
  // A checkout without the app's root file is not the app.
  expect(() => placeDemos(scratch("empty-"), [{ ...demo, upstream: { ...demo.upstream, path: "." } }], into)).toThrow(/has no Main\.qml/);
});

// One pin, read at build time: moving the demos to a newer ljos-ui is
// changing that one line (scripts/ljos-ui-dir.mjs).
test("the demos' ljos-ui is the one commit site-ljos/ljos-ui.sha pins", () => {
  expect(readFileSync(PIN, "utf8")).toMatch(/^[0-9a-f]{40}\n?$/);
  expect(pinned()).toMatch(/^[0-9a-f]{40}$/);
  expect(MARKERS).toEqual(demos.map((demo) => `${demo.upstream.path}/${demo.entry}`));
  // A checkout given by hand stands in for the pin when it holds the apps.
  const ljosUi = scratch("given-");
  for (const marker of MARKERS) write(ljosUi, marker);
  expect(findLjosUiDir({ LJOS_UI_DIR: ljosUi })).toEqual({ dir: ljosUi });
  expect(findLjosUiDir({ LJOS_UI_DIR: scratch("not-") }).problem).toMatch(/is not a ljos-ui checkout/);
  // Not a git checkout: the commit it stands for is the pin's.
  expect(ljosUiRev(ljosUi, { LJOS_UI_DIR: ljosUi })).toBe(pinned());
});

// A checkout given by hand is its head only while the examples the demos
// place from it are that head: an edit to one, or a file added beside
// them, is placed as it is on disk, so the commit the editor names says
// "-dirty". The rest of the checkout is not the demos'.
test("a checkout with edits to the demos' examples is its head, dirty", () => {
  const ljosUi = scratch("edited-");
  for (const marker of MARKERS) write(ljosUi, marker);
  write(ljosUi, "README.md");
  const git = (...args) => execFileSync("git", ["-c", "user.name=site", "-c", "user.email=site@example.invalid", ...args], { cwd: ljosUi, encoding: "utf8" }).trim();
  git("init", "-q");
  git("add", "-A");
  git("commit", "-q", "-m", "examples");
  const head = git("rev-parse", "HEAD");
  const env = { LJOS_UI_DIR: ljosUi };
  expect(ljosUiRev(ljosUi, env), "clean, it is its head").toBe(head);
  write(ljosUi, "README.md", "edited\n");
  write(ljosUi, "notes/scratch.txt");
  expect(ljosUiRev(ljosUi, env), "edits outside the examples are not the demos'").toBe(head);
  write(ljosUi, MARKERS[0], "edited\n");
  expect(ljosUiRev(ljosUi, env), "an edited example").toBe(`${head}-dirty`);
  git("checkout", "-q", "--", MARKERS[0]);
  write(ljosUi, `${demos[0].upstream.path}/Added.qml`);
  expect(ljosUiRev(ljosUi, env), "a file added beside them").toBe(`${head}-dirty`);
});

// No committed file names a type of the examples': a checkout not yet
// built has none of them, and `ljos check` of it (CI's, before the
// build) still checks everything else. Each frame imports its app when
// it asks, through examples.js, which names each demo's root file.
test("each demo's app is imported when its frame asks, from where the build places it", () => {
  const later = readFileSync(new URL("../bundle/Demos/examples.js", import.meta.url), "utf8");
  const native = readFileSync(new URL("../bundle/Demos/examples.native.js", import.meta.url), "utf8");
  for (const demo of demos) {
    expect(later).toContain(`import("./${demo.dir}/${demo.entry}")`);
    expect(native).toContain(`Qt.resolvedUrl("${demo.dir}/${demo.entry}")`);
  }
});

// A WebP's size, from its header: lossy (VP8), lossless (VP8L) or
// extended (VP8X).
const webpSize = (bytes) => {
  const chunk = bytes.toString("ascii", 12, 16);
  if (chunk === "VP8X") return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
  if (chunk === "VP8 ") return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  const bits = bytes.readUInt32LE(21);
  return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
};

// Every picture an entry names is there, in the shape it stands for: the
// demo's own, and its compact one where it has one, so a frame is never
// given a picture stretched to it (Nav.proPicture).
for (const demo of demos) {
  test(`${route(demo)}'s pictures are there, each in its shape`, () => {
    for (const { file, width, height } of picturesOf(demo)) {
      const path = new URL(`../bundle/assets/${file}`, import.meta.url);
      expect(existsSync(path), file).toBe(true);
      const size = webpSize(readFileSync(path));
      expect(Math.abs(size.height - Math.round((size.width * height) / width)), `${file} is ${size.width} by ${size.height}`).toBeLessThanOrEqual(1);
    }
  });
}
