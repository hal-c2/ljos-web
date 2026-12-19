// Every name ljos-ui's type table gives a module of Ljós's API is one the
// web has: the runtime's, its QML, or a stand-in that says it is not in
// ljos-web yet where it is used. The table is the one of the commit the
// workspace pins (`qt_types`' `src/ljos.txt`), so a repin that brings a
// name the web lacks fails here, and not on a page that names it as a
// bundler's "is not exported".
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";

// The server with no Qt (`qtless.config.js`), as a site is built: the other
// one's Qt of fixtures has a QtQuick3D.Helpers of one file, which hides
// Ljós's own (`quick3d/`).
const port = Number(process.env.LJOS_WEB_PORT ?? 4174) + 1;
test.use({ baseURL: `http://127.0.0.1:${port}` });

const workspace = join(import.meta.dirname, "../../..");

// The table of the pinned ljos-ui, out of the checkout cargo has of it.
function table() {
  const metadata = JSON.parse(execFileSync("cargo", ["metadata", "--format-version", "1", "--locked"], { cwd: workspace, maxBuffer: 1 << 28, encoding: "utf8" }));
  const types = metadata.packages.find((each) => each.name === "qt_types");
  if (!types) throw new Error("the workspace's dependencies have no qt_types: which commit of ljos-ui is pinned is not known");
  return readFileSync(join(dirname(types.manifest_path), "src/ljos.txt"), "utf8");
}

// The names each module of Ljós's has, by its URI: the lines of its own
// directly under it (`\tName Module.Type`). A module's `import` line and
// its `impl` modules, which no file of Ljós's API names, are not.
function ljosModules(text) {
  const modules = new Map();
  let at = null;
  for (const line of text.split("\n")) {
    const head = /^module (\S+)$/.exec(line);
    if (head) {
      at = /^Ljos(\.|$)/.test(head[1]) && !/\.impl$/.test(head[1]) ? head[1] : null;
      if (at) modules.set(at, new Set());
      continue;
    }
    const named = /^\t([A-Za-z_]\w*) \S+$/.exec(line);
    if (at && named && named[1] !== "import") modules.get(at).add(named[1]);
  }
  return modules;
}

test("each name a module of Ljós's has in ljos-ui's type table is one the web has", async ({ page }) => {
  // Each module compiles its QML the first time it is asked for.
  test.setTimeout(300_000);
  const modules = ljosModules(table());
  expect(modules.size).toBeGreaterThan(10);
  await page.goto("/");
  const lacking = {};
  for (const [uri, names] of modules) {
    const exported = await page.evaluate(async (url) => {
      try {
        return Object.keys(await import(url));
      } catch (error) {
        return String(error);
      }
    }, `/@id/ljos-web/${uri.replaceAll(".", "/")}`);
    if (typeof exported === "string") lacking[uri] = exported;
    else {
      const missing = [...names].filter((name) => !exported.includes(name)).sort();
      if (missing.length > 0) lacking[uri] = missing;
    }
  }
  expect(lacking).toEqual({});
});
