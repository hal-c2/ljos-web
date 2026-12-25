// DelegateChooser and DelegateChoice (QtQml.Models, and Ljos.Core, which
// `--compat lower` writes them as): what ljos-ui's
// features/models/delegate-chooser.feature says, with the values qml6
// (Qt 6.11) gives of scenes/delegatechooser.qml.
import { expect, open, test } from "./open.js";

const read = (page, ...names) => page.evaluate((names) => names.map((name) => (typeof window.scene[name] === "function" ? window.scene[name]() : window.scene[name])), names);
const call = (page, name, ...args) => page.evaluate(([name, args]) => window.scene[name](...args), [name, args]);

test("a Repeater's row has the delegate of the first choice it matches, and one no choice matches has none and still counts", async ({ page }) => {
  await open(page, "delegatechooser");
  expect(await read(page, "repeated", "made", "compared")).toEqual(["A0,D1,I2c", 3, "A0,B1,none"]);
  expect(await page.evaluate(() => window.scene.compared().split(",").length)).toBe(3);
});

test("a write of the chooser's role makes the row's delegate again, even of the value it had; another role's keeps it", async ({ page }) => {
  await open(page, "delegatechooser");
  await call(page, "setKind", 1, "a");
  expect(await read(page, "repeated", "made")).toEqual(["A0,A1,I2c", 4]);
  await call(page, "setKind", 0, "a");
  expect(await read(page, "repeated", "made")).toEqual(["A0,A1,I2c", 5]);
  await call(page, "setNumber", 0, 7);
  expect(await read(page, "made")).toEqual([5]);
});

// qml6 (Qt 6.12) makes the row again at the same value written through
// `set()` and through the element `get()` returns, as through
// `setProperty()`; another role's write at its value keeps it.
test("a write of the chooser's role through set() or the row's element makes the delegate again, even of the value it had", async ({ page }) => {
  await open(page, "delegatechooser");
  await call(page, "setKindBySet", 0, "a");
  expect(await read(page, "repeated", "made")).toEqual(["A0,D1,I2c", 4]);
  await call(page, "setKindOnElement", 0, "a");
  expect(await read(page, "repeated", "made")).toEqual(["A0,D1,I2c", 5]);
  await call(page, "setKindOnElement", 1, "a");
  expect(await read(page, "repeated", "made")).toEqual(["A0,A1,I2c", 6]);
  await call(page, "setNumberOnElement", 0, 1);
  expect(await read(page, "made")).toEqual([6]);
});

test("a choice by index is made with the delegate and kept when the row moves", async ({ page }) => {
  await open(page, "delegatechooser");
  await call(page, "insertFirst");
  expect(await read(page, "repeated", "made")).toEqual(["D0,A1,D2,I3c", 4]);
});

// qml6 (Qt 6.11): a chooser with no role makes none of its rows again
// when one of their roles is written.
test("a chooser with no role keeps its rows' delegates when a role is written", async ({ page }) => {
  await open(page, "delegatechooser");
  expect(await read(page, "byIndexed", "madeByIndex")).toEqual(["F0,E1,E2", 3]);
  await call(page, "setNumber", 0, 7);
  await call(page, "setKind", 1, "a");
  expect(await read(page, "byIndexed", "madeByIndex")).toEqual(["F0,E1,E2", 3]);
});

test("a new role takes effect when the rows are made again, not before", async ({ page }) => {
  await open(page, "delegatechooser");
  await call(page, "useRole", "n");
  expect(await read(page, "repeated", "made")).toEqual(["A0,D1,I2c", 3]);
  await call(page, "reset");
  expect(await read(page, "repeated")).toEqual(["D0,D1,I2c"]);
});

test("a number matches a role's number", async ({ page }) => {
  await open(page, "delegatechooser");
  await call(page, "useNumber");
  expect(await read(page, "compared")).toEqual(["other,two,other"]);
});

// What qml6 (Qt 6.11) chooses for each value against the scene's `rows`:
// two values are one when both read as the same whole number (a bool as 0
// or 1, a text of an integer with spaces around it), or as the same text (a
// bool as true or false, null as nothing); never by a fraction read from
// text, nor by a bool read from other words.
test("a choice's value matches a row's of another type as Qt's variants do", async ({ page }) => {
  await open(page, "delegatechooser");
  const wanted = [0, 1, 2, 2.5, true, false, "", "2", "2.5", "true", "abc"];
  const matched = [];
  for (const value of wanted) {
    await page.evaluate((value) => window.scene.probeFor(value), value);
    matched.push(await page.evaluate(() => window.scene.matched()));
  }
  expect(Object.fromEntries(wanted.map((value, at) => [JSON.stringify(value), matched[at]]))).toEqual({
    "0": ".x..........xx....x.....",
    "1": "..x...........x..x......",
    "2": "...x....x......x........",
    "2.5": "..........x.....x.......",
    "true": "..x...........x..x....x.",
    "false": ".x..........xx....x....x",
    '""': "x..................xx...",
    '"2"': "...x....x......x........",
    '"2.5"': "..........x.....x.......",
    '"true"': ".................x....x.",
    '"abc"': ".....................x..",
  });
});

// What qml6 (Qt 6.11) chooses for integers past 2^53 as text: a text's
// integer is read exactly, so two a double would round to one stay two; a
// number is compared with it as a double; one past 64 bits is text only.
// (Qt also matches "9007199254740992" with "-9223372036854775808", a
// conversion's slip that is not copied.)
test("a text's integer past 2^53 is matched exactly, and one past 64 bits as text", async ({ page }) => {
  await open(page, "delegatechooser");
  const wanted = ["9007199254740993", "9007199254740992", 9007199254740992, "99999999999999999999", "9223372036854775808", 2, "2"];
  const matched = [];
  for (const value of wanted) {
    await page.evaluate((value) => window.scene.probeBig(value), value);
    matched.push(await page.evaluate(() => window.scene.matched()));
  }
  expect(Object.fromEntries(wanted.map((value, at) => [JSON.stringify(value), matched[at]]))).toEqual({
    '"9007199254740993"': "x....x.",
    '"9007199254740992"': ".x.....",
    "9007199254740992": "xx...x.",
    '"99999999999999999999"': "..x....",
    '"9223372036854775808"': "....x..",
    "2": "......x",
    '"2"': "......x",
  });
});

test("an Instantiator, a ListView and a GridView take a chooser, and make a row's delegate again when its role changes", async ({ page }) => {
  await open(page, "delegatechooser");
  expect(await read(page, "instantiated", "listed", "gridded")).toEqual(["A0,D1", "A0,B1,D2", "A0,B1,D2"]);
  await call(page, "setViewed", 1, "a");
  await page.evaluate(() => window.objects.clock?.advance?.(50));
  expect(await read(page, "listed", "gridded", "instantiated")).toEqual(["A0,A1,D2", "A0,A1,D2", "A0,A1"]);
});

// qml6 (Qt 6.12) of scenes/chooser3d.qml: a Repeater3D's row that no choice
// matches counts and has no node, from the start or once a write of its
// role leaves it unmatched, and the nodes of the others are its children.
test("a Repeater3D's row that no choice matches has no node, and its others are its children still", async ({ page }) => {
  await open(page, "chooser3d");
  expect(await call(page, "read")).toEqual({ count: 3, objects: ["A0", null, "B2"], children: "rep", own: "A0,B2" });
  await call(page, "setKind", 0, "z");
  expect(await call(page, "read")).toEqual({ count: 3, objects: [null, null, "B2"], children: "rep", own: "B2" });
  // The scene is drawn again with the node gone, and nothing is said.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await call(page, "setKind", 0, "a");
  expect((await call(page, "read")).objects).toEqual(["A0", null, "B2"]);
});

// What runs while a row is made again can take the row away: the remade
// delegate's Component.onCompleted, or a handler of the old item's
// removal. The row's objects then go with it, and nothing is added for a
// row that is gone.
test("a row taken away while its delegate is made again keeps nothing of it", async ({ page }) => {
  await open(page, "chooserremade");
  await page.evaluate(() => (window.scene.dropOnMake = true));
  await call(page, "setKind", 0, "a");
  expect(await read(page, "repeated", "held")).toEqual(["B0", "B0"]);
});

test("a Repeater whose itemRemoved clears its model while a row is made again adds nothing", async ({ page }) => {
  await open(page, "chooserremade");
  await page.evaluate(() => {
    window.scene.clearOnRemoved = true;
    window.scene.log = "";
  });
  await call(page, "setKind", 0, "a");
  // The two that clear() takes are each told of from the first's place, as in
  // Qt 6.11.
  expect(await read(page, "repeated", "held", "log")).toEqual(["", "", "removed 0 removed 0 removed 0 "]);
});

test("an Instantiator whose objectRemoved clears its model while a row is made again adds nothing", async ({ page }) => {
  await open(page, "chooserremade");
  await page.evaluate(() => {
    window.scene.clearOnRemoved = true;
    window.scene.log = "";
  });
  await call(page, "setObjectKind", 0, "a");
  expect(await read(page, "log")).toEqual(["objectRemoved 0 objectRemoved 0 "]);
});
