// `is` and `match` with a QML type (docs/DIALECT.md §4.18 of ljos-ui). The
// type is a value there: what is expected is what ljos-ui's engine answers.
import { expect } from "@playwright/test";
import { open, test } from "./open.js";

const ask = (page, name) => page.evaluate((name) => window.scene[name](), name);

test("a QML type in a pattern matches itself, and no object", async ({ page }) => {
  await open(page, "patterntypes");
  expect(await ask(page, "objects")).toEqual(Array(9).fill(false));
  expect(await ask(page, "others")).toEqual([false, false, false, false]);
  expect(await ask(page, "selves")).toEqual([true, true, true, true, false, true, true]);
  // A function is still asked.
  expect(await ask(page, "asked")).toEqual([true, false]);
  expect(await ask(page, "matched")).toBe("same");
});

test("no type of a module is called by a pattern that names it", async ({ page }) => {
  await open(page, "patternmodules");
  const { types, wrong } = await page.evaluate(() => window.objects.asked());
  expect(wrong).toEqual([]);
  expect(types).toBeGreaterThan(300);
});
