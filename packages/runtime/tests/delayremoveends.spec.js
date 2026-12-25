// What ends the holding of a removed row's delegate: its `delayRemove`, the
// view's next model or delegate, another view that shows the item, and the
// end of the view. Each in a view that has a `remove` transition and in one
// that has none, as in Qt 6.11 but where a test says otherwise.
import { expect, open, test } from "./open.js";

const advance = (page, ms) => page.evaluate((ms) => window.clock.advance(ms), ms);
const run = (page, body) =>
  page.evaluate(async (body) => {
    const o = window.objects;
    const child = (view, name) => [...view.contentItem.children].find((item) => item.objectName === name);
    const result = new Function("o", "child", body)(o, child);
    await new Promise((resolve) => setTimeout(resolve));
    await new Promise((resolve) => setTimeout(resolve));
    return result;
  }, body);
const log = (page) => run(page, "return o.log.splice(0).sort().join(' ')");

for (const name of ["list", "fadinglist", "grid", "fadinggrid"]) {
  const fades = name.startsWith("fading");
  const attached = name.endsWith("grid") ? "GridView" : "ListView";
  const view = `o.loaders.${name}.item`;
  const model = `o.models.${name}`;
  // What is in the view, by place: a name, and how solid it is if it fades.
  const shown = (page) =>
    run(
      page,
      `return [...${view}.contentItem.children].filter((item) => item.objectName)
        .sort((a, b) => a.y - b.y || a.x - b.x).map((item) => item.objectName + (item.opacity < 1 ? item.opacity.toFixed(1) : "")).join(" ")`,
    );
  const free = (page, ...names) => run(page, `for (const name of ${JSON.stringify(names)}) child(${view}, name).${attached}.delayRemove = false`);
  // Has every row there is stay when it is removed.
  const hold = (page) => run(page, `for (const item of ${view}.contentItem.children) if (item.objectName) item.${attached}.delayRemove = true`);
  // A view that holds every row it had, some of them, or that has let go of
  // them all and is showing them out, if it does that.
  const states = {
    "every row is held": async (page) => {
      await run(page, `${model}.clear()`);
      expect(await shown(page)).toBe("a b c d");
    },
    "some rows are held": async (page) => {
      await run(page, `${model}.remove(1, 2)`);
      expect(await shown(page)).toBe("a b c d");
    },
    "a held row was let go of": async (page) => {
      await run(page, `${model}.clear()`);
      await free(page, "a", "b", "c", "d");
      await advance(page, 100);
      expect(await shown(page)).toBe(fades ? "a0.5 b0.5 c0.5 d0.5" : "");
    },
  };

  test.describe(`a ${name.replace("fading", "")} ${fades ? "with" : "without"} a remove transition`, () => {
    test("lets go of a row whose delayRemove turns false", async ({ page }) => {
      await open(page, "delayremoveends&still");
      await run(page, `${model}.remove(1, 2)`);
      await advance(page, 300);
      expect(await shown(page)).toBe("a b c d");
      await free(page, "b");
      await advance(page, 300);
      expect(await shown(page)).toBe("a c d");
      expect(await log(page)).toBe("b");
      await free(page, "c");
      await advance(page, 300);
      expect(await shown(page)).toBe("a d");
      expect(await log(page)).toBe("c");
    });

    for (const [state, reach] of Object.entries(states)) {
      test(`has only the rows of another model, where ${state}`, async ({ page }) => {
        await open(page, "delayremoveends&still");
        await reach(page);
        await run(page, `${view}.model = o.others`);
        expect(await shown(page)).toBe("x y");
        expect(await log(page)).toBe("a b c d");
        await advance(page, 500);
        expect(await shown(page)).toBe("x y");
        // What was held before says nothing of these.
        await run(page, "o.others.remove(0)");
        expect(await shown(page)).toBe("x y");
        await free(page, "x");
        await advance(page, 300);
        expect(await shown(page)).toBe("y");
      });

      test(`has only the rows of an array, where ${state}`, async ({ page }) => {
        await open(page, "delayremoveends&still");
        await reach(page);
        await run(page, `${view}.model = [{ name: "x" }]`);
        expect(await shown(page)).toBe("x");
        expect(await log(page)).toBe("a b c d");
      });

      // A proxy that is given another source is reset.
      test(`has only the rows its model has after a reset, where ${state}`, async ({ page }) => {
        await open(page, "delayremoveends&still");
        await run(page, `o.proxy.model = ${model}; ${view}.model = o.proxy`);
        await hold(page);
        await log(page);
        await reach(page);
        await run(page, "o.proxy.model = o.others");
        expect(await shown(page)).toBe("x y");
        expect(await log(page)).toBe("a b c d");
        await advance(page, 500);
        expect(await shown(page)).toBe("x y");
        await hold(page);
        await run(page, "o.others.clear()");
        expect(await shown(page)).toBe("x y");
        await run(page, "o.proxy.model = null");
        expect(await shown(page)).toBe("");
        expect(await log(page)).toBe("x y");
      });

      test(`has only what another delegate makes, where ${state}`, async ({ page }) => {
        await open(page, "delayremoveends&still");
        await reach(page);
        await run(page, `${view}.delegate = o.another`);
        expect(await shown(page)).toBe(state === "some rows are held" ? "a d" : "");
        expect(await log(page)).toBe("a b c d");
      });

      test(`is empty with no model, where ${state}`, async ({ page }) => {
        await open(page, "delayremoveends&still");
        await reach(page);
        await run(page, `${view}.model = null`);
        expect(await shown(page)).toBe("");
        expect(await log(page)).toBe("a b c d");
      });

      test(`takes all with it when it is destroyed, where ${state}`, async ({ page }) => {
        await open(page, "delayremoveends&still");
        await reach(page);
        await run(page, `o.loaders.${name}.active = false`);
        expect(await log(page)).toBe("a b c d");
        // Nothing is left that hears of the model, or is on its way.
        await run(page, `${model}.append({ name: "z" })`);
        await advance(page, 500);
        expect(await log(page)).toBe("");
      });
    }

    // Its proxy has no rows before that and none after: the view has only
    // held ones to lose.
    test("is as long as no rows once its empty model is reset", async ({ page }) => {
      await open(page, "delayremoveends&still");
      await run(page, `${view}.model = o.proxy; ${view}.height = 20; o.proxy.model = ${model}`);
      await hold(page);
      await run(page, `${model}.clear()`);
      expect(await shown(page)).toBe("a b c d");
      const long = attached === "GridView" ? 40 : 80;
      const extent = (page) => run(page, `return [${view}.count, ${view}.contentHeight, ${view}.contentY]`);
      await run(page, `${view}.contentY = 20`);
      expect(await extent(page)).toEqual([0, long, 20]);
      await run(page, "o.others.clear(); o.proxy.model = o.others");
      expect(await shown(page)).toBe("");
      expect(await extent(page)).toEqual([0, 0, 0]);
    });

    test("is given another model in the handler that cleared the last", async ({ page }) => {
      await open(page, "delayremoveends&still");
      await run(page, `${model}.clear(); ${view}.model = o.others`);
      expect(await shown(page)).toBe("x y");
      expect(await log(page)).toBe("a b c d");
      await advance(page, 500);
      expect(await shown(page)).toBe("x y");
    });

    // Here an array given for another is what changed between the two, so
    // that the `remove` transition is for what went. Qt has every new array
    // be another model, and holds nothing.
    test("holds the rows that another array no longer has", async ({ page }) => {
      await open(page, "delayremoveends&still");
      await run(page, `window.rows = ["a", "b", "c", "d"].map((name) => ({ name })); ${view}.model = window.rows`);
      await hold(page);
      await log(page);
      await run(page, `${view}.model = window.rows.filter(({ name }) => name !== "b")`);
      expect(await shown(page)).toBe("a b c d");
      // One that has nothing to do with them, and one that has none.
      await run(page, `${view}.model = [{ name: "e" }]`);
      expect((await shown(page)).split(" ").sort().join(" ")).toBe("a b c d e");
      await hold(page);
      await run(page, `${view}.model = []`);
      expect((await shown(page)).split(" ").sort().join(" ")).toBe("a b c d e");
      expect(await log(page)).toBe("");
      await free(page, "a", "b", "c", "e");
      await advance(page, 300);
      expect(await shown(page)).toBe("d");
      expect(await log(page)).toBe("a b c e");
      // Another kind of model is another model.
      await run(page, `${view}.model = o.others`);
      expect(await shown(page)).toBe("x y");
      expect(await log(page)).toBe("d");
    });
  });
}

for (const kind of ["plain", "fading"]) {
  const lender = `o.${kind}lender`;
  const lent = `o.${kind}lent`;
  const rows = (page) => run(page, `return [...${lender}.contentItem.children].filter((item) => item.objectName).map((item) => item.objectName + " " + item.y).sort((a, b) => a.split(" ")[1] - b.split(" ")[1])`);
  // Whether the item is drawn in the view and is the view's, and the lender's
  // no more.
  const where = (page, view) =>
    run(
      page,
      `const inside = (view) => view.$node.contains(window.one.$node);
       return [inside(o.${view}), inside(${lender}), window.one.parent === (o.${view}.contentItem ?? o.${view}) || window.one.parent === o.${view}, window.one.opacity]`,
    );
  const taken = [true, false, true, 1];

  for (const view of ["list", "path", "column"]) {
    test(`an object that a ${view} shows is no longer held by the list ${kind === "fading" ? "with a remove transition " : ""}it was removed from`, async ({ page }) => {
      await open(page, "delayremoveends&still");
      await run(page, `window.one = ${lent}.get(1); ${lent}.remove(1)`);
      expect(await rows(page)).toEqual(["one 0", "two 20", "three 40", "four 60"]);
      await run(page, `o.${view}Taken.append(window.one)`);
      expect(await where(page, view)).toEqual(taken);
      expect(await rows(page), "the others close up").toEqual(["one 0", "three 20", "four 40"]);
      // What its first view does from then on is not about it.
      await run(page, `${lent}.move(0, 2, 1)`);
      await run(page, `${lent}.remove(0)`);
      await run(page, `child(${lender}, "three").ListView.delayRemove = false`);
      await advance(page, 500);
      expect(await where(page, view)).toEqual(taken);
      expect(await rows(page)).toEqual(["four 0", "one 20"]);
      await run(page, "window.one.ListView.delayRemove = false");
      await advance(page, 500);
      await run(page, `${lender}.model = null`);
      expect(await where(page, view)).toEqual(taken);
      expect(await run(page, "return window.one.y")).toBe(0);
    });
  }

  test(`an object of a list ${kind === "fading" ? "with a remove transition " : ""}that another view shows too is that one's`, async ({ page }) => {
    await open(page, "delayremoveends&still");
    await run(page, `window.one = ${lent}.get(1); o.listTaken.append(window.one)`);
    expect(await where(page, "list")).toEqual(taken);
    await run(page, `${lent}.remove(3)`);
    await run(page, `${lent}.remove(1)`);
    await advance(page, 500);
    expect(await where(page, "list")).toEqual(taken);
  });

  // Qt's list holds it all the same, and moves it in the list that shows it.
  test(`an object that another view shows is not held by the list ${kind === "fading" ? "with a remove transition " : ""}it is removed from after that`, async ({ page }) => {
    await open(page, "delayremoveends&still");
    await run(page, `window.one = ${lent}.get(1); o.listTaken.append(window.one)`);
    const at = (page) => run(page, "return window.one.y");
    expect(await at(page)).toBe(0);
    await run(page, `${lent}.remove(1)`);
    expect(await run(page, "return window.one.ListView.delayRemove")).toBe(true);
    expect(await rows(page), "the others close up").toEqual(["one 0", "three 20", "four 40"]);
    expect(await at(page)).toBe(0);
    await run(page, `${lent}.move(0, 2, 1)`);
    await run(page, `${lent}.remove(0)`);
    await advance(page, 500);
    expect(await where(page, "list")).toEqual(taken);
    expect(await at(page)).toBe(0);
    await run(page, "window.one.ListView.delayRemove = false");
    await advance(page, 500);
    expect(await where(page, "list")).toEqual(taken);
    expect(await at(page)).toBe(0);
  });

  test(`an object that is destroyed is not held by its list ${kind === "fading" ? "with a remove transition" : ""}`, async ({ page }) => {
    await open(page, "delayremoveends&still");
    await run(page, `window.one = ${lent}.get(1); ${lent}.remove(1)`);
    await run(page, "window.one.destroy()");
    await advance(page, 300);
    expect(await rows(page)).toEqual(["one 0", "three 20", "four 40"]);
  });
}

// The object's row in the list that shows it is further on than the last of
// the list with the transitions, which goes by its own rows.
test("a list with a remove transition goes on when another view shows one of its objects", async ({ page }) => {
  await open(page, "delayremoveends&still");
  await run(page, `window.one = o.fadinglent.get(3); for (const object of [o.plainlent.get(0), o.plainlent.get(1), window.one]) o.listTaken.append(object)`);
  await run(page, "o.fadinglent.remove(0, 2)");
  for (const name of ["one", "two"]) await run(page, `child(o.fadinglender, "${name}").ListView.delayRemove = false`);
  await advance(page, 500);
  expect(await run(page, "return [...o.fadinglender.contentItem.children].filter((item) => item.objectName).map((item) => [item.objectName, item.y])")).toEqual([["three", 0]]);
  await run(page, "o.list.forceLayout()");
  expect(await run(page, "return [...o.list.contentItem.children].filter((item) => item.objectName).map((item) => item.objectName)")).toEqual(["one", "two", "four"]);
});

// Its transition stops there, as Qt's does, but for one that goes from a
// list to another list: that one goes on in Qt, until the item is not to be
// seen in the list that shows it.
for (const view of ["list", "path", "column", "fadinglender"]) {
  test(`an object on its way out that a ${view} shows has its place there`, async ({ page }) => {
    await open(page, "delayremoveends&still");
    await run(page, "window.one = o.fadinglent.get(1); o.fadinglent.remove(1)");
    await run(page, "window.one.ListView.delayRemove = false");
    await advance(page, 100);
    const back = view === "fadinglender";
    await run(page, back ? "o.fadinglent.insert(0, window.one)" : `o.${view}Taken.append(window.one)`);
    await run(page, "o.fadinglent.remove(2)");
    await advance(page, 500);
    const at = "window.one.$node.getBoundingClientRect().y";
    expect(await run(page, `return [o.${view}.$node.contains(window.one.$node), window.one.opacity, ${at} - o.${view}.$node.getBoundingClientRect().y]`)).toEqual([true, 0.5, 0]);
    // Another model of the list it went from is not about it.
    if (back) return;
    await run(page, "o.fadinglender.model = null");
    expect(await run(page, `return o.${view}.$node.contains(window.one.$node)`)).toBe(true);
  });

  if (view === "fadinglender") continue;
  test(`an object that goes from a list to a ${view} in one handler has no transition`, async ({ page }) => {
    await open(page, "delayremoveends&still");
    await run(page, `window.one = o.fadinglent.get(1); o.fadinglent.remove(1); o.${view}Taken.append(window.one); window.one.ListView.delayRemove = false`);
    await advance(page, 100);
    const at = "window.one.$node.getBoundingClientRect().y";
    expect(await run(page, `return [o.${view}.$node.contains(window.one.$node), window.one.opacity, ${at} - o.${view}.$node.getBoundingClientRect().y]`)).toEqual([true, 1, 0]);
    expect(await run(page, "return o.fadinglender.contentItem.children.includes(window.one)")).toBe(false);
  });
}

test("a type made of a list or a grid holds rows as they do", async ({ page }) => {
  await open(page, "delayremovetype");
  for (const [view, model, attached] of [["shelf", "shelved", "ListView"], ["board", "boarded", "GridView"]]) {
    const names = `return [...o.${view}.contentItem.children].map((item) => item.objectName).filter(Boolean).sort().join(" ")`;
    await run(page, `o.${model}.remove(1)`);
    expect(await run(page, names)).toBe("a b c");
    expect(await log(page)).toBe("removed b");
    await run(page, `child(o.${view}, "b").${attached}.delayRemove = false`);
    expect(await run(page, names)).toBe("a c");
  }
});
