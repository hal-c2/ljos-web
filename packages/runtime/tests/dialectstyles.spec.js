// Ljós's own styles, Ljos.Controls.<Style>, from a file of Ljós's API: each
// is copied from ljos-ui's crates/ljos_styles at the commit `controls/` is
// (controls/LJOS_UI.json), and what is expected is what the native engine
// answers for the same QML there, in features/controls/styles.
import { expect, open, test } from "./open.js";
import { pixels } from "./pixels.js";

const read = (page, names) =>
  page.evaluate(
    (names) => Object.fromEntries(names.map((path) => [path, path.split(".").reduce((at, name) => at[name], window.objects)])),
    names,
  );

test("Ljos.Controls.Material draws its buttons and fields at M3's sizes", async ({ page }) => {
  await open(page, "dialectmaterial");
  expect(await read(page, ["save.implicitHeight", "save.primary", "remove.destructive", "field.implicitHeight"])).toEqual({
    "save.implicitHeight": 40,
    "save.primary": true,
    "remove.destructive": true,
    "field.implicitHeight": 56,
  });
  await expect(page.getByRole("button", { name: "Save" })).toBeVisible();
  // The ripple the buttons draw is the style's own, which spreads from
  // where the press was (`pressX`), not the runtime's of Qt's Material
  // (`anchor`), which a file of no look still has.
  const ripple = () =>
    page.evaluate(() => {
      const seen = new Set();
      const find = (item) => {
        if (!item || typeof item !== "object" || seen.has(item)) return null;
        seen.add(item);
        if ("spread" in item && "ink" in item && "pressX" in item) return item;
        for (const child of Array.from(item.children ?? [])) {
          const found = find(child);
          if (found) return found;
        }
        return null;
      };
      const found = find(window.objects.save);
      return found && { pressX: Math.round(found.pressX), pressY: Math.round(found.pressY), spread: found.spread };
    });
  expect(await ripple()).toMatchObject({ spread: 0 });
  const box = await page.getByRole("button", { name: "Save" }).boundingBox();
  await page.mouse.move(box.x + 10, box.y + 8);
  await page.mouse.down();
  await expect.poll(async () => (await ripple()).spread).toBeGreaterThan(0);
  expect(await ripple()).toMatchObject({ pressX: 10, pressY: 8 });
  await page.mouse.up();
});

test("Ljos.Controls.Fluent draws its buttons at WinUI's height", async ({ page }) => {
  await open(page, "dialectfluent");
  expect(await read(page, ["save.implicitHeight", "save.primary", "more.subtle"])).toEqual({
    "save.implicitHeight": 32,
    "save.primary": true,
    "more.subtle": true,
  });
  await expect(page.getByRole("button", { name: "Save" })).toBeVisible();
});

test("Ljos.Controls.macOS draws a primary push button filled, 21 tall", async ({ page }) => {
  await open(page, "dialectmacos");
  expect(await read(page, ["save.implicitHeight", "save.filled"])).toEqual({ "save.implicitHeight": 21, "save.filled": true });
  await expect(page.getByRole("button", { name: "OK" })).toBeVisible();
});

test("Ljos.Controls.iOS fills only the primary button", async ({ page }) => {
  await open(page, "dialectios");
  expect(await read(page, ["save.filled", "plain.filled"])).toEqual({ "save.filled": true, "plain.filled": false });
  await expect(page.getByRole("button", { name: "Save" })).toBeVisible();
});

test("Ljos.Controls.Windows draws its buttons at the system's 23", async ({ page }) => {
  await open(page, "dialectwindows");
  expect(await read(page, ["save.implicitHeight", "save.primary"])).toEqual({ "save.implicitHeight": 23, "save.primary": true });
  await expect(page.getByRole("button", { name: "Save" })).toBeVisible();
});

test("Ljos.Controls.LiquidGlass's Glass frosts the picture beneath it", async ({ page }) => {
  await open(page, "dialectglass");
  const [black, white, underBlack, underWhite] = (await pixels(page, [[5, 50], [2, 50], [101, 50], [98, 50]])).map((colour) =>
    colour.split(" ").map(Number),
  );
  // Outside the glass the stripes are as they are.
  expect(black).toEqual([0, 0, 0]);
  expect(white).toEqual([255, 255, 255]);
  // Under it, black and white stripes are blurred towards one another.
  const apart = Math.max(...underBlack.map((channel, each) => Math.abs(channel - underWhite[each])));
  expect(apart, `${underBlack} beside ${underWhite}`).toBeLessThan(64);
  expect(underBlack[0]).toBeGreaterThan(0);
  expect(underWhite[0]).toBeLessThan(255);
});

// ljos-ui's features/controls/styles/appearance.feature: what an app asks
// of a subtree (`Appearance.dark`) is the scheme each look draws what is
// in it with, and what no item sets is the look's theme's. On-surface is
// MaterialTheme's for the seed #6750a4, #1c1b1f light and #e4e1e7 dark;
// iOS's label is UIKit's, black and white.
test("an appearance set on an item is the appearance of what is in it, in Material and iOS", async ({ page }) => {
  await open(page, "dialectappearance");
  const colours = () =>
    page.evaluate(() => {
      const o = window.objects;
      return {
        outside: String(o.outside.color),
        inside: String(o.inside.color),
        deeper: String(o.deeper.color),
        plain: String(o.plain.color),
        dark: String(o.dark.color),
        reads: o.reads.dark,
      };
    });
  expect(await colours()).toEqual({
    outside: "#1c1b1f",
    inside: "#e4e1e7",
    deeper: "#1c1b1f",
    plain: "#000000",
    dark: "#ffffff",
    reads: true,
  });
  await page.evaluate(() => (window.objects.night = true));
  await expect.poll(async () => (await colours()).deeper).toBe("#e4e1e7");
  expect((await colours()).outside).toBe("#1c1b1f");
});
