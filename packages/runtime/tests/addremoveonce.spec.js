// `onAdd` and `onRemove` of a row are told once, whatever its list or grid is
// a type of: one that declares something of its own is a type made of the
// view, and so is a component of one (scenes/addremoveonce.qml). As Qt 6.11,
// where these two views alone have the signals: a PathView, a TableView and a
// TreeView attach neither.
import { expect, open, test } from "./open.js";

const kinds = ["", " with a property", " with a signal", " with a function"];
const views = ["list", "grid"].flatMap((view) => [...kinds.map((kind) => view + kind), `type of a ${view}`, `type of a type of a ${view}`]);

// What each view's delegates logged.
async function told(page, change) {
  const log = await page.evaluate(async (change) => {
    const { letters, log } = window.objects;
    log.length = 0;
    for (const [name, ...given] of change) letters[name](...given);
    await new Promise((resolve) => setTimeout(resolve));
    await new Promise((resolve) => setTimeout(resolve));
    return log.slice();
  }, change);
  const by = Object.fromEntries(views.map((view) => [view, []]));
  for (const line of log) {
    const [view, what] = line.split(": ");
    (by[view] ??= []).push(what);
  }
  for (const lines of Object.values(by)) lines.sort();
  return by;
}

const each = (...lines) => Object.fromEntries(views.map((view) => [view, lines.flatMap((line) => [line, `heard ${line}`]).sort()]));

test("a row tells once that it was added, and once that it was removed, in every type of a list and a grid", async ({ page }) => {
  await open(page, "addremoveonce&still");
  expect(await told(page, [["append", { name: "d" }]])).toEqual(each("add d"));
  expect(await told(page, [["insert", 1, { name: "e" }]])).toEqual(each("add e"));
  expect(await told(page, [["remove", 0]])).toEqual(each("remove a"));
  expect(await told(page, [["remove", 1, 2]])).toEqual(each("remove b", "remove c"));
  expect(await told(page, [["clear"]])).toEqual(each("remove e", "remove d"));
});
