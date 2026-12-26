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

// Where what a handler changes settles at once: an object ended by a call.
for (const another of [false, true]) {
  test(`what a destruction handler unloads is there for those after it${another ? ", another in its place" : ""}`, async ({ page }) => {
    await open(page, "lastwordsinside");
    await page.evaluate((another) => {
      const { scene } = window;
      scene.another = another;
      scene.create("unloads");
      scene.took();
      scene.destroyMade();
    }, another);
    // Qt 6.11's; an old item with no properties left is warned of.
    await expect
      .poll(() => page.evaluate(() => [...window.scene.log]))
      .toEqual([
        ...["part.hold", "part.last", "part"].map((name) => `${name} 2`),
        ...["unloaded", "late reads 2", "host reads 2"].map((name) => `${name} 2`),
        ...(another ? ["new.hold 2", "new.last 2", "new 2"] : []),
      ]);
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

// Made while something else is, by it, and not its own.
for (const called of [false, true]) {
  test.describe(`what is made as another is, and is not its own, lives on: ${called ? "by a call" : "by a binding"}`, () => {
    const began = async (page, what) => {
      await open(page, "lastwordsapart");
      await page.evaluate(([what, called]) => (window.scene.begin(what, called), window.flush()), [what, called]);
    };
    // What is told by the time a moment has passed.
    const told = (page, how) =>
      page.evaluate(async (how) => {
        window.scene.took();
        window.scene[how]();
        window.flush();
        await new Promise((done) => setTimeout(done, 20));
        return [...window.scene.took()];
      }, how);

    test("a singleton", async ({ page }) => {
      await began(page, "single");
      expect(await told(page, "end")).toEqual(["inner 2"]);
      expect(await page.evaluate(() => window.scene.singled())).toBe("2 2");
    });

    test("what another object is given", async ({ page }) => {
      await began(page, "elsewhere");
      expect(await told(page, "end")).toEqual(["inner 2"]);
      expect(await page.evaluate(() => window.scene.made.v)).toBe(2);
      const last = await page.evaluate(() => {
        const { log } = window.scene;
        window.dispose();
        return [...log];
      });
      expect(last).toEqual(["given 2"]);
    });

    test("what a property holds, first read by what goes before it", async ({ page }) => {
      await began(page, "early");
      expect(await told(page, "drop")).toEqual(["inner 2"]);
      expect(await told(page, "end")).toEqual(["second 3"]);
    });
  });
}
