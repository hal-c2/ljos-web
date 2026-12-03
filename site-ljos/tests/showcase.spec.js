// The showcase (features/showcase.feature): each app built with Ljós
// as data (bundle/Showcase/products.json), shown before any script
// runs as its poster, captures and links; with script its recording
// plays where the reader allows motion, waits for Play where they ask
// for less, and runs only while it is seen.
import { createHash } from "node:crypto";
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { PLAY, placePlay, projectOf } from "../scripts/play.mjs";
import { exampleLink, findLjosPlayDir, ljosPlayRev, MARKERS, PIN, pinned } from "../scripts/ljos-play-dir.mjs";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(here, "dist");
const products = JSON.parse(readFileSync(join(here, "bundle/Showcase/products.json"), "utf8"));
const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const route = `${base}showcase/`;
const hydrated = '#app[data-ljos-hydrated="true"]';

test("each app's recording, poster and captures are built, the recordings small enough to load", () => {
  expect(products.length).toBeGreaterThan(0);
  for (const product of products) {
    const media = join(dist, "showcase/media");
    for (const ext of [".webm", ".mp4"]) {
      const file = join(media, `${product.recording.name}${ext}`);
      expect(existsSync(file), file).toBe(true);
      expect(statSync(file).size, file).toBeLessThan(4 * 1024 * 1024);
    }
    for (const name of [`${product.recording.name}-poster`, ...product.captures.map((capture) => capture.name)])
      for (const ext of [".avif", ".webp", ".png"]) expect(existsSync(join(media, `${name}${ext}`)), `${name}${ext}`).toBe(true);
    expect(product.captures.length).toBeGreaterThanOrEqual(3);
    expect(product.captures.length).toBeLessThanOrEqual(4);
  }
});

test("search finds the showcase by its name, as it finds the demos", async ({ browser }) => {
  const listed = JSON.parse(readFileSync(join(dist, "search.json"), "utf8"));
  expect(listed.filter((one) => one.route === "/showcase/")).toEqual([{ route: "/showcase/", title: "Built with Ljós", headings: [] }]);
  const context = await browser.newContext({ reducedMotion: "no-preference", viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(`${base}start/`);
    await page.waitForSelector(hydrated);
    const field = page.getByRole("textbox", { name: "Search", exact: true }).filter({ visible: true }).first();
    await field.click();
    await page.keyboard.type("Built with");
    await expect(page.getByRole("list", { name: "Search results" }).getByText("Built with Ljós", { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

test("on a phone, a page chosen from the menu shuts it", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.goto(base);
    await page.waitForSelector(hydrated);
    for (const [label, to] of [
      ["Showcase", "showcase/"],
      ["Demos", "demos/"],
    ]) {
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      await expect(page.getByRole("button", { name: "Close menu", exact: true })).toBeVisible();
      await page.getByRole("region", { name: "Menu" }).getByRole("link", { name: label, exact: true }).click();
      await page.waitForURL(`**${base}${to}`);
      await expect(page.getByRole("button", { name: "Menu", exact: true }), label).toBeVisible();
    }
  } finally {
    await context.close();
  }
});

test("with no script, each app stands with its heading, poster, captures and links", async ({ browser }) => {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width, height: 900 } });
    try {
      const page = await context.newPage();
      await page.goto(route);
      await expect(page.getByRole("heading", { level: 1, name: "Built with Ljós" })).toBeVisible();
      for (const product of products) {
        await expect(page.getByRole("heading", { level: 2, name: product.name })).toBeVisible();
        const pictures = await page.evaluate(() =>
          [...document.querySelectorAll("#app picture")].map((picture) => {
            const img = picture.querySelector("img");
            return {
              sources: [...picture.querySelectorAll("source")].map((source) => [source.getAttribute("type"), source.getAttribute("srcset")]),
              src: img.getAttribute("src"),
              // The size the page reserves before the picture loads:
              // the rich text writes it as the image's style.
              width: parseFloat(img.style.width || img.getAttribute("width")),
              height: parseFloat(img.style.height || img.getAttribute("height")),
              loading: img.getAttribute("loading"),
              alt: img.getAttribute("alt"),
            };
          }),
        );
        const poster = pictures.find((picture) => picture.src.endsWith(`showcase/media/${product.recording.name}-poster.png`));
        expect(poster, JSON.stringify(pictures)).toBeTruthy();
        expect(poster.sources).toEqual([
          ["image/avif", poster.src.replace(/\.png$/, ".avif")],
          ["image/webp", poster.src.replace(/\.png$/, ".webp")],
        ]);
        expect(poster.loading).toBe("eager");
        expect(Math.abs(poster.width / poster.height - product.recording.width / product.recording.height)).toBeLessThan(0.01);
        for (const capture of product.captures) {
          const shown = pictures.find((picture) => picture.src.endsWith(`showcase/media/${capture.name}.png`));
          expect(shown, capture.name).toBeTruthy();
          expect(shown.loading).toBe("lazy");
          expect(shown.alt).toBe(capture.alt);
          expect(shown.width).toBeGreaterThan(0);
          expect(Math.abs(shown.width / shown.height - capture.width / capture.height)).toBeLessThan(0.01);
          // The build writes the phone's layout and the wide one, and
          // shows the one that fits.
          await expect(page.getByText(capture.shows, { exact: true }).filter({ visible: true })).toHaveCount(1);
          await expect(page.getByText(capture.about, { exact: true }).filter({ visible: true })).toHaveCount(1);
        }
        for (const link of [product.source, product.repo]) await expect(page.getByRole("link", { name: link.label })).toHaveAttribute("href", link.href);
      }
      // Each picture is drawn, at the size the page gives it.
      const broken = await page.evaluate(() => [...document.querySelectorAll("#app picture img")].filter((img) => img.loading === "eager" && !(img.complete && img.naturalWidth > 0)).map((img) => img.src));
      expect(broken).toEqual([]);
    } finally {
      await context.close();
    }
  }
});

// The apps that name the engine they are built on, and each engine's
// example as the build placed it: ljos-play's own file at the commit
// site-ljos/ljos-play.sha pins.
const engines = products.filter((product) => product.engine).map((product) => product.engine);
const placedAt = (example) => (example.repository === PLAY.repository && example.path === PLAY.from.example ? `${PLAY.example}/Main.qml` : null);
// What the build placed, as the built site carries it: the project its
// editor compiles (scripts/play.mjs's projectOf), a module of its own in
// dist/assets/, with the commit it was placed from. Read there and not
// from bundle/, where only a build places it: the suite is given the
// built site (CI's test job downloads dist/ and builds nothing), not the
// tree that built it. e2e/showcase-play.spec.js reads the same module.
async function published() {
  const assets = join(dist, "assets");
  const modules = readdirSync(assets).filter((name) => /^snail-post-project-[\w-]+\.js$/.test(name));
  expect(modules, "the built site carries the editor's project once").toHaveLength(1);
  const module = await import(pathToFileURL(join(assets, modules[0])).href);
  // A JSON module Vite emits as `export default JSON.parse(…)` has only
  // its default; one it emits as an object has both.
  return module.default ?? module;
}
const quoted = async () => {
  const main = (await published()).files.find((file) => file.path === "Main.qml");
  expect(main, "the project carries its Main.qml").toBeTruthy();
  return main.code;
};
// Prose as a page shows it: the phone's prerender writes its line
// breaks into the text, after a space or a hyphen.
const prose = (text) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+").replace(/-/g, "-\\s*")}$`);
const cut = (code, [from, to]) => code.split("\n").slice(from - 1, to).join("\n");
const scratch = (name) => mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), name));
const write = (root, path, text = "1\n") => {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), text);
};
// Git's own name for a file's bytes, as the repository holds it.
const blobOf = (bytes) => createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");

test("the Office names ljos-play, and its example is the one the build places, with no commit of its own", () => {
  const office = products.find((product) => product.id === "office");
  expect(office?.engine?.href).toBe("https://github.com/hal-c2/ljos-play");
  for (const { name, example } of engines) {
    // An engine named is shown in its own words: the build stops on one
    // without an example.
    expect(example, name).toBeTruthy();
    expect(placedAt(example), name).toBeTruthy();
    // The commit is the pin's, filled in by the build; an entry that
    // named one would be a second pin to fall behind.
    for (const kept of ["commit", "blob", "copy", "upstream"]) expect(example[kept], `${name} names no ${kept}`).toBeUndefined();
    expect(example.snippets.length).toBeGreaterThanOrEqual(1);
    expect(example.snippets.length).toBeLessThanOrEqual(2);
    const media = join(dist, "showcase/media");
    for (const ext of [".avif", ".webp", ".png"]) expect(existsSync(join(media, `${example.capture.name}${ext}`)), `${example.capture.name}${ext}`).toBe(true);
  }
});

// One pin, read at build time: moving the showcase to a newer ljos-play
// is changing that one line (scripts/ljos-play-dir.mjs).
test("the showcase's ljos-play is the one commit site-ljos/ljos-play.sha pins", () => {
  expect(readFileSync(PIN, "utf8")).toMatch(/^[0-9a-f]{40}\n?$/);
  expect(pinned()).toMatch(/^[0-9a-f]{40}$/);
  expect(MARKERS).toEqual([`${PLAY.from.module}/qmldir`, PLAY.from.example, "LICENSE"]);
  // A checkout given by hand stands in for the pin when it holds them.
  const play = scratch("play-given-");
  for (const marker of MARKERS) write(play, marker);
  expect(findLjosPlayDir({ LJOS_PLAY_DIR: play })).toEqual({ dir: play });
  expect(findLjosPlayDir({ LJOS_PLAY_DIR: scratch("play-not-") }).problem).toMatch(/is not a ljos-play checkout/);
  // Not a git checkout (a source archive, say): its files may be any
  // revision's, so it claims no commit, the pin's least of all.
  expect(ljosPlayRev(play, { LJOS_PLAY_DIR: play })).toBeNull();
});

// A checkout given by hand is its head only while what the showcase
// places from it is that head: an edit to the module, the example or
// the licence is placed as it is on disk, so the commit says "-dirty".
test("a checkout with edits to what the showcase runs is its head, dirty", () => {
  const play = scratch("play-edited-");
  for (const marker of MARKERS) write(play, marker);
  write(play, "README.md");
  const git = (...args) => execFileSync("git", ["-c", "user.name=site", "-c", "user.email=site@example.invalid", ...args], { cwd: play, encoding: "utf8" }).trim();
  git("init", "-q");
  git("add", "-A");
  git("commit", "-q", "-m", "play");
  const head = git("rev-parse", "HEAD");
  const env = { LJOS_PLAY_DIR: play };
  expect(ljosPlayRev(play, env), "clean, it is its head").toBe(head);
  write(play, "README.md", "edited\n");
  write(play, "examples/other/Main.qml");
  expect(ljosPlayRev(play, env), "edits outside what the showcase runs are not its").toBe(head);
  write(play, PLAY.from.example, "edited\n");
  expect(ljosPlayRev(play, env), "an edited example").toBe(`${head}-dirty`);
  git("checkout", "-q", "--", PLAY.from.example);
  write(play, `${PLAY.from.module}/Added.qml`);
  expect(ljosPlayRev(play, env), "a file added to the module").toBe(`${head}-dirty`);
  // Git ignoring a file the build copies does not hide it: the build
  // places it all the same. One the build does not copy stays out.
  write(play, ".git/info/exclude", "Added.qml\nnotes/\n");
  expect(git("status", "--porcelain", "--untracked-files=all", "--", PLAY.from.module), "Git itself lists the ignored file as nothing").toBe("");
  expect(ljosPlayRev(play, env), "an ignored file added to the module").toBe(`${head}-dirty`);
  rmSync(join(play, PLAY.from.module, "Added.qml"));
  write(play, `${PLAY.from.module}/notes/skip.md`);
  expect(ljosPlayRev(play, env), "an ignored file in a folder the build does not copy").toBe(head);
  rmSync(join(play, "LICENSE"));
  expect(ljosPlayRev(play, env), "a placed file gone").toBe(`${head}-dirty`);
});

// A dirty head is no commit GitHub has: a snippet built from one says
// so, and links to its lines at the head the edits were made on.
test("a snippet's link names a dirty head and goes to the commit under it", () => {
  const head = "0123456789abcdef0123456789abcdef01234567";
  const at = (commit) => exampleLink(commit, "hal-c2/ljos-play", "examples/snail-post/Main.qml", 3, 9);
  const blob = `https://github.com/hal-c2/ljos-play/blob/${head}/examples/snail-post/Main.qml#L3-L9`;
  expect(at(head)).toEqual({ link: "Lines 3–9 at 0123456", href: blob });
  expect(at(`${head}-dirty`)).toEqual({ link: "Lines 3–9 at 0123456-dirty", href: blob });
  // Files whose commit the build could not read link nowhere.
  expect(at(null)).toEqual({ link: "", href: "" });
});

// A repository of the test's own to fetch ljos-play from, with no
// network, and its head.
function playRemote(markers = MARKERS) {
  const remote = scratch("play-remote-");
  for (const marker of markers) write(remote, marker);
  const git = (...args) => execFileSync("git", ["-c", "user.name=site", "-c", "user.email=site@example.invalid", ...args], { cwd: remote, encoding: "utf8" }).trim();
  git("init", "-q");
  git("add", "-A");
  git("commit", "-q", "-m", "play");
  return { remote, head: git("rev-parse", "HEAD") };
}

// A cache directory left part-made (a file deleted by hand) does not
// fail every later build: the fetch goes in beside it, under a name of
// its own, and later builds find that one. The part-made one is left as
// it is, since no build ever moves or removes a cache entry another
// build may be reading.
test("a part-made ljos-play cache is fetched again, not left to fail every build", () => {
  const { remote, head } = playRemote();
  const target = scratch("play-target-");
  const cache = join(target, "ljos-play");
  const partial = join(cache, head);
  write(partial, `${PLAY.from.module}/qmldir`);
  const env = { CARGO_TARGET_DIR: target, LJOS_PLAY_REMOTE: `file://${remote}` };
  const { dir, problem } = findLjosPlayDir(env, head);
  expect(problem).toBeUndefined();
  expect(dir.startsWith(join(cache, `${head}.`)), dir).toBe(true);
  for (const marker of MARKERS) expect(existsSync(join(dir, marker)), marker).toBe(true);
  expect(MARKERS.filter((marker) => existsSync(join(partial, marker))), "the part-made one is left as it was").toEqual([`${PLAY.from.module}/qmldir`]);
  expect(findLjosPlayDir({ ...env, LJOS_PLAY_REMOTE: "file:///nowhere" }, head), "a later build finds it, fetching nothing").toEqual({ dir });
  expect(readdirSync(cache).sort(), "no fetch left behind").toEqual([head, basename(dir)].sort());
});

// A commit that lacks a file the showcase runs (a pin set to the wrong
// commit, a mirror that is behind) is reported, naming what is missing,
// and nothing is published: a fetch that is not whole would never be
// found again, so every later build would fetch and keep another copy.
test("a fetch that lacks what the showcase runs is reported, and leaves nothing in the cache", () => {
  const missing = PLAY.from.example;
  const { remote, head } = playRemote(MARKERS.filter((marker) => marker !== missing));
  const target = scratch("play-target-");
  const cache = join(target, "ljos-play");
  const env = { CARGO_TARGET_DIR: target, LJOS_PLAY_REMOTE: `file://${remote}` };
  for (const build of ["first", "second"]) {
    const { dir, problem } = findLjosPlayDir(env, head);
    expect(dir, `${build} build`).toBeUndefined();
    expect(problem, `${build} build`).toContain(missing);
    expect(problem, `${build} build`).toContain("LJOS_PLAY_DIR");
    expect(existsSync(cache) ? readdirSync(cache) : [], `${build} build leaves no cache entry`).toEqual([]);
  }
});

// A warm cache entry someone edited (the example changed by hand) still
// holds every marker, but what the build would place from it is not the
// pin's tree: it is not used, so no edit is published under the pin. A
// fetch goes in beside it, and the edited entry is left as it is, since
// a build may be reading it. The whole entry then serves later builds
// with no network.
test("an edited ljos-play cache entry is not published under the pin", () => {
  const { remote, head } = playRemote();
  const target = scratch("play-target-");
  const cache = join(target, "ljos-play");
  const env = { CARGO_TARGET_DIR: target, LJOS_PLAY_REMOTE: `file://${remote}` };
  const first = findLjosPlayDir(env, head);
  expect(first).toEqual({ dir: join(cache, head) });
  const original = readFileSync(join(first.dir, PLAY.from.example));
  write(first.dir, PLAY.from.example, "edited\n");
  for (const marker of MARKERS) expect(existsSync(join(first.dir, marker)), marker).toBe(true);
  const { dir, problem } = findLjosPlayDir(env, head);
  expect(problem).toBeUndefined();
  expect(dir.startsWith(join(cache, `${head}.`)), dir).toBe(true);
  expect(readFileSync(join(dir, PLAY.from.example))).toEqual(original);
  expect(readFileSync(join(first.dir, PLAY.from.example), "utf8"), "the edited entry is left as it was").toBe("edited\n");
  expect(findLjosPlayDir({ ...env, LJOS_PLAY_REMOTE: "file:///nowhere" }, head), "a later build finds the whole one, fetching nothing").toEqual({ dir });
  // A file added beside the module's, ignored or not, is placed too.
  write(dir, `${PLAY.from.module}/Added.qml`);
  expect(findLjosPlayDir({ ...env, LJOS_PLAY_REMOTE: "file:///nowhere" }, head).problem, "an entry with a file added is not used either").toMatch(/could not fetch/);
});

// A user's own Git settings (core.autocrlf=true, a smudge filter named
// in their attributes) do not reach the fetched files: the cache holds
// the commit's bytes, so the entry is the pin's tree and later builds
// find it with no network, instead of an offline build failing and an
// online one fetching again every time.
test("a user's line-ending and filter settings do not change the fetched ljos-play", () => {
  const { remote, head } = playRemote();
  const target = scratch("play-target-");
  const cache = join(target, "ljos-play");
  const env = { CARGO_TARGET_DIR: target, LJOS_PLAY_REMOTE: `file://${remote}` };
  const home = scratch("play-gitconfig-");
  write(home, "attributes", "* filter=spoil\n");
  write(home, "config", `[core]\n\tautocrlf = true\n\teol = crlf\n\tattributesFile = ${join(home, "attributes")}\n[filter "spoil"]\n\tsmudge = sed s/^/spoilt/\n`);
  const saved = process.env.GIT_CONFIG_GLOBAL;
  process.env.GIT_CONFIG_GLOBAL = join(home, "config");
  try {
    const first = findLjosPlayDir(env, head);
    expect(first).toEqual({ dir: join(cache, head) });
    for (const marker of MARKERS) expect(readFileSync(join(first.dir, marker), "utf8"), marker).toBe("1\n");
    expect(findLjosPlayDir({ ...env, LJOS_PLAY_REMOTE: "file:///nowhere" }, head), "a later build finds it, fetching nothing").toEqual(first);
    expect(readdirSync(cache), "no second copy").toEqual([head]);
  } finally {
    if (saved === undefined) delete process.env.GIT_CONFIG_GLOBAL;
    else process.env.GIT_CONFIG_GLOBAL = saved;
  }
});

// Builds sharing a target, started together on a part-made cache: each
// is given a whole checkout, and each one handed out stays whole after
// every build is done (none was moved or removed under its reader).
test("builds sharing a part-made ljos-play cache each get a checkout no other takes away", async () => {
  const { remote, head } = playRemote();
  const target = scratch("play-target-");
  const partial = join(target, "ljos-play", head);
  write(partial, `${PLAY.from.module}/qmldir`);
  const env = { ...process.env, CARGO_TARGET_DIR: target, LJOS_PLAY_REMOTE: `file://${remote}` };
  delete env.LJOS_PLAY_DIR;
  const module = new URL("../scripts/ljos-play-dir.mjs", import.meta.url).href;
  const script = `const { findLjosPlayDir } = await import(${JSON.stringify(module)}); console.log(JSON.stringify(findLjosPlayDir(process.env, ${JSON.stringify(head)})));`;
  const build = () =>
    new Promise((done, failed) =>
      execFile(process.execPath, ["--input-type=module", "-e", script], { env }, (error, stdout, stderr) => (error ? failed(new Error(`${error.message}\n${stderr}`)) : done(JSON.parse(stdout)))),
    );
  const results = await Promise.all(Array.from({ length: 4 }, build));
  for (const { dir, problem } of results) {
    expect(problem).toBeUndefined();
    for (const marker of MARKERS) expect(existsSync(join(dir, marker)), `${dir}: ${marker}`).toBe(true);
  }
  expect(MARKERS.filter((marker) => existsSync(join(partial, marker))), "the part-made one is left as it was").toEqual([`${PLAY.from.module}/qmldir`]);
});

// The build places ljos-play's files fresh: its module's folder is what
// ljos-play's has, with the licence, and nothing left from before; the
// example is the file itself, byte for byte.
test("the build places ljos-play's files as they are, and nothing ljos-play no longer has", () => {
  const play = scratch("play-placed-");
  write(play, `${PLAY.from.module}/qmldir`, "module LjosPlay\nWorld 1.0 World.qml\n");
  write(play, `${PLAY.from.module}/World.qml`, "import QtQuick\nItem {}\n");
  write(play, `${PLAY.from.module}/notes/skip.md`);
  write(play, PLAY.from.example, "import QtQuick\nimport LjosPlay\nWorld {}\n");
  write(play, "LICENSE", "MIT License\n");
  const into = scratch("play-into-");
  write(into, `${PLAY.module}/Gone.qml`);
  write(into, `${PLAY.example}/Old.qml`);
  placePlay(play, into);
  expect(readdirSync(join(into, PLAY.module)).sort()).toEqual(["LICENSE", "World.qml", "qmldir"]);
  expect(readdirSync(join(into, PLAY.example))).toEqual(["Main.qml"]);
  expect(readFileSync(join(into, PLAY.example, "Main.qml"))).toEqual(readFileSync(join(play, PLAY.from.example)));
  // Without the module or the example there is nothing to run: said, by path.
  const empty = scratch("play-empty-");
  write(empty, "LICENSE");
  expect(() => placePlay(empty, scratch("play-into-"))).toThrow();
  // The editor's project: the example first, as Main.qml, the module's
  // files after it, and the commit they are.
  const project = projectOf(() => "coloured", "c0ffee", into);
  expect(project.commit).toBe("c0ffee");
  expect(project.files.map((file) => file.path)).toEqual(["Main.qml", `${PLAY.module}/World.qml`, `${PLAY.module}/qmldir`]);
  expect(project.files[0].rich).toBe("coloured");
});

// What this build placed, as the built site carries it: the pin's files,
// byte for byte (Git's name for each is the one ljos-play's tree has at
// the pin, where the cache holds it), named as the commit they are, from
// a checkout under ljos-play's licence. That the build places the licence
// beside the module is the placing test's, above. The source is the
// build's own where this machine has it (LJOS_PLAY_DIR, or the cache
// entry for the pin), else fetched as a build fetches it; a machine with
// neither (offline, a fresh cache) cannot compare and says why. The build
// itself already refuses files that are not the pin's tree
// (scripts/ljos-play-dir.mjs), and the other tests here read only dist/.
test("the placed example and engine are ljos-play's files at the pin, with its licence", async () => {
  const { commit, files } = await published();
  const { dir, problem } = findLjosPlayDir();
  test.skip(problem !== undefined, `no ljos-play source to compare dist/ with: ${problem}`);
  expect(readFileSync(join(dir, "LICENSE"), "utf8")).toMatch(/MIT License/);
  expect(commit, "the commit the build placed from").toBe(ljosPlayRev(dir));
  // The editor compiles the module's QML and its qmldir, beside the example.
  const theirs = readdirSync(join(dir, PLAY.from.module), { withFileTypes: true })
    .filter((entry) => entry.isFile() && (/\.(?:qml|ljos)$/.test(entry.name) || entry.name === "qmldir"))
    .map((entry) => entry.name)
    .sort();
  expect(theirs).toContain("qmldir");
  expect(files.map((file) => file.path)).toEqual(["Main.qml", ...theirs.map((name) => `${PLAY.module}/${name}`)]);
  const from = (path) => (path === "Main.qml" ? PLAY.from.example : join(PLAY.from.module, basename(path)));
  for (const file of files) expect(blobOf(Buffer.from(file.code, "utf8")), file.path).toBe(blobOf(readFileSync(join(dir, from(file.path)))));
  if (!process.env.LJOS_PLAY_DIR && existsSync(join(dir, ".git"))) {
    const tree = execFileSync("git", ["-C", dir, "rev-parse", `HEAD:${PLAY.from.example}`], { encoding: "utf8" }).trim();
    expect(blobOf(Buffer.from(files[0].code, "utf8"))).toBe(tree);
    expect(execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], { encoding: "utf8" }).trim()).toBe(pinned());
    expect(commit).toBe(pinned());
  }
});

// MIT asks for ljos-play's notice to go with copies of its files, and
// the built site carries them (its engine and example, compiled and as
// the editor's text): its licence is published beside them, ljos-play's
// own. CI's test job gets dist/ without building, so the ignored bundle
// is not there: the published file is compared with ljos-play's source
// when that is at hand, as the source comparison above does.
test("the built site carries ljos-play's licence with its files", () => {
  const published = join(dist, PLAY.module, "LICENSE");
  expect(existsSync(published), published).toBe(true);
  const text = readFileSync(published, "utf8");
  expect(text).toMatch(/MIT License/);
  expect(text).toMatch(/Copyright/);
  const { dir, problem } = findLjosPlayDir();
  if (problem === undefined) expect(readFileSync(published)).toEqual(readFileSync(join(dir, "LICENSE")));
});

// No committed file names a type of the example's: a checkout not yet
// built has none of it, and `ljos check` of it (CI's, before the build)
// still checks everything else. The frame imports the example when it
// asks, through play.js.
test("the frame imports ljos-play's example when it asks, from where the build places it", () => {
  const later = readFileSync(join(here, "bundle/Showcase/play.js"), "utf8");
  const native = readFileSync(join(here, "bundle/Showcase/play.native.js"), "utf8");
  expect(later).toContain('import("./play/snail-post/Main.qml")');
  expect(native).toContain('Qt.resolvedUrl("play/snail-post/Main.qml")');
  const ignored = readFileSync(join(here, ".gitignore"), "utf8");
  for (const placed of [`bundle/${PLAY.module}/`, "bundle/Showcase/play/"]) expect(ignored).toContain(placed);
});

test("with no script, the engine stands in its own words: its lines coloured as code, each linked to them at the commit, its capture beside", async ({ browser }) => {
  expect(engines.length).toBeGreaterThan(0);
  const code = await quoted();
  const { commit } = await published();
  if (!process.env.LJOS_PLAY_DIR) expect(commit, "a build from the cache places the pin").toBe(pinned());
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width, height: 900 } });
    try {
      const page = await context.newPage();
      await page.goto(route);
      for (const engine of engines) {
        const { example } = engine;
        await expect(page.getByRole("heading", { level: 3, name: engine.heading })).toBeVisible();
        await expect(page.getByText(prose(engine.line)).filter({ visible: true })).toHaveCount(1);
        await expect(page.getByRole("link", { name: engine.label })).toHaveAttribute("href", engine.href);
        const blocks = await page.evaluate(() =>
          [...document.querySelectorAll("#app .qq-rich")].map((block) => ({
            text: block.innerText.replace(/\u00a0/g, " ").replace(/\n+$/, ""),
            tokens: block.querySelectorAll("[class*=tok-]").length,
            invalid: block.querySelectorAll(".tok-invalid").length,
          })),
        );
        for (const snippet of example.snippets) {
          const [from, to] = snippet.lines;
          const block = blocks.find((one) => one.text === cut(code, snippet.lines));
          expect(block, `lines ${from}–${to} as written`).toBeTruthy();
          expect(block.tokens, `lines ${from}–${to} coloured`).toBeGreaterThan(0);
          expect(block.invalid, `lines ${from}–${to} read as QML`).toBe(0);
          await expect(page.getByText(prose(snippet.says)).filter({ visible: true })).toHaveCount(1);
          // At the commit the build ran, as the built site carries it
          // (no checkout read here): the pin's, or a given checkout's head
          // (its clean commit in the href when it is dirty), or none.
          const lines = page.getByRole("link", { name: new RegExp(`^Lines ${from}–${to} at `) });
          if (commit === null) await expect(lines, "no commit, no link").toHaveCount(0);
          else {
            const clean = commit.replace(/-dirty$/, "");
            await expect(page.getByRole("link", { name: `Lines ${from}–${to} at ${clean.slice(0, 7)}${clean === commit ? "" : "-dirty"}`, exact: true })).toHaveAttribute(
              "href",
              `https://github.com/${example.repository}/blob/${clean}/${example.path}#L${from}-L${to}`,
            );
          }
        }
        // An example that runs in the page stands as its picture in the
        // frame it will run in (DemoFrame); one that does not, as its set.
        const capture = page.locator(`#app ${example.live ? "" : "picture "}img[src$="showcase/media/${example.capture.name}.png"]`).filter({ visible: true });
        await expect(capture).toHaveCount(1);
        await expect(capture).toHaveAttribute("alt", example.capture.alt);
        await expect(page.getByText(prose(example.capture.shows)).filter({ visible: true })).toHaveCount(1);
      }
    } finally {
      await context.close();
    }
  }
});

// The first app's recording, in the page as the reader has it.
const recording = (page) => page.locator("#app video").first();
const playing = (page) => recording(page).evaluate((video) => !video.paused && video.currentTime > 0);

test("where motion is allowed, the recording plays muted and looping, and Pause pauses it", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  try {
    const page = await context.newPage();
    await page.goto(route);
    await page.waitForSelector(hydrated);
    await expect.poll(() => playing(page), { timeout: 10_000 }).toBe(true);
    expect(await recording(page).evaluate((video) => [video.muted, video.loop, video.currentSrc.endsWith(".webm")])).toEqual([true, true, true]);
    // Faded in over the poster, not cut to.
    await expect.poll(() => recording(page).evaluate((video) => Number(getComputedStyle(video.closest("[data-ljos-item]") ?? video).opacity))).toBe(1);
    await page.getByRole("button", { name: /^Pause the recording of / }).first().click();
    await expect.poll(() => recording(page).evaluate((video) => video.paused)).toBe(true);
    await expect(page.getByRole("button", { name: /^Play the recording of / }).first()).toBeVisible();
  } finally {
    await context.close();
  }
});

test("under reduced motion the poster stays until the reader presses Play", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  try {
    const page = await context.newPage();
    await page.goto(route);
    await page.waitForSelector(hydrated);
    await page.waitForTimeout(1500);
    const still = await page.evaluate(() => [...document.querySelectorAll("#app video")].every((video) => video.paused));
    expect(still).toBe(true);
    await page.getByRole("button", { name: /^Play the recording of / }).first().click();
    await expect.poll(() => playing(page), { timeout: 10_000 }).toBe(true);
    await expect(page.getByRole("button", { name: /^Pause the recording of / }).first()).toBeVisible();
  } finally {
    await context.close();
  }
});

test("a recording pauses out of view and plays again once back", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 700 }, reducedMotion: "no-preference" });
  try {
    const page = await context.newPage();
    await page.goto(route);
    await page.waitForSelector(hydrated);
    await expect.poll(() => playing(page), { timeout: 10_000 }).toBe(true);
    await page.mouse.move(720, 400);
    for (let i = 0; i < 12; ++i) await page.mouse.wheel(0, 400);
    await expect.poll(() => recording(page).evaluate((video) => video.paused)).toBe(true);
    for (let i = 0; i < 12; ++i) await page.mouse.wheel(0, -400);
    await expect.poll(() => playing(page)).toBe(true);
  } finally {
    await context.close();
  }
});

// The first app's recording as it is asked for, in either format.
function fetches(page) {
  const asked = new Set();
  const name = `/showcase/media/${products[0].recording.name}`;
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith(`${name}.webm`) || path.endsWith(`${name}.mp4`)) asked.add(path);
  });
  return asked;
}

const poster = (page) => page.locator(`#app img[src$="/${products[0].recording.name}-poster.png"]`).first();

// The tab as the browser says it: hidden or shown.
const tab = (page, state) =>
  page.evaluate((state) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => state === "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);

test("a recording below the window isn't fetched until it is scrolled to", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 240 }, reducedMotion: "no-preference" });
  try {
    const page = await context.newPage();
    const asked = fetches(page);
    await page.goto(route);
    await page.waitForSelector(hydrated);
    const top = (await poster(page).boundingBox()).y;
    expect(top, "the frame starts below the window").toBeGreaterThan(240);
    await page.waitForTimeout(1500);
    expect([...asked], "none before it is seen").toEqual([]);
    await page.mouse.move(720, 120);
    await page.mouse.wheel(0, top - 80);
    await expect.poll(() => asked.size, { message: "one once it is seen" }).toBe(1);
    await expect.poll(() => playing(page), { timeout: 10_000 }).toBe(true);
  } finally {
    await context.close();
  }
});

test("a recording in a hidden tab isn't fetched until the tab is shown", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    });
    const asked = fetches(page);
    await page.goto(route);
    await page.waitForSelector(hydrated);
    await expect(poster(page), "the frame is in the window").toBeInViewport();
    await page.waitForTimeout(1500);
    expect([...asked], "none while the tab is hidden").toEqual([]);
    await tab(page, "visible");
    await expect.poll(() => asked.size, { message: "one once the tab is shown" }).toBe(1);
  } finally {
    await context.close();
  }
});

test("a recording pauses in a hidden tab and plays again once it is shown", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  try {
    const page = await context.newPage();
    await page.goto(route);
    await page.waitForSelector(hydrated);
    await expect.poll(() => playing(page), { timeout: 10_000 }).toBe(true);
    await tab(page, "hidden");
    await expect.poll(() => recording(page).evaluate((video) => video.paused)).toBe(true);
    await tab(page, "visible");
    await expect.poll(() => playing(page)).toBe(true);
  } finally {
    await context.close();
  }
});

test("a browser that plays no WebM is given the MP4", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      const can = HTMLMediaElement.prototype.canPlayType;
      HTMLMediaElement.prototype.canPlayType = function (type) {
        return type.startsWith("video/webm") ? "" : can.call(this, type);
      };
    });
    await page.goto(route);
    await page.waitForSelector(hydrated);
    await expect.poll(() => recording(page).evaluate((video) => video.currentSrc)).toMatch(/\.mp4$/);
  } finally {
    await context.close();
  }
});

for (const width of [390, 1440]) {
  for (const colorScheme of ["light", "dark"]) {
    test(`at ${width} in ${colorScheme}, the showcase fits, its captures ${width < 800 ? "one under another" : "side by side"}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme, reducedMotion: "reduce" });
      try {
        const page = await context.newPage();
        await page.goto(route);
        await page.waitForSelector(hydrated);
        // Every picture, heading, link and control of the page stands
        // inside the window: nothing to scroll sideways to.
        const overflow = await page.evaluate(() =>
          [...document.querySelectorAll('#app picture img, #app video, #app [role="heading"], #app a, #app [role="button"]')]
            .filter((node) => node.checkVisibility() && (node.getBoundingClientRect().right > innerWidth + 1 || node.getBoundingClientRect().left < -1))
            .map((node) => `${node.tagName} ${(node.getAttribute("aria-label") ?? node.textContent).slice(0, 40)} ${Math.round(node.getBoundingClientRect().right)}`),
        );
        expect(overflow).toEqual([]);
        const boxes = await page.evaluate(
          (names) => names.map((name) => [...document.querySelectorAll("#app picture img")].find((img) => img.getAttribute("src").endsWith(`/${name}.png`)).getBoundingClientRect().toJSON()),
          products[0].captures.map((capture) => capture.name),
        );
        for (let i = 1; i < boxes.length; ++i) {
          if (width < 800) expect(boxes[i].top).toBeGreaterThan(boxes[i - 1].bottom);
          else expect(Math.abs(boxes[i].top - boxes[0].top)).toBeLessThan(2);
        }
      } finally {
        await context.close();
      }
    });
  }
}
