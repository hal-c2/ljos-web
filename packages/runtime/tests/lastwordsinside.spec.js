// What is inside an object that ends is told of it (`onDestruction`) while its
// properties still work, whatever made it, and in Qt 6.11's order: of what one
// component has, what is in an object before it; then of the components made in
// it, the last made first. A handler that reads a property first of all, once
// it is disposed, is warned of (`RUN_WITH_DISPOSED_OWNER`), which fails a test.
import { expect, open, test } from "./open.js";

const ORDER = {
  nested: "third second first a1 a2 a b outer",
  filed: "foot given z holder part.hold part.last part use",
  loading: "host,in row1,row1,in row0,row0,inline",
  loaded: "item third second first a1 a2 a b outer",
  listed: "listed",
  instantiated: "instance",
  maker: "dad kid",
  moved: "moved",
  boxed: "button",
};

const said = (what, n) => {
  const names = ORDER[what].includes(",") ? ORDER[what].split(",") : ORDER[what].split(" ");
  return names.map((name) => `${name} ${n}`);
};

for (const what of Object.keys(ORDER)) {
  test(`what a loaded object has inside is told of its end: ${what}`, async ({ page }) => {
    await open(page, "lastwordsinside");
    await page.evaluate((what) => window.scene.begin(what), what);
    const told = await page.evaluate(() => {
      window.scene.took();
      window.scene.end();
      return [...window.scene.took()];
    });
    expect(told).toEqual(said(what, 2));
    // And once.
    expect(await page.evaluate(() => [...window.scene.took()])).toEqual([]);
  });
}

test("what `destroy()` ends tells what it has inside", async ({ page }) => {
  await open(page, "lastwordsinside");
  await page.evaluate(() => {
    window.scene.create();
    window.scene.destroyMade();
  });
  await expect.poll(() => page.evaluate(() => [...window.scene.log])).toEqual(said("nested", 2));
});

test("what is in a page is told as the page ends", async ({ page }) => {
  await open(page, "lastwordsinside");
  const told = await page.evaluate(() => {
    const { scene } = window;
    scene.begin("nested");
    scene.took();
    const { log } = scene;
    window.dispose();
    return [...log];
  });
  expect(told).toEqual(["in root 1", "root 1", ...said("nested", 1)]);
});
