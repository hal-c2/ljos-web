// A repaint a face's Rust asks for is due, not done: it comes once, after
// the call that asked has ended and told what it changed and emitted
// (web/visual.js).
import { expect, open, test } from "./open.js";

test("repaints asked for in one call paint once, after what the call told", async ({ page }) => {
  await open(page, "repaintdue");
  const before = await page.evaluate(() => window.objects.draws.length);
  await page.evaluate(() => window.objects.due.poke());
  await page.evaluate(() => new Promise((done) => setTimeout(done, 0)));
  const { draws, heard } = await page.evaluate(() => window.objects);
  expect(draws.slice(before)).toEqual([{ calling: false, level: 1 }]);
  expect(heard).toEqual([before]);
});
