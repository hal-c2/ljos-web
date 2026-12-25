// The `index` of a delegate whose row its model says went: -1, which its
// bindings and handlers hear of before the view tells that it went. What is
// expected is what Qt 6.11 logs for the same scene, except where said, and
// that Qt's ListView and GridView destroy the last of the rows first.
import { expect, open, test } from "./open.js";

const removal = (page, kind) =>
  page.evaluate((kind) => {
    const { scene } = window;
    scene.make(kind);
    const said = [];
    scene.took();
    for (const work of [() => scene.remove(1, 1), () => scene.remove(0, 2), () => scene.clear()]) {
      work();
      said.push([...scene.took()]);
    }
    return said;
  }, kind);

// The indexes, then the bindings, then the rest.
const sorted = (steps) => {
  const of = (step) => (/^\S+ index /.test(step) ? 0 : /^\S+ bound /.test(step) ? 1 : 2);
  const until = steps.findIndex((step) => of(step) === 2);
  return [...steps.slice(0, until).sort((a, b) => of(a) - of(b)), ...steps.slice(until)];
};

// What the bindings and the handlers of `index` say, before what `goes` says
// of each row as it goes: its name, where it was and whether it was the
// current one. Qt, and the wasm kernel, tell of a row's bindings right after
// its index, and Solid of all the indexes first.
const heard = (goes) => [
  ["b index -1", "c index 1", "d index 2", "b bound i-1", "c bound i1", "d bound i2", ...goes(["b", 1, false])],
  ["a index -1", "c index -1", "d index 0", "a bound i-1", "c bound i-1", "d bound i0", ...goes(["a", 0, true], ["c", 0, false])],
  ["d index -1", "d bound i-1", ...goes(["d", 0, true])],
];
const removed = (...rows) => [...rows.map(([name, , current]) => `${name} removed -1 i-1 ${current}`), ...destroyed(...rows)];
const destroyed = (...rows) => rows.map(([name]) => `${name} destroyed -1`);
const told = (word) => (...rows) => rows.flatMap(([name, at]) => [`${name} ${word} ${at} -1 i-1`, `${name} destroyed -1`]);

const VIEWS = { list: removed, filtered: removed, grid: removed, path: destroyed, repeater: told("item"), instantiator: told("object") };

for (const [kind, goes] of Object.entries(VIEWS)) {
  test(`a removed row's index is -1 as it goes: ${kind}`, async ({ page }) => {
    await open(page, "removedindex");
    expect((await removal(page, kind)).map(sorted)).toEqual(heard(goes));
  });
}

test("a removed row's index is -1 by the names of the context too", async ({ page }) => {
  await open(page, "removedindex");
  const gone = "removed -1 -1 -1 -1";
  const said = await removal(page, "named");
  expect(said.map((steps) => steps.map((step) => step.replace(/^(at \S+) .*/, "$1")))).toEqual([
    ["at -1", "at 1", "at 2", gone],
    ["at -1", "at -1", "at 0", gone, gone],
    ["at -1", gone],
  ]);
});

test("an object an ObjectModel has no more has the index -1 as the view tells of it", async ({ page }) => {
  await open(page, "removedindex");
  const said = await page.evaluate(() => {
    const { scene } = window;
    scene.members();
    scene.view.forceLayout();
    scene.took();
    scene.view.its.remove(1, 2);
    return [...scene.took()];
  });
  expect(said).toEqual(["b at -1", "c at -1", "d at 1", "b removed -1 -1", "c removed -1 -1"]);
});

test("a row of a number goes with the index it had", async ({ page }) => {
  await open(page, "removedindex");
  const said = (await removal(page, "numbered")).map((steps) => steps.filter((step) => step.startsWith("destroyed")));
  expect(said).toEqual([["destroyed 3", "destroyed 2", "destroyed 1", "destroyed 0"], ["destroyed 2", "destroyed 1", "destroyed 0"], ["destroyed 0"]]);
});

// Qt 6.11 shows one row twice and keeps the removed one after this.
test("a handler of the index can change the model", async ({ page }) => {
  await open(page, "removedindex");
  const said = await page.evaluate(() => {
    const { scene } = window;
    scene.nest();
    const before = scene.rowsOf();
    scene.again = true;
    scene.remove(1, 1);
    return [before, scene.rowsOf()];
  });
  expect(said).toEqual(["a0@0 b1@20 c2@40 d3@60 current 2 c", "c0@0 d1@20 e2@40 current 0 c"]);
});

test("a view is laid out for no row its model has no more", async ({ page }) => {
  await open(page, "removedindex");
  const said = await page.evaluate(() => {
    const { scene } = window;
    scene.pair();
    scene.remove(1, 3);
    return [scene.heard, scene.undefineds, scene.view.first.count, scene.view.second.count];
  });
  expect(said).toEqual([13, 0, 3, 3]);
});
