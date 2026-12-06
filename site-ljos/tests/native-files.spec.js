// features/native.feature: every file the desktop's resolvers name is in
// the bundle. native-check.mjs opens only the pages it follows, so a
// resolver still naming a `.qml` file the move to `.ljos` took away
// (the Pantry's fallback shell, the Dispatch demo's board and list)
// passed it; here each one is resolved in node and looked for.
import { test, expect } from "@playwright/test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { DRAWN_WITH_MODULE, OWN } from "../scripts/components.mjs";
import { findLjosPlayDir } from "../scripts/ljos-play-dir.mjs";
import { findLjosUiDir } from "../scripts/ljos-ui-dir.mjs";
import { PLAY } from "../scripts/play.mjs";
import { demos, shippedBy } from "../scripts/pro.mjs";

const bundle = fileURLToPath(new URL("../bundle/", import.meta.url));

// Every file under the bundle whose name ends with one of `ends`.
function filesOf(dir, ends) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...filesOf(path, ends));
    else if (ends.some((end) => entry.name.endsWith(end))) out.push(path);
  }
  return out;
}
const natives = filesOf(bundle, [".native.js"]);
const named = (file) => relative(bundle, file);

// A QML JavaScript library run in node: its pragma and imports are no
// JavaScript. Qt.resolvedUrl answers a path beside the file, as the
// desktop resolves it against the library's own address.
function load(name, extra = {}) {
  const file = join(bundle, name);
  const context = vm.createContext({
    Promise,
    JSON,
    String,
    Error,
    fetch: () => Promise.reject(new Error("no fetch here")),
    console: { warn() {}, log() {} },
    Qt: {
      application: { arguments: ["ljos", "--site=/site"] },
      openUrlExternally() {},
      callLater() {},
      resolvedUrl: (path) => join(dirname(file), path),
    },
    ...extra,
  });
  vm.runInContext(readFileSync(file, "utf8").replace(/^\.(pragma|import) .*$/gm, ""), context);
  return context;
}

// The files the build places into the bundle (git-ignored, written fresh
// by each build) are looked for where the build takes them from, so the
// check holds where no build has run (CI's test job has only dist/), and
// a placed copy a build left here cannot stand in for one its source no
// longer has. Every other file is the bundle's own.
const checkout = (found, what) => {
  const { dir, problem } = found();
  if (problem) throw new Error(`${what}: ${problem}`);
  return dir;
};
function sourceOf(path) {
  const at = named(path);
  for (const demo of demos) {
    const placed = `Demos/${demo.dir}/`;
    if (!at.startsWith(placed)) continue;
    const rest = at.slice(placed.length);
    // A file the demo leaves behind is never placed, so it is missing.
    return shippedBy(demo)(rest) ? join(checkout(findLjosUiDir, "ljos-ui's examples"), demo.upstream.path, rest) : path;
  }
  if (at === `${PLAY.example}/Main.qml`) return join(checkout(findLjosPlayDir, "ljos-play"), PLAY.from.example);
  if (DRAWN_WITH_MODULE.some((file) => at === `Site/${file}`)) return join(OWN, at.slice("Site/".length));
  return path;
}
const missing = (paths) => paths.filter((path) => !existsSync(sourceOf(path))).map(named);

test("every file a desktop resolver names in so many words is in the bundle", () => {
  const paths = [];
  for (const file of natives) {
    for (const [, path] of readFileSync(file, "utf8").matchAll(/Qt\.resolvedUrl\("([^"]+)"\)/g)) paths.push(join(dirname(file), path));
  }
  expect(paths.length).toBeGreaterThan(0);
  expect(missing(paths)).toEqual([]);
});

// The resolvers that build a name rather than write it out, each with
// the names it is asked for. One not listed here fails the next test,
// so a new one is resolved here too.
const BUILT = {
  // The address of a bundle file from its name without a suffix, for
  // each name the bundle asks for (Demos/PantryDemo.ljos's fallback shell).
  "host.native.js": () => {
    const { desktop } = load("host.native.js");
    const asked = [];
    for (const file of filesOf(bundle, [".ljos", ".qml", ".js", ".ts"])) {
      for (const [, name] of readFileSync(file, "utf8").matchAll(/Host\.desktop\.ljos\("([^"]+)"\)/g)) asked.push(name);
    }
    expect(asked.length, "the bundle asks host.native.js for no file by name").toBeGreaterThan(0);
    return asked.map((name) => desktop.ljos(name));
  },
  // The Dispatch demo's shells: the board, the list, and the still poster's board.
  "Demos/boards.native.js": () => {
    const boards = load("Demos/boards.native.js");
    return [boards.sourceFor(() => "board"), boards.sourceFor(() => "list"), boards.still()];
  },
  // A JSON file the build writes beside it (review-later.json), not in the
  // bundle until a build; the name is written out where it is asked for.
  "Site/later.native.js": () => [],
  // A demo's or showcase entry's data file, read by the address its own
  // resolver gave (written out, so checked above).
  "Showcase/later.native.js": () => [],
  "Demos/pro-later.native.js": () => [],
};

test("every file a desktop resolver builds the name of is in the bundle", () => {
  const building = natives.filter((file) => /Qt\.resolvedUrl\((?!")/.test(readFileSync(file, "utf8"))).map(named).sort();
  expect(building, "a resolver that builds a name: add it to BUILT with the names it is asked for").toEqual(Object.keys(BUILT).sort());
  const paths = Object.values(BUILT).flatMap((resolve) => resolve());
  expect(missing(paths)).toEqual([]);
});
