// Ljós's macOS style, as ljos-ui has it (its
// features/controls/macos-button.feature): Qt ships the style only on
// macOS, drawn by the platform, so there is no Qt to measure these
// against; Ljós has it everywhere, and so does the web (#313).
import { expect, open, test } from "./open.js";

test("a flat, icon-only macOS button is a toolbar item, and the rest is Basic's", async ({ page }) => {
  await open(page, "macos");
  // `icon.name` is an SF Symbol, which no browser has: the icon is the
  // source's, 16 by 16.
  // The picture is fetched before its size is known.
  await expect.poll(() => page.evaluate(() => window.scene.toolbarReads())).toEqual([true, 0, 20, 20, 16, 16, false, "Sidebar", "Sidebar"]);
  expect(await page.evaluate(() => window.scene.plainReads())).toEqual([64, 21, 64, 21, 6, true]);
  // A control the style does not draw is Basic's, and resolves.
  expect(await page.evaluate(() => window.scene.boxText())).toBe("On");
});

test("Tab shows a flat macOS button's focus ring without a plate", async ({ page }) => {
  await open(page, "macos");
  await page.keyboard.press("Tab");
  await expect.poll(() => page.evaluate(() => window.scene.focusReads())).toEqual([true, true, 2, "#00000000"]);
});

test("a macOS button with text is as high as one without, and darkens held down", async ({ page }) => {
  await open(page, "macoslabelled");
  expect(await page.evaluate(() => window.scene.reads())).toEqual([21, 12]);
  // The held button is at 0, 50 in the scene, which is at the page's corner.
  await page.mouse.move(20, 70);
  await page.mouse.down();
  await expect.poll(() => page.evaluate(() => window.scene.heldReads())).toEqual([true, "#bdbdbd"]);
  await page.mouse.up();
});
