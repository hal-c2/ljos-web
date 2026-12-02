// `compat: "lower"` (docs/LJOS_WEB.md A35): a site's Qt QML lowered to
// Ljós's API before it compiles, as `ljos run --compat lower` lowers it
// (ljos-ui's ADR 0004), draws and acts as the same site built as written,
// on whichever kernel the run is on (`LJOS_KERNEL`). A group the pass
// cannot lower is built as written.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSite } from "../site.js";
import { bundle, compilerFile as qmlc } from "./bundle.js";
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

// Builds the fixture `name` with `compat`, opens it, and gives what it
// drew before and after a tap, and its scripts. Fails on anything the page
// logs as an error.
async function built(page, name, compat) {
  const made = bundle(name);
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
          await expect(page.getByText("taps 0", { exact: true })).toBeVisible();
          await expect(page.getByText("lowered", { exact: true })).toBeVisible();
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

test("a Qt site built under compat lower runs the same as built as written", async ({ page }) => {
  const kept = await built(page, "compat", "keep");
  const lowered = await built(page, "compat", "lower");
  expect(lowered.scripts, "the lowered site is compiled from the lowered QML").not.toEqual(kept.scripts);
  expect(lowered.before.equals(kept.before), "it draws the same before a tap").toBe(true);
  expect(lowered.after.equals(kept.after), "and after one").toBe(true);
});

test("a site whose group the pass cannot lower is built as written under compat lower", async ({ page }) => {
  const kept = await built(page, "compat-named", "keep");
  const lowered = await built(page, "compat-named", "lower");
  expect(lowered.scripts).toEqual(kept.scripts);
});

test("compat is keep or lower", async () => {
  const made = bundle("compat");
  try {
    await expect(buildSite({ dir: made.dir, out: made.out, qmlc, compat: "migrate" })).rejects.toThrow('compat is "keep" or "lower", not "migrate"');
  } finally {
    made.remove();
  }
});
