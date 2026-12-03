// A site whose project has `.ljos` files beside its `.qml` ones (ljos-ui's
// docs/DIALECT.md §4.23, docs/LJOS_WEB.md A35): a `.qml` file uses a
// `.ljos` one by name, a module's qmldir names a `.ljos` file, and a `.ljos`
// file uses a `.qml` one. Built as written and under `compat: "lower"`, on
// whichever kernel the run is on (`LJOS_KERNEL`), it draws the `.ljos`
// files and acts the same.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSite } from "../site.js";
import { bundle, compilerFile as qmlc } from "./bundle.js";
import { expect, serve, test } from "./served.js";

const BUILD = 60_000;
const PART = 15_000;

function scripts(out) {
  const assets = join(out, "assets");
  return readdirSync(assets)
    .filter((name) => name.endsWith(".js"))
    .sort()
    .map((name) => readFileSync(join(assets, name), "utf8"))
    .join("\n");
}

// Builds the fixture with `compat`, opens it, taps it, and gives what it
// drew before and after, and its scripts. Fails on anything the page logs
// as an error.
async function built(page, compat) {
  const made = bundle("ljos-files");
  try {
    await test.step(`build it with compat ${compat}`, () => buildSite({ dir: made.dir, out: made.out, qmlc, compat }), { timeout: BUILD });
    const server = await serve(made.out);
    try {
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
      await test.step("open the site", () => page.goto(`${server.origin}/`), { timeout: PART });
      const drawn = await test.step(
        "tap it",
        async () => {
          // Badge.ljos's label, set from Shell.qml, and Tool.ljos's, which
          // only Parts' qmldir names.
          await expect(page.getByText("taps 0", { exact: true })).toBeVisible();
          await expect(page.getByText("from a qmldir", { exact: true })).toBeVisible();
          const before = await page.screenshot({ clip: { x: 0, y: 0, width: 320, height: 200 } });
          await page.mouse.click(30, 30);
          await expect(page.getByText("taps 1", { exact: true })).toBeVisible();
          const after = await page.screenshot({ clip: { x: 0, y: 0, width: 320, height: 200 } });
          return { before, after };
        },
        { timeout: PART },
      );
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

test("a site with `.ljos` files beside its `.qml` ones builds, and draws them as written and lowered", async ({ page }) => {
  const kept = await built(page, "keep");
  const lowered = await built(page, "lower");
  expect(lowered.scripts, "the `.qml` files are lowered").not.toEqual(kept.scripts);
  expect(lowered.before.equals(kept.before), "it draws the same before a tap").toBe(true);
  expect(lowered.after.equals(kept.after), "and after one").toBe(true);
});
