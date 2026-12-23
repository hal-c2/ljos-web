// A state, a Binding, an animation and a script take over no property a
// file may not assign: ljos-ui's features/states/read-only-target.feature,
// for what is named as the program runs. What a file names itself is the
// compiler's to refuse: crates/ljos_web/tests/read_only.rs.
import { expect, open, test } from "./open.js";

test.use({ told: [/read-only/] });

const heard = new WeakMap();
const start = async (page) => {
  const said = [];
  heard.set(page, said);
  page.on("console", (message) => message.type() === "warning" && said.push(message.text()));
  await open(page, "readonly");
};
const said = (page) => heard.get(page);
const call = (page, name, ...args) => page.evaluate(([name, args]) => window.scene[name](...args), [name, args]);
const enter = (page, state) => page.evaluate((state) => void (window.scene.state = state), state);

for (const type of ["row", "column"])
  test(`a state that targets a ${type} keeps off its implicit width`, async ({ page }) => {
    await start(page);
    await enter(page, type);
    expect((await call(page, "sizes"))[type]).toBe(30);
    expect(said(page)).toEqual(['PropertyChanges: Cannot assign to read-only property "implicitWidth"']);
  });

test("a state and a Binding that target a read-only alias leave what it stands for", async ({ page }) => {
  await start(page);
  await enter(page, "alias");
  await page.evaluate(() => void (window.scene.bound = true));
  expect(await call(page, "sizes")).toEqual({ row: 30, column: 30, inner: 10, plain: 6 });
  expect(said(page).toSorted()).toEqual([
    "Binding: Property 'implicitWidth' on Row is read-only.",
    "Binding: Property 'size' on Item is read-only.",
    'PropertyChanges: Cannot assign to read-only property "size"',
  ]);
  await enter(page, "");
  expect(await call(page, "sizes")).toEqual({ row: 30, column: 30, inner: 10, plain: 5 });
});

for (const [name, property, on, kept] of [
  ["sized", "implicitWidth", "label", 0],
  ["aliased", "size", "holder", 10],
])
  test(`an animation that names a read-only ${property} moves the rest and leaves it`, async ({ page }) => {
    await start(page);
    await call(page, "start", name);
    await expect.poll(async () => (await call(page, "moved"))[on]).toEqual([kept, 40]);
    expect(said(page)).toEqual([`NumberAnimation: Cannot animate read-only property "${property}"`]);
  });

test("a view's transition moves the rest of the item it is for and leaves what is read-only", async ({ page }) => {
  await start(page);
  await call(page, "push");
  await expect.poll(() => call(page, "seen")).toEqual({ shut: 5, size: 10, plain: 1 });
  expect(said(page)).toEqual(['NumberAnimation: Cannot animate read-only property "shut"', 'NumberAnimation: Cannot animate read-only property "size"']);
});

for (const [state, warnings] of [
  ["to", ['NumberAnimation: Cannot animate read-only property "implicitWidth"']],
  ["from", []],
  ["value", ['PropertyAction: Cannot animate read-only property "implicitWidth"']],
  ["none", []],
])
  test(`a state's transition "${state}" on a read-only property leaves it`, async ({ page }) => {
    await start(page);
    await enter(page, state);
    await page.waitForTimeout(200);
    expect((await call(page, "moved")).label).toEqual([0, 9]);
    expect(said(page)).toEqual(warnings);
  });

test("a script's write of a read-only property throws, by the name that refuses it", async ({ page }) => {
  await start(page);
  const refused = (name) => `TypeError: Cannot assign to read-only property "${name}"`;
  expect(await call(page, "scripts")).toEqual([
    refused("implicitWidth"),
    refused("implicitHeight"),
    refused("shut"),
    refused("size"),
    refused("implicitWidth"),
    "written",
    "written",
  ]);
  expect((await call(page, "sizes")).inner).toBe(10);
});

test("an object is made with its read-only property given", async ({ page }) => {
  await start(page);
  expect(await call(page, "created")).toEqual([8, 9, 7]);
  expect(said(page)).toEqual([]);
});

test("a Behavior is set on what a file may give a value", async ({ page }) => {
  await start(page);
  expect(await call(page, "panelled")).toEqual([0.18, 3, 7, 10, 10, 5]);
  await call(page, "moves");
  await expect.poll(() => call(page, "arrived")).toEqual([1, 4, 8, 11, 11, 5, 30]);
  expect(said(page)).toEqual([]);
});
