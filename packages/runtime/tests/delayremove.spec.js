// The attached `delayRemove` of a ListView's and a GridView's delegate
// (ljos-web#514). The places are Qt 6.11's for the same changes, but where
// a test says that they are not.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as plain } from "@playwright/test";
import { createServer } from "vite";
import qml from "../vite.js";
import { expect, open, test } from "./open.js";

const advance = (page, ms) => page.evaluate((ms) => window.clock.advance(ms), ms);
// Runs `body` with the scene's objects as `o` and `free(view, ...names)`,
// lets what it changed settle and gives what it returned.
const run = (page, body) =>
  page.evaluate(async (body) => {
    const o = window.objects;
    const item = (view, name) => [...o[view].contentItem.children].find((item) => item.objectName === name);
    const attached = (view, name) => item(view, name)[view === "grid" ? "GridView" : "ListView"];
    const free = (view, ...names) => names.forEach((name) => (attached(view, name).delayRemove = false));
    const result = new Function("o", "item", "attached", "free", body)(o, item, attached, free);
    await new Promise((resolve) => setTimeout(resolve));
    await new Promise((resolve) => setTimeout(resolve));
    return result;
  }, body);
const near = (value) => Math.round(value * 1000) / 1000;
// What is in a view, from its beginning on: `name index y`, and `x` in a
// grid.
const shown = async (page, view) => {
  const read = await page.evaluate((name) => {
    const view = window.objects[name];
    return [...view.contentItem.children].filter((item) => item.objectName).map(({ objectName, index, x, y }) => [objectName, index, x, y]);
  }, view);
  return read
    .sort((one, other) => one[3] - other[3] || one[2] - other[2])
    .map(([name, index, x, y]) => [name, index, ...(view === "grid" ? [near(x)] : []), near(y)].filter((part) => part !== undefined).join(" "));
};
const log = (page) => page.evaluate(() => window.objects.log.splice(0));

test("a list's row that was removed is where it was until its delayRemove is false", async ({ page }) => {
  await open(page, "delayremove&still");
  await log(page);
  await run(page, "o.letters.remove(2)");
  expect(await shown(page, "list")).toEqual(["a 0 0", "b 1 22", "c -1 44", "d 2 66", "e 3 88", "f 4 110"]);
  expect(await log(page)).toEqual(["removed c", "c true"]);
  expect(await run(page, "return [o.list.count, o.list.contentHeight, o.list.currentIndex]")).toEqual([5, 130, 0]);
  // A page may draw it going: what it is long is what the view has it be.
  await run(page, 'item("list", "c").height = 10');
  expect(await shown(page, "list")).toEqual(["a 0 0", "b 1 22", "c -1 44", "d 2 56", "e 3 78", "f 4 100"]);
  expect(await run(page, "return o.list.contentHeight")).toBe(120);
  await run(page, 'free("list", "c")');
  expect(await shown(page, "list")).toEqual(["a 0 0", "b 1 22", "d 2 44", "e 3 66", "f 4 88"]);
  expect(await log(page)).toEqual(["c false", "gone c"]);
  expect(await run(page, "return o.list.contentHeight")).toBe(108);
  // Not in the middle of what says so.
  await run(page, "o.letters.remove(0)");
  expect(await run(page, 'const row = item("list", "a"); row.ListView.delayRemove = false; return [row.y, row.color.toString(), o.log.splice(0)]')).toEqual([0, "#4682b4", ["removed a", "a true", "a false"]]);
  expect(await log(page)).toEqual(["gone a"]);
});

test("a grid's keeps its cell", async ({ page }) => {
  await open(page, "delayremove&still");
  await run(page, "o.cells.remove(2)");
  const held = ["a 0 0 0", "b 1 50 0", "c -1 0 20", "d 2 50 20", "e 3 0 40", "f 4 50 40"];
  expect(await shown(page, "grid")).toEqual(held);
  await run(page, 'item("grid", "c").height = 0');
  expect(await shown(page, "grid"), "however big it is").toEqual(held);
  expect(await run(page, "return [o.grid.count, o.grid.contentHeight]")).toEqual([5, 60]);
  await run(page, 'free("grid", "c")');
  expect(await shown(page, "grid")).toEqual(["a 0 0 0", "b 1 50 0", "d 2 0 20", "e 3 50 20", "f 4 0 40"]);
});

for (const [view, model] of [["list", "letters"], ["grid", "cells"]]) {
  const names = async (page) => (await shown(page, view)).map((line) => line.split(" ").slice(0, 2).join(" "));

  test(`rows that come to a ${view} where one is held come after it`, async ({ page }) => {
    await open(page, "delayremove&still");
    await run(page, `o.${model}.remove(2)`);
    await run(page, `o.${model}.insert(2, { name: "N", part: "1" })`);
    expect(await names(page)).toEqual(["a 0", "b 1", "c -1", "N 2", "d 3", "e 4", "f 5"]);
    await run(page, `o.${model}.insert(1, { name: "M", part: "1" })`);
    expect(await names(page)).toEqual(["a 0", "M 1", "b 2", "c -1", "N 3", "d 4", "e 5", "f 6"]);
    await run(page, `o.${model}.remove(0)`);
    await run(page, `o.${model}.insert(0, { name: "L", part: "1" })`);
    expect(await names(page)).toEqual(["a -1", "L 0", "M 1", "b 2", "c -1", "N 3", "d 4", "e 5", "f 6"]);
    await run(page, `free("${view}", "a", "c")`);
    expect(await names(page)).toEqual(["L 0", "M 1", "b 2", "N 3", "d 4", "e 5", "f 6"]);
  });

  test(`every row of a ${view} may be held, and what is appended comes after them`, async ({ page }) => {
    await open(page, "delayremove&still");
    await run(page, `o.${model}.remove(4)`);
    await run(page, `o.${model}.clear()`);
    const held = ["a -1", "b -1", "c -1", "d -1", "e -1", "f -1"];
    expect(await names(page)).toEqual(held);
    expect(await run(page, `return [o.${view}.count, o.${view}.currentIndex, o.${view}.currentItem]`)).toEqual([0, -1, null]);
    await run(page, `o.${model}.append({ name: "Z", part: "1" })`);
    expect(await names(page)).toEqual([...held, "Z 0"]);
    await run(page, `free("${view}", "b", "a", "f")`);
    expect(await names(page)).toEqual(["c -1", "d -1", "e -1", "Z 0"]);
    await run(page, `free("${view}", "c", "d", "e")`);
    expect(await shown(page, view)).toEqual([view === "grid" ? "Z 0 0 0" : "Z 0 0"]);
  });

  test(`what is held of a ${view} goes with its model or its delegate`, async ({ page }) => {
    await open(page, "delayremove&still");
    await run(page, `o.${model}.remove(1, 2)`);
    expect(await names(page)).toEqual(["a 0", "b -1", "c -1", "d 1", "e 2", "f 3"]);
    await log(page);
    await run(page, `o.${view}.model = o.numbers`);
    expect((await log(page)).filter((line) => line.startsWith("gone")).sort()).toEqual(["gone a", "gone b", "gone c", "gone d", "gone e", "gone f"]);
    expect((await names(page)).slice(0, 3)).toEqual(["r0 0", "r1 1", "r2 2"]);
    await run(page, "o.numbers.remove(0)");
    expect((await names(page)).slice(0, 3)).toEqual(["r0 -1", "r1 0", "r2 1"]);
    await run(page, `o.${view}.delegate = null`);
    expect(await names(page)).toEqual([]);
  });

  // Qt leaves some of the rows that moved where they were.
  test(`the rows of a ${view} move around one that is held`, async ({ page }) => {
    await open(page, "delayremove&still");
    await run(page, `o.${model}.remove(2)`);
    await run(page, `o.${model}.move(0, 4, 1)`);
    expect(await names(page)).toEqual(["b 0", "c -1", "d 1", "e 2", "f 3", "a 4"]);
    await run(page, `o.${model}.move(3, 0, 2)`);
    expect(await names(page)).toEqual(["f 0", "a 1", "b 2", "c -1", "d 3", "e 4"]);
  });
}

test("the current item is of a row there is, and what is at a point may be held", async ({ page }) => {
  await open(page, "delayremove&still");
  await run(page, "o.list.currentIndex = 2");
  await run(page, "o.letters.remove(2)");
  expect(await run(page, "return [o.list.currentIndex, o.list.currentItem.objectName, o.list.currentItem.y]")).toEqual([2, "d", 66]);
  expect(await run(page, 'return attached("list", "c").isCurrentItem')).toBe(false);
  const at = (view, x, y) => run(page, `return [o.${view}.indexAt(${x}, ${y}), o.${view}.itemAt(${x}, ${y})?.objectName ?? null]`);
  expect(await at("list", 5, 50)).toEqual([-1, "c"]);
  expect(await at("list", 5, 70)).toEqual([2, "d"]);
  expect(await at("list", 5, 200)).toEqual([-1, null]);
  expect(await run(page, "return o.list.itemAtIndex(2).objectName")).toBe("d");
  await run(page, "o.cells.remove(2)");
  expect(await at("grid", 5, 25)).toEqual([-1, "c"]);
  expect(await at("grid", 55, 25)).toEqual([2, "d"]);
});

test("one that is false and true again in one handler stays", async ({ page }) => {
  await open(page, "delayremove&still");
  await run(page, "o.letters.remove(2)");
  await log(page);
  await run(page, 'item("list", "c").opacity = 0.5');
  expect((await shown(page, "list"))[2]).toBe("c -1 44");
  expect((await log(page)).filter((line) => line.startsWith("gone"))).toEqual([]);
  await run(page, 'free("list", "c")');
  expect((await shown(page, "list"))[2]).toBe("d 2 44");
});

test("one that says so without its row being removed goes as any other", async ({ page }) => {
  await open(page, "delayremove&still");
  await run(page, 'attached("long", "r1").delayRemove = true');
  await run(page, "o.long.contentY = 400");
  expect((await shown(page, "long")).filter((line) => line.startsWith("r1 "))).toEqual([]);
});

test("a held one stays while the view is scrolled away, and is in its place when it is back", async ({ page }) => {
  await open(page, "delayremove&still");
  await run(page, "o.numbers.remove(2)");
  await run(page, "o.long.contentY = 800");
  // The first is the current one, which every view keeps.
  const away = (await shown(page, "long")).slice(1);
  expect(away[0]).toBe("r2 -1 40");
  expect(away[1]).toBe("r40 39 800");
  await run(page, "o.long.contentY = 0");
  expect((await shown(page, "long")).slice(0, 4)).toEqual(["r0 0 0", "r1 1 20", "r2 -1 40", "r3 2 60"]);
  // Freed while it is out of view, what is seen stays where it is.
  await run(page, "o.long.contentY = 800");
  await run(page, 'free("long", "r2")');
  expect((await shown(page, "long"))[1]).toBe("r40 39 800");
  await run(page, "o.long.positionViewAtBeginning()");
  const [first, second, third] = await shown(page, "long");
  expect([first, second, third]).toEqual(["r0 0 0", "r1 1 20", "r3 2 40"]);
});

test("a view goes to a row past one that is held", async ({ page }) => {
  await open(page, "delayremove&still");
  await run(page, "o.numbers.remove(2, 2)");
  await run(page, "o.long.positionViewAtIndex(20, 0)");
  expect((await shown(page, "long")).find((line) => line.startsWith("r22 "))).toBe("r22 20 440");
  expect(await run(page, "return o.long.contentY")).toBe(440);
  await run(page, "o.long.currentIndex = 40");
  expect(await run(page, "return [o.long.currentItem.objectName, o.long.currentItem.y, o.long.contentY]")).toEqual(["r42", 840, 760]);
});

test("the others close up with their transition when it is freed, and not before", async ({ page }) => {
  await open(page, "delayremove&still");
  await log(page);
  await run(page, "o.movers.remove(2)");
  await advance(page, 300);
  expect(await log(page)).toEqual([]);
  expect(await shown(page, "moving")).toEqual(["a 0 0", "b 1 20", "c -1 40", "d 2 60", "e 3 80", "f 4 100"]);
  await run(page, 'free("moving", "c")');
  await advance(page, 100);
  expect((await log(page)).sort()).toEqual(["displaced d 2 [] 40", "displaced e 3 [] 60", "displaced f 4 [] 80", "gone c"]);
  expect(await shown(page, "moving")).toEqual(["a 0 0", "b 1 20", "d 2 50", "e 3 70", "f 4 90"]);
  await advance(page, 200);
  expect(await shown(page, "moving")).toEqual(["a 0 0", "b 1 20", "d 2 40", "e 3 60", "f 4 80"]);
});

test("one held on its way goes on to its place, wherever that is", async ({ page }) => {
  await open(page, "delayremove&still");
  await run(page, 'o.movers.insert(2, { name: "N", part: "1" })');
  await advance(page, 100);
  const at = async (name) => (await shown(page, "moving")).find((line) => line.startsWith(`${name} `));
  expect(await at("N")).toBe("N 2 120");
  await run(page, "o.movers.remove(2)");
  await run(page, 'o.movers.insert(0, { name: "M", part: "1" })');
  await advance(page, 500);
  expect(await at("N")).toBe("N -1 60");
  expect(await at("c")).toBe("c 3 80");
});

test("the remove transition runs when it is freed, and the item goes when that ends", async ({ page }) => {
  await open(page, "delayremove&still");
  await log(page);
  await run(page, "o.leavers.remove(2)");
  await advance(page, 300);
  expect(await log(page)).toEqual([]);
  expect(await run(page, 'return item("leaving", "c").opacity')).toBe(1);
  await run(page, 'free("leaving", "c")');
  await advance(page, 100);
  expect(await log(page)).toEqual(["removing c -1 [-1] c"]);
  expect(await run(page, 'return [item("leaving", "c").opacity, item("leaving", "c").y, item("leaving", "d").y]')).toEqual([0.5, 40, 40]);
  await advance(page, 200);
  expect(await log(page)).toEqual(["gone c"]);
  // One that does not ask to stay runs its own at once.
  await run(page, "o.leavers.remove(3)");
  await advance(page, 100);
  expect(await log(page)).toEqual(["removing e 3 [3] e"]);
  await advance(page, 200);
  expect(await shown(page, "leaving")).toEqual(["a 0 0", "b 1 20", "d 2 40", "f 3 60"]);
});

test("a row folds away as Qt's documentation has it", async ({ page }) => {
  await open(page, "delayremove&still");
  await run(page, "o.folders.remove(1)");
  await advance(page, 100);
  expect(await shown(page, "folding")).toEqual(["a 0 0", "b -1 20", "c 1 30", "d 2 50", "e 3 70", "f 4 90"]);
  await advance(page, 200);
  await run(page, "");
  expect(await shown(page, "folding")).toEqual(["a 0 0", "c 1 20", "d 2 40", "e 3 60", "f 4 80"]);
});

// It hears of the change as what changed is settled, and tells its rows after.
test("a row of a proxy can be held as it is told of", async ({ page }) => {
  await open(page, "delayremove&still");
  await run(page, "o.list.model = o.sifted");
  await log(page);
  await run(page, "o.letters.remove(1)");
  expect(await shown(page, "list")).toEqual(["a 0 0", "b -1 22", "c 1 44", "d 2 66", "e 3 88", "f 4 110"]);
  expect(await log(page)).toEqual(["removed b", "b true"]);
  await run(page, 'free("list", "b")');
  await run(page, "o.sieve.enabled = true");
  expect(await shown(page, "list")).toEqual(["a 0 0", "c 1 22", "d -1 44", "e -1 66", "f -1 88"]);
  expect(await run(page, "return o.list.count")).toBe(2);
});

test("a binding says how long it stays", async ({ page }) => {
  await open(page, "delayremove&still");
  await run(page, "o.bounds.remove(0, 3)");
  expect(await shown(page, "bound")).toEqual(["b -1 0", "c -1 20", "d 0 40", "e 1 60", "f 2 80"]);
  await run(page, "o.bound.keeps = false");
  expect(await shown(page, "bound")).toEqual(["d 0 0", "e 1 20", "f 2 40"]);
});

test("a held row keeps the label of its section", async ({ page }) => {
  await open(page, "delayremove&still");
  await run(page, "o.parts.remove(3, 3)");
  expect(await shown(page, "sections")).toEqual(["part 1 0", "a 0 5", "b 1 25", "c 2 45", "part 2 65", "d -1 70", "e -1 90", "f -1 110"]);
  await run(page, 'free("sections", "d")');
  expect(await shown(page, "sections")).toEqual(["part 1 0", "a 0 5", "b 1 25", "c 2 45", "part 2 65", "e -1 70", "f -1 90"]);
  await run(page, 'free("sections", "e", "f")');
  expect(await shown(page, "sections")).toEqual(["part 1 0", "a 0 5", "b 1 25", "c 2 45"]);
});

test("an ObjectModel's object is held, and is a row again when it is put back", async ({ page }) => {
  await open(page, "delayremove&still");
  await run(page, "window.one = o.objects.get(0); o.objects.remove(0)");
  expect(await shown(page, "own")).toEqual(["one 0", "two 20", "three 40"]);
  await run(page, "o.objects.append(window.one)");
  expect(await shown(page, "own")).toEqual(["two 0", "three 20", "one 40"]);
  expect(await run(page, "return o.own.count")).toBe(3);
});

test("a view that is destroyed takes what it holds with it", async ({ page }) => {
  await open(page, "delayremove&still");
  await run(page, "o.loaded.remove(1)");
  expect((await shown(page, "late"))[1]).toBe("b -1 20");
  await log(page);
  await run(page, "o.loader.active = false");
  expect((await log(page)).sort()).toEqual(["gone a", "gone b", "gone c", "gone d", "gone e", "gone f"]);
  await run(page, "o.loaded.remove(0)");
});

// Rows of one length, so that where each has to be is known: held ones are
// where they were among the others, whatever else comes, goes or is seen.
for (const [view, model] of [["long", "numbers"], ["grid", "cells"], ["list", "letters"]]) {
  test(`whatever happens to the model of a ${view === "long" ? "list that is scrolled" : view}, every row has its place`, async ({ page }) => {
    await open(page, "delayremove&still");
    const wrong = await page.evaluate(
      async ([name, modelName]) => {
        const view = window.objects[name];
        const model = window.objects[modelName];
        const type = name === "grid" ? "GridView" : "ListView";
        const pitch = name === "list" ? 22 : 20;
        let seed = 7;
        const random = (below) => (seed = (seed * 48271) % 2147483647) % below;
        const settled = () => new Promise((resolve) => setTimeout(resolve));
        const children = () => [...view.contentItem.children].filter((item) => item.objectName);
        // What there is to be, first to last: a held one is `held`.
        const all = Array.from({ length: model.count }, (_, index) => ({ name: model.get(index).name, held: false }));
        const rows = () => all.filter((one) => !one.held);
        const before = (index) => (index < rows().length ? all.indexOf(rows()[index]) : all.length);
        const steps = [];
        let made = 0;
        for (let step = 0; step < 300; step++) {
          const count = rows().length;
          const held = all.filter((one) => one.held);
          const kind = random(count > 40 ? 6 : 5);
          if (kind === 0 || count < 4) {
            const index = random(count + 1);
            const name = `n${made++}`;
            steps.push(`insert ${index} ${name}`);
            all.splice(before(index), 0, { name, held: false });
            model.insert(index, { name, part: "" });
          } else if (kind === 1) {
            const index = random(count);
            steps.push(`remove ${index}`);
            const there = children().some((item) => item.objectName === rows()[index].name && item.index >= 0);
            if (there) rows()[index].held = true;
            else all.splice(before(index), 1);
            model.remove(index);
          } else if (kind === 2 && held.length) {
            const one = held[random(held.length)];
            steps.push(`free ${one.name}`);
            all.splice(all.indexOf(one), 1);
            children().find((item) => item.objectName === one.name)[type].delayRemove = false;
          } else if (kind === 3) {
            view.contentY = view.originY + random(Math.max(1, view.contentHeight - view.height));
            steps.push(`scroll ${view.contentY}`);
          } else {
            view.currentIndex = random(count);
            steps.push(`current ${view.currentIndex}`);
          }
          await settled();
          await settled();
          const items = children();
          const names = items.map((item) => item.objectName);
          const own = rows();
          const problems = [];
          if (new Set(names).size !== names.length) problems.push("one is there twice");
          for (const { name } of all.filter((one) => one.held)) if (!names.includes(name)) problems.push(`${name} is not held`);
          const placed = items.map((item) => {
            const at = all.findIndex((one) => one.name === item.objectName);
            const index = own.findIndex((one) => one.name === item.objectName);
            if (at < 0) problems.push(`${item.objectName} is there still`);
            if (item.index !== index) problems.push(`${item.objectName} is ${item.index}, not ${index}`);
            return type === "GridView" ? item.y - 20 * Math.floor(at / 2) + (item.x - 50 * (at % 2)) * 1000 : item.y - at * pitch;
          });
          if (new Set(placed).size > 1) problems.push(`places: ${items.map((item) => `${item.objectName} ${item.x},${item.y}`).join("; ")}`);
          const from = Math.max(view.contentY, view.originY);
          const end = Math.min(view.contentY + view.height, view.originY + view.contentHeight);
          const seen = items.map((item) => item.y);
          for (let y = from; y < end; y++) if (!seen.some((at) => at <= y && y < at + pitch)) problems.push(`nothing at ${y}`);
          if (view.count !== own.length) problems.push(`count ${view.count}, not ${own.length}`);
          if (problems.length) return { steps: steps.slice(-6), step, at: [view.contentY, view.originY, view.contentHeight, view.currentIndex, items.map((item) => `${item.objectName} ${item.y}`).join("; ")], problems: problems.slice(0, 6), all: all.map((one) => one.name + (one.held ? "*" : "")).join(" ") };
        }
        return null;
      },
      [view, model],
    );
    expect(wrong).toBe(null);
  });
}

// `/` of a site is counted in bytes.
test("a page that names delayRemove brings what holds a row, and another goes without", async ({ page }) => {
  const asked = [];
  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  const brought = () => asked.splice(0).filter((path) => path.endsWith("/QtQuick/delayremove.js")).length;
  await open(page, "viewtransitions");
  expect(brought()).toBe(0);
  await open(page, "delayremove");
  expect(brought()).toBe(1);
});

plain("a document brings it in whatever way it names delayRemove", async () => {
  const names = {
    Bound: "ListView { delegate: Item { ListView.delayRemove: true } }",
    Assigned: "GridView { delegate: Item { id: cell; GridView.onRemove: cell.GridView.delayRemove = true } }",
    Named: 'Item { id: row; PropertyAction { target: row; property: "ListView.delayRemove"; value: true } }',
  };
  const none = { Without: "ListView { delegate: Item { ListView.onRemove: console.log(1) } }" };
  const dir = mkdtempSync(join(tmpdir(), "ljos-web-delayremove-"));
  for (const [name, text] of Object.entries({ ...names, ...none })) writeFileSync(join(dir, `${name}.qml`), `import QtQuick\n\n${text}\n`);
  const server = await createServer({
    configFile: false,
    root: dir,
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, watch: null },
    plugins: [qml({ qmlc: process.env.QMLC ?? join(import.meta.dirname, "../../../target/debug/qmlc"), qt: [join(import.meta.dirname, "qt")], root: dir })],
  });
  try {
    const brings = [];
    for (const name of Object.keys({ ...names, ...none }))
      if ((await server.transformRequest(`/${name}.qml`)).code.includes("delayremove")) brings.push(name);
    expect(brings).toEqual(Object.keys(names));
  } finally {
    await server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
