// `onDestruction` of what a Loader or a model made is told while the object
// still has its properties: they are what they are by then, whoever read them
// before, as in Qt 6.11.
import { expect, open, test } from "./open.js";

const end = (page, which) =>
  page.evaluate((which) => {
    window.scene.took();
    window.scene.end(which);
    return [...window.scene.took()];
  }, which);

test("an object reads its properties as it is destroyed", async ({ page }) => {
  await open(page, "lastwords");
  expect(await end(page, "loader")).toEqual(["2 20"]);
  expect(await end(page, "rows")).toEqual(["3 30", "3 30"]);
  expect(await end(page, "objects")).toEqual(["4 40"]);
  expect(await end(page, "list")).toEqual(["5 50"]);
});

test.describe("where the handler throws", () => {
  test.use({ told: [[/at the end/], { option: true }] });

  test("the object goes all the same, and so do the rows after it", async ({ page }) => {
    await open(page, "lastwords");
    await page.evaluate(() => (window.scene.throwing = true));
    expect(await end(page, "rows")).toEqual(["2 20", "2 20"]);
    expect(await page.evaluate(() => [window.scene.rows.count, window.scene.rows.itemAt(0)])).toEqual([0, null]);
  });
});
