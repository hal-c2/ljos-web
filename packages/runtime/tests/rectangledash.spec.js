// A Rectangle's border in dashes, `border.dash` and `border.dashOffset`:
// Ljós's own (Qt's Rectangle has none), so what it paints is ljos-ui's,
// pixel for pixel, as its features/items/rectangle-border-dash.feature
// pins it. Each box there is at 20, 20; here at its own corner of the
// window (scenes/rectangledash.qml), and its points moved with it.
import { expect, open, test } from "./open.js";
import { pixels } from "./pixels.js";

const RED = "255 0 0";
const BLACK = "0 0 0";
const BLUE = "0 0 255";

// The colours at the feature's points of a box placed at `x`, `y`.
const at = (page, [x, y], points) => pixels(page, points.map(([px, py]) => [px - 20 + x, py - 20 + y]));

test("a border's pattern is none until one is given, and reads back as written", async ({ page }) => {
  await open(page, "rectangledash");
  expect(await page.evaluate(() => [window.scene.dashes, window.scene.dashOffset, window.scene.dash, window.scene.gap])).toEqual([0, 0, 3, 1.5]);
});

test("a border with no pattern is solid, and one with a pattern is drawn in dashes and gaps", async ({ page }) => {
  await open(page, "rectangledash");
  expect(await at(page, [10, 20], [[25, 21], [33, 21]]), "no pattern").toEqual([RED, RED]);
  expect(
    await at(page, [140, 20], [[25, 21], [33, 21], [41, 21], [139, 30], [139, 36], [80, 40]]),
    "[2, 2]: on the top edge, on the right edge, and the middle",
  ).toEqual([RED, BLACK, RED, BLACK, RED, BLACK]);
  expect(await at(page, [270, 20], [[25, 21], [33, 21]]), "the fill between the dashes").toEqual([RED, BLUE]);
});

test("the offset moves the dashes along the border", async ({ page }) => {
  await open(page, "rectangledash");
  expect(await at(page, [10, 100], [[25, 21], [35, 21], [43, 21]])).toEqual([RED, RED, BLACK]);
});

test("changing the pattern repaints the border", async ({ page }) => {
  await open(page, "rectangledash");
  expect(await at(page, [140, 100], [[33, 21]]), "solid").toEqual([RED]);
  await page.evaluate(() => window.scene.setDash([2, 2]));
  await expect.poll(() => at(page, [140, 100], [[33, 21]]), { message: "dashed" }).toEqual([BLACK]);
  await page.evaluate(() => window.scene.setDash([]));
  await expect.poll(() => at(page, [140, 100], [[33, 21]]), { message: "solid again" }).toEqual([RED]);
});

test("the dashes go around rounded corners, and a corner rounded less than half the border keeps its round", async ({ page }) => {
  await open(page, "rectangledash");
  const [corner, middle, top] = await at(page, [270, 100], [[21, 21], [80, 40], [33, 21]]);
  expect([corner, middle], "outside the round corner, and the middle").toEqual([BLACK, BLACK]);
  expect(top, "a dash on the top edge").not.toBe(BLACK);
  // The first dash starts at the top left corner and runs on past the
  // top right one, which it fills, as round outside as a solid border.
  expect(await at(page, [140, 180], [[139, 20], [136, 23], [132, 21], [138, 30]])).toEqual([BLACK, RED, RED, RED]);
});

test("a border too wide to leave a line to dash is drawn solid", async ({ page }) => {
  await open(page, "rectangledash");
  expect(await at(page, [10, 180], [[25, 21], [33, 21], [80, 40], [139, 59]])).toEqual([RED, RED, RED, RED]);
});

test("the dashes keep their length whatever the corners: round at the top only, or rounded past the border's middle", async ({ page }) => {
  await open(page, "rectangledash");
  // What the path is told its length is (`pathLength`) against what it
  // measures: where they differ, the browser scales every dash and gap
  // by the one over the other.
  const lengths = await page.evaluate(() =>
    [...document.querySelectorAll("svg.qq-dash path")].map((path) => [Number(path.getAttribute("pathLength")), path.getTotalLength()]),
  );
  expect(lengths.length, "a path for each dashed box").toBeGreaterThan(0);
  for (const [told, measured] of lengths) expect(told, `a path ${measured.toFixed(1)} long`).toBeCloseTo(measured, 0);
});
