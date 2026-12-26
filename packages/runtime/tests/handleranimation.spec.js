// `onGo: NumberAnimation { }`: an animation given to a signal handler in place
// of a script. What is expected is what Qt 6.11 (`qml6`) said of the same
// scene: the animation is made once, with the object whose handler it is, and
// the signal starts it.
import { expect, open, test } from "./open.js";

const read = (page) => page.evaluate(() => window.scene.read());
const advance = (page, ms) => page.evaluate((ms) => window.clock.advance(ms), ms);
const step = (page, name) => page.evaluate((name) => window.scene.step(name), name);

// What the scene settles to with nothing asked of it: its own completion, the
// signal an animation gave as it was complete itself, a change (the blue
// square's width) and a Loader's `loaded` have each run theirs.
const SETTLED = { a: [0, 0], b: [100, 80, 40], cells: [0, 0], used: [0, 0], loader: 70, keyed: 0, area: 1, made: [1, 1], busy: false, script: 0 };

async function settled(page) {
  await open(page, "handleranimation&still");
  await advance(page, 400);
  expect(await read(page)).toEqual(SETTLED);
}

test("animations given to handlers run on what comes as the object is made", async ({ page }) => {
  await open(page, "handleranimation&still");
  expect(await read(page)).toMatchObject({ made: [1, 1], b: [0, 0, 20], loader: 0 });
  await advance(page, 400);
  expect(await read(page)).toEqual(SETTLED);
});

test("the signal starts the animation it is given, made once and among nobody's children", async ({ page }) => {
  await settled(page);
  const held = await page.evaluate(() => window.scene.held());
  await step(page, "go");
  expect(await read(page)).toEqual({ ...SETTLED, busy: true });
  await advance(page, 50);
  expect((await read(page)).a[0]).toBeCloseTo(50, 0);
  // While it runs the signal does nothing more.
  await step(page, "go");
  await advance(page, 60);
  expect(await read(page)).toEqual({ ...SETTLED, a: [100, 0] });
  // Once it has ended it runs again, and is the one it was.
  await page.evaluate(() => window.scene.back());
  await step(page, "go");
  expect(await read(page)).toEqual({ ...SETTLED, busy: true });
  await advance(page, 110);
  expect(await read(page)).toEqual({ ...SETTLED, a: [100, 0] });
  expect(await page.evaluate(() => window.scene.held())).toEqual(held);
  // The two squares, the two cells and their Repeater, the card, the Loader,
  // the item with the keys and the mouse area.
  expect(held).toEqual([9, 9, 0]);
});

test("a list of them all start, and so do a component's own and its user's", async ({ page }) => {
  await settled(page);
  await step(page, "both");
  expect(await read(page)).toEqual({ ...SETTLED, script: 1 });
  await step(page, "turned");
  await advance(page, 110);
  expect(await read(page)).toEqual({ ...SETTLED, script: 1, a: [0, 50], used: [30, 60] });
});

test("each delegate has its own", async ({ page }) => {
  await settled(page);
  await step(page, "lit");
  await advance(page, 110);
  expect(await read(page)).toEqual({ ...SETTLED, cells: [100, 200] });
});

test("an attached handler and one of a group start theirs", async ({ page }) => {
  await settled(page);
  await page.keyboard.press("a");
  await advance(page, 110);
  expect(await read(page)).toEqual({ ...SETTLED, keyed: 90 });
  await page.mouse.move(350, 250);
  await page.mouse.down();
  await page.mouse.move(370, 250, { steps: 4 });
  await advance(page, 110);
  expect(await read(page)).toEqual({ ...SETTLED, keyed: 90, area: 2 });
  await page.mouse.up();
});

// A layer's binding makes the object, and the next one is refused, which
// leaves the property that object: it outlives the binding that made it, and
// so do its bindings and the animation of its handler, whichever way the
// binding made it.
test.describe("under a layer", () => {
  test.use({ told: [/Unable to assign QObject to Rectangle$/] });

  for (const [how, title] of [
    ["called", "by calling its type"],
    ["component", "as a component"],
    ["within", "by a component of another"],
  ]) {
    test(`an object made ${title} keeps its bindings and its handler's animation`, async ({ page }) => {
      await open(page, "handlerlayered&still");
      const x = () => page.evaluate(() => window.scene.made.x);
      await page.evaluate((how) => {
        window.over = window.layered(how);
        window.flush();
        window.object = window.scene.made;
      }, how);
      await advance(page, 20);
      await page.evaluate(() => {
        const { plain } = window.scene.named;
        window.over.set({ binding: () => plain });
        window.flush();
      });
      await advance(page, 20);
      expect(await page.evaluate(() => window.scene.made === window.object), "kept").toBe(true);
      const width = await page.evaluate(() => {
        window.scene.pick = 30;
        window.flush();
        return window.object.width;
      });
      expect(width, "its binding is followed").toBe(30);
      await page.evaluate(() => window.object.go());
      await advance(page, 50);
      expect(await x()).toBeCloseTo(50, 0);
      await advance(page, 60);
      expect(await x()).toBe(100);
    });
  }
});

test("a delegate's onRemove animation holds its row until it has run", async ({ page }) => {
  await open(page, "handlerremove&still");
  await advance(page, 20);
  const shown = () => page.evaluate(() => window.scene.shown());
  const log = () => page.evaluate(() => window.scene.log);
  expect(await shown()).toEqual([["a", 0, 1], ["b", 20, 1], ["c", 40, 1]]);
  await page.evaluate(() => window.scene.remove(1));
  await advance(page, 50);
  const half = await shown();
  expect(half.map(([name, y]) => [name, y])).toEqual([["a", 0], ["b", 20], ["c", 40]]);
  expect(half[1][2]).toBeCloseTo(0.5, 1);
  expect(await log()).toEqual([]);
  await advance(page, 100);
  expect(await shown()).toEqual([["a", 0, 1], ["c", 20, 1]]);
  expect(await log()).toEqual(["b gone at 0"]);
});
