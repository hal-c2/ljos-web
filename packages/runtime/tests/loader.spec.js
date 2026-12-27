import { test as plain } from "@playwright/test";
import { expect, open, rect, test } from "./open.js";

const ready = (page, name) => page.waitForFunction((name) => window.objects[name].status === 1, name);

test("a Loader is as big as its item, or its item as big as it", async ({ page }) => {
  await open(page, "loader");
  await ready(page, "later");
  const read = await page.evaluate(() => {
    const { bare, natural, sized, half, filled, inactive, object, made } = window.objects;
    const size = (item) => [item.width, item.height];
    const both = (loader) => [...size(loader), loader.implicitWidth, loader.implicitHeight, ...size(loader.item)];
    return {
      bare: [bare.status, bare.item, ...size(bare), bare.progress, bare.sourceComponent],
      natural: [natural.status, natural.progress, natural.item.parent === natural, natural.children.length, ...both(natural)],
      sized: both(sized),
      half: both(half),
      filled: both(filled),
      inactive: [inactive.status, inactive.item, inactive.children.length],
      object: [object.status, object.item.value, ...size(object), object.children.length],
      made: [made.rect, made.implicit],
    };
  });
  expect(read).toEqual({
    // Qt 6.11: a Loader given nothing has a null sourceComponent.
    bare: [0, null, 0, 0, 0, null],
    natural: [1, 1, true, 1, 60, 30, 60, 30, 60, 30],
    // A size the item was given is not an implicit one.
    sized: [120, 80, 0, 0, 120, 80],
    half: [120, 35, 70, 35, 120, 35],
    filled: [200, 100, 0, 0, 200, 100],
    inactive: [0, null, 0],
    object: [1, 3, 0, 0, 0],
    made: [4, 1],
  });
  expect(await rect(page, "sized")).toEqual({ x: 100, y: 0, width: 120, height: 80 });
  const item = await page.evaluate(() => {
    const { x, y, width, height } = window.objects.half.item.$node.getBoundingClientRect();
    return { x, y, width, height };
  });
  expect(item).toEqual({ x: 0, y: 100, width: 120, height: 35 });
});

test("a Loader makes its item when it is active and unmakes it when it is not", async ({ page }) => {
  await open(page, "loader");
  const read = await page.evaluate(() => {
    const { natural, parts, log, made } = window.objects;
    const out = { start: log.filter((line) => !line.startsWith("file")) };
    const said = () => log.splice(0).join(", ");
    said();
    const first = natural.item;
    first.width = 90;
    out.grown = [natural.width, natural.implicitWidth];
    natural.width = 40;
    out.set = [natural.width, first.width, natural.implicitWidth, said()];
    natural.active = false;
    out.inactive = [natural.status, natural.item, natural.width, natural.implicitWidth, natural.children.length, said()];
    natural.active = true;
    out.active = [natural.status, natural.item.width, natural.item === first, made.rect, said()];
    natural.sourceComponent = parts.implicit;
    out.changed = [natural.status, natural.item.width, natural.implicitWidth, natural.height, natural.children.length, said()];
    natural.sourceComponent = undefined;
    out.unset = [natural.status, natural.item, natural.progress, natural.height, said()];
    return out;
  });
  expect(read).toEqual({
    start: ["item", "status 1", "loaded 60"],
    grown: [90, 90],
    set: [40, 40, 0, ""],
    inactive: [0, null, 40, 0, 0, "item null, status 0"],
    // Another item, as wide as the Loader was told to be.
    active: [1, 40, false, 5, "item, status 1, loaded 40"],
    changed: [1, 40, 70, 35, 1, "item, loaded 40"],
    unset: [0, null, 0, 0, "item null, status 0"],
  });
});

test("an asynchronous Loader makes its item once whoever asked has gone on", async ({ page }) => {
  await open(page, "loader");
  const read = await page.evaluate(async () => {
    const { later, bare, parts } = window.objects;
    await new Promise((resolve) => (later.status === 1 ? resolve() : later.loaded.connect(resolve)));
    const out = { later: [later.status, later.item.width, later.width, later.progress] };
    bare.asynchronous = true;
    bare.sourceComponent = parts.rect;
    out.during = [bare.status, bare.item, bare.progress];
    // What is asked for meanwhile is what is made.
    bare.sourceComponent = parts.implicit;
    await new Promise((resolve) => bare.loaded.connect(resolve));
    out.after = [bare.status, bare.item.implicitWidth, bare.width, bare.progress, bare.children.length];
    return out;
  });
  expect(read).toEqual({ later: [1, 60, 60, 1], during: [2, null, 0], after: [1, 70, 70, 1, 1] });
});

test("a source the compiler saw is a component, loaded there and then", async ({ page }) => {
  await open(page, "loader");
  const loaded = await page.evaluate(() => {
    const { file, log } = window.objects;
    window.first = file.item;
    return [file.status, file.progress, file.width, file.height, file.item.label, file.item.parent === file, log.filter((line) => line.startsWith("file"))];
  });
  expect(loaded).toEqual([1, 1, 80, 45, "none", true, ["file none"]]);
  expect(await rect(page, "file")).toEqual({ x: 100, y: 200, width: 80, height: 45 });
  // The same source again, and what its item's properties begin as: the
  // item is there, and `loaded` has been heard, when `setSource` returns.
  const again = await page.evaluate(() => {
    const { file, bare, parts, log } = window.objects;
    file.setSource(parts.card, { label: "set", height: 20 });
    const out = [file.status, file.item === window.first, file.item.label, file.height, file.source === parts.card];
    out.push(log.filter((line) => line.startsWith("file")));
    // Assigned, it is the same.
    bare.source = parts.card;
    return [...out, bare.status, bare.item.label, bare.width];
  });
  expect(again).toEqual([1, false, "set", 20, true, ["file none", "file set"], 1, "none", 80]);
});

test("a source that is a function imports the component's module", async ({ page }) => {
  await open(page, "loader");
  const during = await page.evaluate(() => {
    const { file, parts } = window.objects;
    file.setSource(parts.module, { label: "set", height: 20 });
    return [file.status, file.item, file.progress, file.source === parts.module];
  });
  expect(during).toEqual([2, null, 0, true]);
  await ready(page, "file");
  const after = await page.evaluate(() => {
    const { file, bare, parts, log } = window.objects;
    const out = [file.item.label, file.width, file.height, log.filter((line) => line.startsWith("file"))];
    bare.source = parts.module;
    bare.source = "";
    return [...out, bare.status, bare.item];
  });
  expect(after).toEqual(["set", 80, 20, ["file none", "file set"], 0, null]);
  // What was let go of while it was on its way never comes.
  await page.evaluate(() => window.objects.parts.module().then(() => true));
  expect(await page.evaluate(() => [window.objects.bare.status, window.objects.bare.item])).toEqual([0, null]);
});

// Not the scenes' `test`: these warn, and are meant to.
plain("a source that cannot be loaded is an error the console tells of", async ({ page }) => {
  const warnings = [];
  page.on("console", (message) => {
    if (message.type() === "warning") warnings.push(message.text());
  });
  await open(page, "loader");
  const url = "https://example.test/parts/Missing.qml";
  const read = await page.evaluate((url) => {
    const { bare } = window.objects;
    bare.source = url;
    return [bare.status, bare.status === bare.$type.Error, bare.item, bare.progress, bare.width];
  }, url);
  expect(read).toEqual([3, true, null, 1, 0]);
  expect(warnings).toEqual([`Loader: cannot load ${url}: only a QML file the compiler saw can be loaded`]);
  // A module that does not come.
  await page.evaluate(() => {
    const { natural } = window.objects;
    natural.source = () => Promise.reject(new Error("no such module"));
    natural.sourceComponent = undefined;
  });
  await page.waitForFunction(() => window.objects.natural.status === 3);
  expect(await page.evaluate(() => [window.objects.natural.item, window.objects.natural.progress])).toEqual([null, 1]);
  expect(warnings[1]).toBe("Loader: cannot load no such module");
  expect(warnings).toHaveLength(2);
});

// What a component throws as it is made is told of as the page's own error,
// and the Loader says that nothing is to come: it is not still loading.
plain("a component that cannot be made is an error, there and then or once its module has come", async ({ page }) => {
  const failed = [];
  page.on("pageerror", (error) => failed.push(error.message));
  await open(page, "loader");
  await page.evaluate(() => {
    const { bare, natural } = window.objects;
    const broken = (why) => () => {
      throw new Error(why);
    };
    natural.sourceComponent = undefined;
    natural.source = () => Promise.resolve({ default: broken("not made later") });
    bare.asynchronous = true;
    bare.sourceComponent = Object.assign(broken("not made"), { $component: true });
  });
  await page.waitForFunction(() => window.objects.natural.status !== 2 && window.objects.bare.status !== 2);
  const read = () => page.evaluate(() => ["bare", "natural"].map((name) => window.objects[name]).map(({ status, item, progress }) => [status, item, progress]));
  expect(await read()).toEqual([
    [3, null, 1],
    [3, null, 1],
  ]);
  await expect.poll(() => [...failed].sort()).toEqual(["not made", "not made later"]);
  // Another that can be is made as ever.
  await page.evaluate(() => void (window.objects.bare.sourceComponent = window.objects.parts.rect));
  await ready(page, "bare");
});

// What Qt 6.11 answers for the scene, as it is made and once `late` loads.
const QT_IN_LAYOUT = [
  [
    [15, 15, 124, 96, 124, 64],
    [0, 18, 60, 60, 60, 60],
    [0, 0, 60, 60, 60, 60],
    [60, 16, 64, 64, 0, 0],
    null,
    [0, 0, 90, 126, 90, 126],
    [0, 18, 60, 60, 60, 60],
    [0, 0, 60, 60, 60, 60],
  ],
  [
    [15, 15, 124, 96, 124, 64],
    [0, 18, 60, 60, 60, 60],
    [0, 0, 60, 60, 60, 60],
    [60, 16, 64, 64, 60, 60],
    [0, 0, 64, 64, 60, 60],
    [0, 0, 90, 126, 90, 126],
    [0, 18, 60, 60, 60, 60],
    [0, 0, 60, 60, 60, 60],
  ],
];

test("what a Loader loads as it is made is there before its layout looks at it", async ({ page }) => {
  await open(page, "loaderlayout");
  expect(await page.evaluate(() => window.scene.answers())).toEqual(QT_IN_LAYOUT[0]);
  await page.evaluate(() => window.scene.step(0));
  expect(await page.evaluate(() => window.scene.answers())).toEqual(QT_IN_LAYOUT[1]);
});
