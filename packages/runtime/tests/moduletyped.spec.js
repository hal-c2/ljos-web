// A property typed with a type a TypeScript module declares is held as a
// `var` is (ljos-ui docs/DIALECT.md §4.4): undefined until something sets it,
// so `Scene | undefined` holds what its type says (#274).
import { expect, open, test } from "./open.js";

test("a property of a module's type is undefined until set, and an object type of QML's is null", async ({ page }) => {
  await open(page, "moduletyped");
  expect(await page.evaluate(() => window.scene.unset())).toEqual([true, true, 3]);
});

test("a property of a module's type holds what it is given, and undefined again", async ({ page }) => {
  await open(page, "moduletyped");
  expect(await page.evaluate(() => window.scene.set(7))).toBe(7);
  expect(await page.evaluate(() => window.scene.cleared())).toBe(true);
});
