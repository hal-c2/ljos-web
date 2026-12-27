import { expect, open, test } from "./open.js";

// Where an item is that is written in a positioner or a layout and has
// another parent, now or later: as Qt 6.11 and native Ljós say it, at the
// start, after one `next()` and after two (scenes/parents.qml).
const PLACES = [
  ["Column still", "[0 0 20 20] in there, box 100 140 2", "[0 0 20 20] in there, box 100 140 2", "[0 0 20 20] in there, box 100 140 2"],
  ["Column own", "[3 4 20 20] in outside, box 50 40 1", "[3 4 20 20] in outside, box 50 40 1", "[3 4 20 20] in outside, box 50 40 1"],
  ["Column bound", "[0 0 20 20] in outside, box 50 40 1", "[0 40 20 20] in box, box 50 60 2", "[0 40 20 20] in outside, box 50 40 1"],
  ["Column set", "[0 40 20 20] in box, box 50 67 3", "[0 40 20 20] in outside, box 50 47 2", "[0 47 20 20] in box, box 50 67 3"],
  ["Column into", "[3 40 20 20] in box, box 50 60 2", "[3 40 20 20] in box, box 50 60 2", "[3 40 20 20] in box, box 50 60 2"],
  ["Column empty", "[0 0 0 0] in box, box 50 40 2", "[0 0 20 20] in outside, box 50 40 1", "[0 0 20 20] in outside, box 50 40 1"],

  ["Row still", "[0 0 20 20] in there, box 150 100 2", "[0 0 20 20] in there, box 150 100 2", "[0 0 20 20] in there, box 150 100 2"],
  ["Row own", "[3 4 20 20] in outside, box 50 40 1", "[3 4 20 20] in outside, box 50 40 1", "[3 4 20 20] in outside, box 50 40 1"],
  ["Row bound", "[0 0 20 20] in outside, box 50 40 1", "[50 0 20 20] in box, box 70 40 2", "[50 0 20 20] in outside, box 50 40 1"],
  ["Row set", "[50 0 20 20] in box, box 77 40 3", "[50 0 20 20] in outside, box 57 40 2", "[57 0 20 20] in box, box 77 40 3"],
  ["Row into", "[50 4 20 20] in box, box 70 40 2", "[50 4 20 20] in box, box 70 40 2", "[50 4 20 20] in box, box 70 40 2"],
  ["Row empty", "[0 0 0 0] in box, box 50 40 2", "[0 0 20 20] in outside, box 50 40 1", "[0 0 20 20] in outside, box 50 40 1"],

  ["Grid still", "[0 0 20 20] in there, box 100 140 2", "[0 0 20 20] in there, box 100 140 2", "[0 0 20 20] in there, box 100 140 2"],
  ["Grid own", "[3 4 20 20] in outside, box 50 40 1", "[3 4 20 20] in outside, box 50 40 1", "[3 4 20 20] in outside, box 50 40 1"],
  ["Grid bound", "[0 0 20 20] in outside, box 50 40 1", "[0 40 20 20] in box, box 50 60 2", "[0 40 20 20] in outside, box 50 40 1"],
  ["Grid set", "[0 40 20 20] in box, box 50 67 3", "[0 40 20 20] in outside, box 50 47 2", "[0 47 20 20] in box, box 50 67 3"],
  ["Grid into", "[0 40 20 20] in box, box 50 60 2", "[0 40 20 20] in box, box 50 60 2", "[0 40 20 20] in box, box 50 60 2"],
  ["Grid empty", "[0 0 0 0] in box, box 50 40 2", "[0 0 20 20] in outside, box 50 40 1", "[0 0 20 20] in outside, box 50 40 1"],

  ["Flow still", "[0 0 20 20] in there, box 100 140 2", "[0 0 20 20] in there, box 100 140 2", "[0 0 20 20] in there, box 100 140 2"],
  ["Flow own", "[3 4 20 20] in outside, box 50 40 1", "[3 4 20 20] in outside, box 50 40 1", "[3 4 20 20] in outside, box 50 40 1"],
  ["Flow bound", "[0 0 20 20] in outside, box 50 40 1", "[0 40 20 20] in box, box 50 60 2", "[0 40 20 20] in outside, box 50 40 1"],
  ["Flow set", "[0 40 20 20] in box, box 50 60 3", "[0 40 20 20] in outside, box 57 40 2", "[0 40 20 20] in box, box 57 60 3"],
  ["Flow into", "[0 40 20 20] in box, box 50 60 2", "[0 40 20 20] in box, box 50 60 2", "[0 40 20 20] in box, box 50 60 2"],
  ["Flow empty", "[0 0 0 0] in box, box 50 40 2", "[0 0 20 20] in outside, box 50 40 1", "[0 0 20 20] in outside, box 50 40 1"],

  ["ColumnLayout still", "[0 0 20 20] in there, box 100 145 2", "[0 0 20 20] in there, box 100 145 2", "[0 0 20 20] in there, box 100 145 2"],
  ["ColumnLayout own", "[3 4 20 20] in outside, box 50 40 1", "[3 4 20 20] in outside, box 50 40 1", "[3 4 20 20] in outside, box 50 40 1"],
  ["ColumnLayout bound", "[0 0 20 20] in outside, box 50 40 1", "[0 45 20 20] in box, box 50 65 2", "[0 45 20 20] in outside, box 50 40 1"],
  ["ColumnLayout set", "[0 45 20 20] in box, box 50 77 3", "[0 45 20 20] in outside, box 50 52 2", "[0 57 20 20] in box, box 50 77 3"],
  ["ColumnLayout into", "[0 45 20 20] in box, box 50 65 2", "[0 45 20 20] in box, box 50 65 2", "[0 45 20 20] in box, box 50 65 2"],
  ["ColumnLayout empty", "[0 45 0 0] in box, box 50 45 2", "[0 45 20 20] in outside, box 50 40 1", "[0 45 20 20] in outside, box 50 40 1"],

  ["RowLayout still", "[0 0 20 20] in there, box 155 100 2", "[0 0 20 20] in there, box 155 100 2", "[0 0 20 20] in there, box 155 100 2"],
  ["RowLayout own", "[3 4 20 20] in outside, box 50 40 1", "[3 4 20 20] in outside, box 50 40 1", "[3 4 20 20] in outside, box 50 40 1"],
  ["RowLayout bound", "[0 0 20 20] in outside, box 50 40 1", "[55 10 20 20] in box, box 75 40 2", "[55 10 20 20] in outside, box 50 40 1"],
  ["RowLayout set", "[55 10 20 20] in box, box 87 40 3", "[55 10 20 20] in outside, box 62 40 2", "[67 10 20 20] in box, box 87 40 3"],
  ["RowLayout into", "[55 10 20 20] in box, box 75 40 2", "[55 10 20 20] in box, box 75 40 2", "[55 10 20 20] in box, box 75 40 2"],
  ["RowLayout empty", "[55 20 0 0] in box, box 55 40 2", "[55 20 20 20] in outside, box 50 40 1", "[55 20 20 20] in outside, box 50 40 1"],

  ["GridLayout still", "[0 0 20 20] in there, box 100 145 2", "[0 0 20 20] in there, box 100 145 2", "[0 0 20 20] in there, box 100 145 2"],
  ["GridLayout own", "[3 4 20 20] in outside, box 50 40 1", "[3 4 20 20] in outside, box 50 40 1", "[3 4 20 20] in outside, box 50 40 1"],
  ["GridLayout bound", "[0 0 20 20] in outside, box 50 40 1", "[0 45 20 20] in box, box 50 65 2", "[0 45 20 20] in outside, box 50 40 1"],
  ["GridLayout set", "[0 45 20 20] in box, box 50 77 3", "[0 45 20 20] in outside, box 50 52 2", "[0 57 20 20] in box, box 50 77 3"],
  ["GridLayout into", "[0 45 20 20] in box, box 50 65 2", "[0 45 20 20] in box, box 50 65 2", "[0 45 20 20] in box, box 50 65 2"],
  ["GridLayout empty", "[0 45 0 0] in box, box 50 45 2", "[0 45 20 20] in outside, box 50 40 1", "[0 45 20 20] in outside, box 50 40 1"],

  ["StackLayout still", "[0 0 20 20] hidden in there, box 100 100 2", "[0 0 20 20] hidden in there, box 100 100 2", "[0 0 20 20] hidden in there, box 100 100 2"],
  ["StackLayout own", "[3 4 20 20] in outside, box 50 40 1", "[3 4 20 20] in outside, box 50 40 1", "[3 4 20 20] in outside, box 50 40 1"],
  ["StackLayout bound", "[0 0 20 20] in outside, box 50 40 1", "[0 0 20 20] hidden in box, box 50 40 2", "[0 0 20 20] hidden in outside, box 50 40 1"],
  ["StackLayout set", "[0 0 20 20] hidden in box, box 50 40 3", "[0 0 20 20] hidden in outside, box 50 40 2", "[0 0 20 20] hidden in box, box 50 40 3"],
  ["StackLayout into", "[3 4 20 20] hidden in box, box 50 40 2", "[3 4 20 20] hidden in box, box 50 40 2", "[3 4 20 20] hidden in box, box 50 40 2"],
  ["StackLayout empty", "[0 0 0 0] hidden in box, box 50 40 2", "[0 0 20 20] hidden in outside, box 50 40 1", "[0 0 20 20] hidden in outside, box 50 40 1"],
];

test("an item that names another parent has its place from that one alone", async ({ page }) => {
  await open(page, "parents");
  const said = [];
  for (let step = 0; step < 3; step++) {
    said.push(await page.evaluate(() => window.scene.all()));
    await page.evaluate(() => window.scene.next());
  }
  const expected = [0, 1, 2].map((step) => PLACES.map(([name, ...places]) => `${name}: ${places[step]}`));
  expect(said).toEqual(expected);
});

// A Repeater's rows whose delegate names a parent: elsewhere, the Repeater's
// own, one of the two by the row, and one a script gives. Then a row more,
// and then one row left. As native Ljós says; Qt 6.11 says the same but puts
// the last item before the rows after the one that is elsewhere.
const ROWS = [
  [
    "away: 0 away, 0 away, 0 away; after 40, box 80, outside 4",
    "same: 40, 60, 80; after 100, box 140, outside 4",
    "some: 40, 0 away, 60; after 80, box 120, outside 4",
    "script: 40, 60, 80; after 100, box 140, outside 4",
  ],
  [
    "away: 0 away, 0 away, 0 away; after 40, box 80, outside 4",
    "same: 40, 60, 80; after 100, box 140, outside 4",
    "some: 40, 120, 60; after 80, box 140, outside 4",
    "script: 40, 60 away, 60; after 80, box 120, outside 4",
  ],
  [
    "away: 0 away, 0 away, 0 away; after 40, box 80, outside 4",
    "same: 40, 60, 80; after 100, box 140, outside 4",
    "some: 40, 120 away, 60; after 80, box 120, outside 4",
    "script: 40, 120, 60; after 80, box 140, outside 4",
  ],
  [
    "away: 0 away, 0 away, 0 away, 0 away; after 40, box 80, outside 5",
    "same: 40, 60, 80, 100; after 120, box 160, outside 5",
    "some: 40, 0 away, 60, 80; after 100, box 140, outside 5",
    "script: 40, 60, 80, 100; after 120, box 160, outside 5",
  ],
  [
    "away: 0 away; after 40, box 80, outside 1",
    "same: 40; after 60, box 100, outside 1",
    "some: 40; after 60, box 100, outside 1",
    "script: 40; after 60, box 100, outside 1",
  ],
];

test("a Repeater's row that names another parent has its place from that one alone", async ({ page }) => {
  await open(page, "parentrows");
  const said = [];
  for (let step = 0; step < ROWS.length; step++) {
    if (step) await page.evaluate((step) => window.scene.next(step), step);
    said.push(await page.evaluate(() => window.scene.all()));
  }
  expect(said).toEqual(ROWS);
});

// What a Repeater, a Loader, a view or an Instantiator made goes with it from
// wherever it is shown, and so does what is inside it: put there by its own
// `parent`, a script, a ParentChange or a LayoutItemProxy. The same in Qt 6.11.
test("an item shown in another parent is gone from there once what made it is", async ({ page }) => {
  await open(page, "parentgone");
  await page.evaluate(() => window.scene.next());
  expect(await page.evaluate(() => window.scene.all())).toEqual([
    "repeated: 3 in it, 45 high",
    "loaded: 1 in it, 20 high",
    "listed: 2 in it, 40 high",
    "instantiated: 2 in it, 40 high",
    "nested: 2 in it, 40 high",
    "moved: 1 in it, 20 high",
    "changed: 1 in it, 20 high",
    "proxied: 1 in it, 20 high",
    "created: 1 in it, 20 high",
  ]);
  await page.evaluate(() => window.scene.next());
  await expect.poll(() => page.evaluate(() => window.scene.all())).toEqual([
    "repeated: 1 in it, 5 high",
    "loaded: 0 in it, 0 high",
    "listed: 0 in it, 0 high",
    "instantiated: 0 in it, 0 high",
    "nested: 0 in it, 0 high",
    "moved: 0 in it, 0 high",
    "changed: 0 in it, 0 high",
    "proxied: 0 in it, 20 high",
    "created: 0 in it, 0 high",
  ]);
});

// The same in Qt 6.11, but for `some`, whose last item comes before the row
// after the one elsewhere.
test("what counts, sizes or shows its children leaves out one that names another parent", async ({ page }) => {
  await open(page, "parentmore");
  await expect.poll(() => page.evaluate(() => window.scene.all())).toEqual([
    "made [3 0 20 20] after [0 40 50 40] box 50,80,2",
    "rows [0 0 20 20] [0 0 20 20] in outside after [0 40 50 40] box 50,80",
    "some [0 40 20 20] [0 0 20 20] [0 60 20 20] after [0 80 50 40] box 120",
    "stack 2 [0 0 20 20] second [0 0 50 40]",
    "filling [0 0 20 20] [0 0 50 200] box 50,40",
    "rect 50,40",
    "flick 40 [0 300 20 20]",
  ]);
});

// As native Ljós: Qt 6.11 leaves the ones from the Column, the Row, the Grid
// and the Flow undrawn wherever they go.
test("an item a positioner left out is drawn where it is moved to", async ({ page }) => {
  await open(page, "parentdrawn");
  const shown = () => page.evaluate(() => window.scene.items.map((item) => getComputedStyle(item.$node).visibility));
  expect(await shown()).toContain("hidden");
  await page.evaluate(() => window.scene.next());
  await expect.poll(shown).toEqual(Array(8).fill("visible"));
});

// However it leaves the Column it was declared in, and shown only then.
test("an item a Column left out is drawn wherever it is taken to", async ({ page }) => {
  await open(page, "parentways");
  const seen = () =>
    page.evaluate(() =>
      Object.entries(window.scene.items).map(([way, { parent, $node }]) => `${way}: in ${parent?.objectName}, ${getComputedStyle($node).visibility}`),
    );
  expect(await seen()).toEqual(["parent", "ParentChange", "LayoutItemProxy", "StackView"].map((way) => `${way}: in , hidden`));
  await page.evaluate(() => window.scene.next());
  await expect
    .poll(seen)
    .toEqual(["parent: in there, visible", "ParentChange: in there, visible", "LayoutItemProxy: in proxy, visible", "StackView: in stack, visible"]);
});
