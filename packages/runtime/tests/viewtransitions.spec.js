// The transitions of views, of positioners and of Ljos.Layout's
// arrangements (ljos-web#504).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as plain } from "@playwright/test";
import { createServer } from "vite";
import qml from "../vite.js";
import { expect, open, test } from "./open.js";

const advance = (page, ms) => page.evaluate((ms) => window.clock.advance(ms), ms);
// Runs `body` with the scene's objects as `o`, lets what it changed settle
// and gives what it returned.
const run = (page, body) =>
  page.evaluate(async (body) => {
    const result = new Function("o", body)(window.objects);
    await new Promise((resolve) => setTimeout(resolve));
    return result;
  }, body);
const near = (value) => Math.round(value * 1000) / 1000;
// `x`, `y`, `opacity` and `scale` of a view's items, or of an item's
// children, by name.
const items = async (page, name) => {
  const read = await page.evaluate((name) => {
    const holder = window.objects[name];
    const all = holder.contentItem ? holder.contentItem.children : holder.children;
    return [...all].filter((item) => item.objectName).map((item) => [item.objectName, item.x, item.y, item.opacity, item.scale]);
  }, name);
  return Object.fromEntries(read.map(([name, ...values]) => [name, values.map(near)]));
};

const QT = readFileSync(new URL("viewtransitions.qt.txt", import.meta.url), "utf8")
  .split("\n")
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => /^(\w+) ([^:]+): ?(.*)$/.exec(line).slice(1));

for (const which of ["list", "grid", "column"]) {
  test(`a ${which}'s transitions run for the items Qt runs them for, and are told what Qt tells them`, async ({ page }) => {
    await open(page, "viewtransitiontold&still");
    const said = {};
    const wanted = {};
    for (const [, change, lines] of QT.filter(([of]) => of === which)) {
      const short = ["far down", "in the middle", "remove most"].includes(change);
      if (change !== "shown") {
        await run(page, `o.show("${which}", ${!short ? 6 : change === "remove most" ? 9 : 5}, ${short ? 60 : 200})`);
        await advance(page, 500);
        await run(page, `o.change("${change}")`);
      } else await run(page, `o.show("${which}", 6, 200)`);
      await advance(page, 500);
      said[change] = await page.evaluate(() => window.objects.log);
      wanted[change] = lines ? lines.split("; ") : [];
    }
    expect(said).toEqual(wanted);
  });
}

// What a run of a transition is told in `targetIndexes`, each once.
const targets = (page, which) =>
  page.evaluate((which) => [...new Set(window.objects.log.filter((line) => line.startsWith(`${which} `)).map((line) => line.split(" of ")[1]))], which);

// As ljos-ui's ledger has them of Qt (features/views/list-remove-batch.feature).
test("rows removed one after another are told as one change", async ({ page }) => {
  await open(page, "viewtransitiontold&still");
  const wanted = { "4,1 0,1 1,1": "2,1,0", "0,1 0,1 0,1": "2,1,0", "2,1 1,1 0,1": "2,1,0", "1,1 3,1": "3,1", "3,1 1,1": "2,1", "1,2 3,1": "3,2,1", "1,1 4,1": "4,1", "5,1 0,1": "4,0", "2,1": "2" };
  const told = {};
  for (const spec of Object.keys(wanted)) {
    await run(page, 'o.show("list", 6, 200)');
    await advance(page, 500);
    await run(page, `o.drop("${spec}")`);
    const [removed, displaced] = [await targets(page, "remove"), await targets(page, "displaced")];
    expect(displaced, `${spec}: what the others are told`).toEqual(removed);
    told[spec] = removed.join(" / ");
    await advance(page, 500);
  }
  expect(told).toEqual(wanted);
});

test("a list's rows come, and go, as its transitions say", async ({ page }) => {
  await open(page, "viewtransitions&still");
  await advance(page, 100);
  expect(await items(page, "fading"), "`populate`, half way").toEqual({ a: [0, 0, 1, 0.75], b: [0, 20, 1, 0.75] });
  await advance(page, 200);
  expect(await items(page, "fading")).toEqual({ a: [0, 0, 1, 1], b: [0, 20, 1, 1] });

  await run(page, "o.log.length = 0; o.faded.append({ name: 'c' })");
  await advance(page, 100);
  expect(await items(page, "fading"), "`add`, half way").toEqual({ a: [0, 0, 1, 1], b: [0, 20, 1, 1], c: [0, 40, 0.5, 1] });
  await advance(page, 200);
  expect((await items(page, "fading")).c).toEqual([0, 40, 1, 1]);

  await run(page, "o.faded.remove(0)");
  expect(await page.evaluate(() => [window.objects.fading.count, window.objects.log]), "the row is gone, its item is not").toEqual([2, ["added c", "removed a"]]);
  await advance(page, 100);
  expect(await items(page, "fading"), "`remove`, half way; nothing displaces the others").toEqual({ a: [0, 0, 0.5, 1], b: [0, 0, 1, 1], c: [0, 20, 1, 1] });
  await advance(page, 200);
  expect(await items(page, "fading")).toEqual({ b: [0, 0, 1, 1], c: [0, 20, 1, 1] });
  expect(await page.evaluate(() => window.objects.log)).toEqual(["added c", "removed a", "gone a"]);
  expect(await page.evaluate(() => window.clock.running), "nothing is left to move").toBe(false);
});

test("a row put back while its last item goes is another item", async ({ page }) => {
  await open(page, "viewtransitions&still");
  await advance(page, 300);
  await run(page, "o.faded.remove(0)");
  await advance(page, 100);
  await run(page, "o.faded.insert(0, { name: 'a' })");
  await advance(page, 60);
  const both = await page.evaluate(() => [...window.objects.fading.contentItem.children].filter((item) => item.objectName === "a").map((item) => item.opacity));
  expect(both.map(near).sort()).toEqual([0.2, 0.3]);
  await advance(page, 300);
  expect(await items(page, "fading")).toEqual({ a: [0, 0, 1, 1], b: [0, 20, 1, 1] });
});

test("a scene that ends takes what its transitions move along", async ({ page }) => {
  await open(page, "viewtransitions&still");
  await advance(page, 300);
  await run(page, "o.faded.remove(0)");
  await advance(page, 100);
  const ended = await page.evaluate(() => {
    const { log } = window.objects;
    window.dispose();
    return [log.filter((line) => line.startsWith("gone")).sort(), window.clock.running];
  });
  expect(ended).toEqual([["gone a", "gone b"], false]);
});

test("rows that move and those that make room go there in time", async ({ page }) => {
  await open(page, "viewtransitions&still");
  await advance(page, 300);
  await run(page, "o.letters.move(0, 2, 1)");
  expect(await items(page, "places"), "before any time has passed").toEqual({ a: [0, 0, 1, 1], b: [0, 20, 0.2, 1], c: [0, 40, 0.2, 1], d: [0, 60, 1, 1] });
  await advance(page, 100);
  expect(await items(page, "places")).toEqual({ a: [0, 10, 1, 1], b: [0, 15, 0.4, 1], c: [0, 35, 0.4, 1], d: [0, 60, 1, 1] });
  await advance(page, 400);
  expect(await items(page, "places")).toEqual({ b: [0, 0, 1, 1], c: [0, 20, 1, 1], a: [0, 40, 1, 1], d: [0, 60, 1, 1] });

  await run(page, "o.letters.insert(0, { name: 'e' })");
  await advance(page, 100);
  expect(await items(page, "places"), "one that comes is there at once: no `add`").toEqual({ e: [0, 0, 1, 1], b: [0, 5, 0.4, 1], c: [0, 25, 0.4, 1], a: [0, 45, 0.4, 1], d: [0, 65, 0.4, 1] });
  await advance(page, 400);

  await run(page, "o.letters.remove(0)");
  await advance(page, 100);
  expect(await items(page, "places")).toEqual({ b: [0, 15, 0.4, 1], c: [0, 35, 0.4, 1], a: [0, 55, 0.4, 1], d: [0, 75, 0.4, 1] });
  await advance(page, 400);
  expect(await page.evaluate(() => window.clock.running)).toBe(false);
});

test("a transition for one kind of change goes before `displaced`, if it is enabled", async ({ page }) => {
  await open(page, "viewtransitions&still");
  await advance(page, 300);
  await run(page, "o.places.addDisplaced = o.slide; o.letters.insert(0, { name: 'e' })");
  await advance(page, 100);
  expect((await items(page, "places")).a).toEqual([0, 5, 1, 1]);
  await advance(page, 400);
  await run(page, "o.places.removeDisplaced = o.still; o.letters.remove(0)");
  await advance(page, 100);
  expect((await items(page, "places")).a).toEqual([0, 15, 0.4, 1]);
  await advance(page, 400);
  await run(page, "o.places.displaced = null; o.letters.remove(0)");
  expect(await items(page, "places"), "with none they are there at once").toEqual({ b: [0, 0, 1, 1], c: [0, 20, 1, 1], d: [0, 40, 1, 1] });
  await run(page, "o.letters.remove(0); o.places.displaced = o.slide");
  await advance(page, 100);
  expect((await items(page, "places")).c, "one given in the same handler").toEqual([0, 15, 1, 1]);
});

test("one on its way goes to its new place from where it is", async ({ page }) => {
  await open(page, "viewtransitions&still");
  await advance(page, 300);
  await run(page, "o.letters.insert(0, { name: 'e' })");
  await advance(page, 200);
  expect((await items(page, "places")).a).toEqual([0, 10, 0.6, 1]);
  await run(page, "o.letters.insert(0, { name: 'f' })");
  expect((await items(page, "places")).a).toEqual([0, 10, 0.2, 1]);
  await advance(page, 200);
  expect((await items(page, "places")).a, "half way from 10 to 40").toEqual([0, 25, 0.6, 1]);
  await advance(page, 300);
  expect((await items(page, "places")).a).toEqual([0, 40, 1, 1]);
});

test("a grid's cells move both ways at once", async ({ page }) => {
  await open(page, "viewtransitions&still");
  await advance(page, 300);
  await run(page, "o.cells.move(0, 2, 1)");
  await advance(page, 100);
  expect(await items(page, "grid")).toEqual({ a: [0, 5, 1, 1], b: [75, 0, 1, 1], c: [25, 15, 1, 1] });
  await advance(page, 400);
  expect(await items(page, "grid")).toEqual({ b: [0, 0, 1, 1], c: [100, 0, 1, 1], a: [0, 20, 1, 1] });
});

test("an animation with a place of its own to end at leaves the row there until it is placed anew", async ({ page }) => {
  await open(page, "viewtransitions&still");
  await advance(page, 300);
  await run(page, "o.places.add = o.placedAnew; o.letters.insert(0, { name: 'e' })");
  await advance(page, 50);
  expect((await items(page, "places")).e).toEqual([40, 0, 1, 1]);
  await advance(page, 500);
  expect((await items(page, "places")).e).toEqual([30, 0, 1, 1]);
  await run(page, "o.letters.insert(0, { name: 'f' })");
  await advance(page, 500);
  expect((await items(page, "places")).e).toEqual([0, 20, 1, 1]);
});

test("the rows of an array: those there are first, and then what became of them", async ({ page }) => {
  await open(page, "viewtransitions&still");
  await advance(page, 300);
  await run(page, "o.words = ['a', 'b']");
  await advance(page, 100);
  expect(await items(page, "strings"), "`populate`").toEqual({ a: [0, 0, 0.5, 1], b: [0, 20, 0.5, 1] });
  await advance(page, 200);
  await run(page, "o.words = ['n', 'a', 'b']");
  await advance(page, 100);
  expect(await items(page, "strings"), "`add`, and `displaced`").toEqual({ n: [0, 0, 1, 0.5], a: [0, 10, 1, 1], b: [0, 30, 1, 1] });
});

test("a positioner's children move, and new ones come, as its transitions say", async ({ page }) => {
  await open(page, "viewtransitions&still");
  await advance(page, 500);
  await run(page, "o.tall.height = 60");
  await advance(page, 100);
  expect(await items(page, "column")).toEqual({ late: [0, 30, 1, 1] });
  await run(page, "o.tall.visible = false");
  await advance(page, 200);
  expect(await items(page, "column"), "half way from 30 to 0").toEqual({ late: [0, 15, 1, 1] });
  await advance(page, 300);
  expect(await items(page, "column")).toEqual({ late: [0, 0, 1, 1] });

  // One with no width takes no part until it has one, and what the
  // positioner does with it on the way leaves its fading alone.
  await run(page, "o.grows.width = 20");
  await advance(page, 100);
  expect(near(await page.evaluate(() => window.objects.grows.opacity))).toBe(0.5);
  await run(page, "o.flow.width = 70");
  await advance(page, 50);
  expect(await page.evaluate(() => [window.objects.grows.x, window.objects.grows.y, window.objects.grows.opacity].map((value) => Math.round(value * 100) / 100))).toEqual([0, 14, 0.75]);
  await advance(page, 100);
  expect(await page.evaluate(() => window.objects.grows.opacity)).toBe(1);
});

test("a child that leaves its positioner on the way stays where it got to", async ({ page }) => {
  await open(page, "viewtransitions&still");
  await advance(page, 500);
  await run(page, "o.before.width = 100");
  await advance(page, 200);
  expect(await page.evaluate(() => window.objects.roamer.x)).toBe(50);
  await run(page, "o.roamer.parent = o.home");
  await advance(page, 300);
  expect(await page.evaluate(() => [window.objects.roamer.x, window.clock.running])).toEqual([50, false]);
  await run(page, "o.roamer.parent = o.flow");
  expect(await page.evaluate(() => window.objects.roamer.x), "and is where another places it").toBe(64);
  // One that leaves for another positioner on its way is there at once.
  await run(page, "o.roamer.parent = o.roaming");
  await advance(page, 500);
  await run(page, "o.before.width = 200");
  await advance(page, 200);
  await run(page, "o.roamer.parent = o.flow");
  expect(await page.evaluate(() => window.objects.roamer.x)).toBe(64);
  await advance(page, 300);
  expect(await page.evaluate(() => window.objects.roamer.x)).toBe(64);
});

test("the arrangements of Ljos.Layout have the same transitions", async ({ page }) => {
  await open(page, "viewtransitions&still");
  await advance(page, 500);
  expect(await items(page, "line")).toEqual({ second: [50, 0, 1, 1] });
  await run(page, "o.first.visible = false; o.above.visible = false");
  await advance(page, 100);
  expect(await items(page, "line")).toEqual({ second: [25, 0, 1, 1] });
  expect(await items(page, "stack")).toEqual({ below: [0, 25, 1, 1] });
  await advance(page, 200);
  expect(await items(page, "line")).toEqual({ second: [0, 0, 1, 1] });
  await run(page, "o.shy.visible = true");
  await advance(page, 50);
  expect(await page.evaluate(() => [window.objects.shy.x, window.objects.shy.opacity])).toEqual([50, 0.5]);
  await advance(page, 100);
  expect(await page.evaluate(() => window.objects.shy.opacity)).toBe(1);
});

test("in Ljós's own API a view's rows come and go by `enter` and `exit`", async ({ page }) => {
  await open(page, "viewtransitionpassages&still");
  await advance(page, 0);
  for (const which of ["list", "grid"]) {
    await run(page, `o.rows.insert(1, { name: "new" }); o.rows.remove(0)`);
    await advance(page, 50);
    const shown = await page.evaluate((which) => Object.fromEntries([...window.objects[which].contentItem.children].map((item) => [item.name, item.opacity])), which);
    expect(shown, `${which}: one on its way in, and one on its way out`).toMatchObject({ a: 0.5, new: 0.5 });
    await advance(page, 60);
    expect(await page.evaluate((which) => window.objects[which].contentItem.children.map((item) => item.name).sort(), which)).toEqual(["b", "new"]);
    await run(page, `o.rows.remove(0); o.rows.insert(0, { name: "a" })`);
    await advance(page, 200);
  }
  expect(await page.evaluate(() => window.objects.list.enter === window.objects.list.add && window.objects.list.exit !== null)).toBe(true);
});

test("a list that starts with no rows is given its first as any others", async ({ page }) => {
  await open(page, "viewtransitions&still");
  await advance(page, 300);
  await run(page, "o.faded.append({ name: 'c' }); o.fading.model = null");
  await run(page, "o.faded.clear(); o.fading.model = o.faded");
  await run(page, "o.faded.append({ name: 'z' })");
  await advance(page, 100);
  expect(await items(page, "fading"), "`add`, not `populate`").toEqual({ z: [0, 0, 0.5, 1] });
});

for (const motion of ["no-preference", "reduce"]) {
  test(`in Ljós's own API a row's children slide into the room one left, with ${motion === "reduce" ? "less motion asked for" : "no wish for less motion"}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await open(page, "viewtransitionljos&still");
    await advance(page, 500);
    await run(page, "o.first.visible = false");
    let furthest = 50;
    for (let ms = 0; ms < 200; ms += 20) {
      await advance(page, 20);
      furthest = Math.min(furthest, (await items(page, "row")).b[0]);
      if (ms === 80) expect((await items(page, "row")).b[0], "on its way").toBeLessThan(motion === "reduce" ? 30 : 0);
    }
    // Movement is calmer, and never a jump: the curve goes past its end no more.
    if (motion === "reduce") expect(furthest).toBe(0);
    else expect(furthest).toBeLessThan(0);
    expect(await page.evaluate(() => window.objects.log), "the index is among those that are there").toEqual(["b 0", "c 1"]);
    await run(page, "o.last.visible = true");
    await advance(page, 75);
    expect((await items(page, "row")).d, "a fade is there still, and short").toEqual([100, 0, motion === "reduce" ? 0.5 : 0.188, 1]);
    await advance(page, 400);
    expect((await items(page, "row")).d).toEqual([100, 0, 1, 1]);
  });
}

// What runs them is brought only by a document that has one: `/` of a site
// is counted in bytes.
test("a page with a transition for its items brings what runs it, and one with none goes without", async ({ page }) => {
  const asked = [];
  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  const engine = () => asked.splice(0).filter((path) => path.endsWith("/QtQuick/viewtransitions.js")).length;
  await open(page, "viewtransitionnone");
  expect(await page.evaluate(() => [window.objects.moved, window.objects.still])).toEqual([5, true]);
  expect(engine()).toBe(0);
  await open(page, "viewtransitions");
  expect(engine()).toBe(1);
});

plain("a document brings it in whatever way it gives a view its transition", async () => {
  const given = {
    declared: "ListView { add: Transition {} }",
    byName: "Item { Transition { id: other } Column { move: other } }",
    bound: "Item { id: root; property Transition other; GridView { removeDisplaced: root.other } }",
    chosen: "Item { id: root; property Transition other; ListView { displaced: root.width > 9 ? root.other : null } }",
    aliased: "Item { property alias coming: list.populate; ListView { id: list } }",
    assigned: "ListView { id: list; property Transition other; Component.onCompleted: list.moveDisplaced = list.other }",
    byKey: 'ListView { id: list; property Transition other; Component.onCompleted: list["remove"] = list.other }',
    byBinding: 'ListView { id: list; property Transition other; Binding { target: list; property: "add"; value: list.other } }',
    byState: 'ListView { id: list; property Transition other; states: State { name: "on"; PropertyChanges { list.addDisplaced: list.other } } }',
  };
  const none = {
    nothing: "ListView { add: null; Column { } }",
    read: "Item { property QtObject rings: QtObject { property real given: 1 } property real all: rings.move * 2 }",
    called: "Item { ListModel { id: rows } Component.onCompleted: { rows.move(0, 1, 1); rows.remove(0) } }",
    ofAnother: "Item { function add(one) { return { move: Math.min(one, 1) } } }",
  };
  // Ljós's API has `enter` and `exit` for a view's rows and for a popup.
  const ljos = {
    given: {
      enter: "ListView { enter: Transition {} }",
      enterByName: "Item { Transition { id: other } GridView { exit: other } }",
      enterOfAnInlineOne: "Item { component Mine: GridView {} Mine { exit: Transition {} } }",
      enterAliased: "Item { property alias coming: list.enter; ListView { id: list } }",
      enterAssigned: "ListView { id: list; property Transition other; Component.onCompleted: list.exit = list.other }",
      enterBesideAPopup: "Item { Popup { enter: Transition {} } ListView { exit: Transition {} } }",
      // What its users give it is theirs to say, and it is not asked again.
      Rows: "ListView {}",
      add: "import Ljos.Layout as L\nL.Column { add: Transition {} }",
    },
    none: {
      popup: "Popup { enter: Transition {} exit: Transition {} }",
      popupOver: "Item { ListView { Popup { enter: Transition {} } } }",
      popupNamed: "import Ljos.Controls as C\nItem { Transition { id: other } C.Dialog { enter: other } }",
      popupOfItsOwn: "Item { ListView {} Bubble { enter: Transition {} } }",
      Bubble: "Popup {}",
      left: "Item { ListView { enter: null } }",
    },
  };
  const dir = mkdtempSync(join(tmpdir(), "ljos-web-transitions-"));
  const files = [
    ...Object.entries({ ...given, ...none }).map(([name, text]) => [`${name}.qml`, `import QtQuick\n\n${text}\n`]),
    ...Object.entries({ ...ljos.given, ...ljos.none }).map(([name, text]) => {
      const [document, ...imports] = text.split("\n").reverse();
      return [`${name}.ljos`, `import Ljos.Ui\nimport Ljos.Controls\n${imports.join("\n")}\n${document}\n`];
    }),
  ];
  for (const [name, text] of files) writeFileSync(join(dir, name), text);
  const server = await createServer({
    configFile: false,
    root: dir,
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, watch: null },
    plugins: [qml({ qmlc: process.env.QMLC ?? join(import.meta.dirname, "../../../target/debug/qmlc"), qt: [join(import.meta.dirname, "qt")], root: dir })],
  });
  try {
    const brings = await Promise.all(files.map(async ([name]) => ((await server.transformRequest(`/${name}`)).code.includes("viewtransitions") ? [name] : [])));
    expect(brings.flat()).toEqual([...Object.keys(given).map((name) => `${name}.qml`), ...Object.keys(ljos.given).map((name) => `${name}.ljos`)]);
  } finally {
    await server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a Transition that no view has run is told of nothing", async ({ page }) => {
  await open(page, "viewtransitions&still");
  expect(await page.evaluate(() => window.objects.untold)).toEqual([-1, null, 0, 0]);
});
