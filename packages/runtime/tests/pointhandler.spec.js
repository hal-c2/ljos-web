// PointHandler, and Ljos.Ui's Pointer, which is it in Ljós's API: what
// ljos-ui's features/input/point-handler.feature says Qt 6.11 does. It
// follows the pointer that presses its item without taking it, so a
// TapHandler there still taps. And a gesture's `takeOver`, which is its
// grab permissions as Ljós's API has them
// (features/input/ljos-gestures.feature).
import { expect, open, test } from "./open.js";

const scene = (page, name) => page.evaluate((name) => window.scene[name], name);
const clear = (page) => page.evaluate(() => window.scene.clear());

for (const name of ["pointhandler", "pointer"]) {
  test(`${name}: a press makes the handler active with the point in its item`, async ({ page }) => {
    await open(page, name);
    await page.mouse.move(60, 50);
    await page.mouse.down();
    expect(await scene(page, "log")).toBe("grab=1 active=true t=0,0 p=10,10 ");
  });

  test(`${name}: a move tells how far the pointer went, then where it is, and the point keeps where the press was`, async ({ page }) => {
    await open(page, name);
    await page.mouse.move(60, 50);
    await page.mouse.down();
    await clear(page);
    await page.mouse.move(62, 53);
    expect(await scene(page, "log")).toBe("t=2,3 p=12,13 ");
    expect(await scene(page, "pressX")).toBe(10);
    expect(await scene(page, "sceneY")).toBe(53);
  });

  test(`${name}: the release empties the point and keeps the translation, and the tap is its item's still`, async ({ page }) => {
    await open(page, name);
    await page.mouse.move(60, 50);
    await page.mouse.down();
    await page.mouse.move(62, 53);
    await clear(page);
    await page.mouse.up();
    expect(await scene(page, "log")).toBe("tapped active=false t=2,3 p=0,0 grab=2 ");
    expect(await scene(page, "pointId")).toBe(-1);
    await clear(page);
    await page.mouse.move(60, 50);
    await page.mouse.down();
    await page.mouse.up();
    expect(await scene(page, "log")).toBe("grab=1 active=true t=0,0 p=10,10 tapped active=false t=0,0 p=0,0 grab=2 ");
  });
}

// How far each moved depends on how the drag is cut into moves: the two
// files are dragged alike, and move alike.
test("a drag handler that may take over from anything takes the drag from one inside it, as Qt's and as Ljós's takeOver", async ({ page }) => {
  const dragged = async (name) => {
    await open(page, name);
    await page.mouse.move(20, 20);
    await page.mouse.down();
    for (let x = 22; x <= 60; x += 2) await page.mouse.move(x, 20);
    await page.mouse.up();
    return page.evaluate(() => [window.scene.log, window.scene.inner.x, window.scene.outer.x]);
  };
  const qt = await dragged("takeover");
  expect(qt[0]).toBe("inner.active=true inner.active=false outer.active=true outer.active=false ");
  expect(qt[1]).toBeGreaterThan(0);
  expect(qt[2]).toBeGreaterThan(0);
  expect(await dragged("takeoverljos")).toEqual(qt);
});

test("takeOver is a view of grabPermissions: true is taking over from anything, false the gesture's own", async ({ page }) => {
  await open(page, "takeoverljos");
  const read = () =>
    page.evaluate(() => {
      const { outerDrag, innerDrag } = window.scene;
      return [outerDrag.takeOver, outerDrag.grabPermissions, innerDrag.takeOver, innerDrag.grabPermissions];
    });
  expect(await read()).toEqual([true, 0x0f, false, 0xf6]);
  expect(
    await page.evaluate(() => {
      const { outerDrag, innerDrag } = window.scene;
      outerDrag.takeOver = false;
      innerDrag.takeOver = true;
      window.flush();
      return [outerDrag.takeOver, outerDrag.grabPermissions, innerDrag.takeOver, innerDrag.grabPermissions];
    }),
  ).toEqual([false, 0xf6, true, 0x0f]);
});

test("a takeOver bound to a property follows it, as the grab permissions it stands for", async ({ page }) => {
  await open(page, "takeoverljos");
  const read = () => page.evaluate(() => [window.scene.boundDrag.takeOver, window.scene.boundDrag.grabPermissions]);
  expect(await read()).toEqual([false, 0xf6]);
  await page.evaluate(() => {
    window.scene.greedy = true;
    window.flush();
  });
  expect(await read()).toEqual([true, 0x0f]);
  await page.evaluate(() => {
    window.scene.greedy = false;
    window.flush();
  });
  expect(await read()).toEqual([false, 0xf6]);
});

// `takeOverChanged` is the change of `takeOver`: told when it turns, and
// not when the grab permissions change in a way it does not show.
test("onTakeOverChanged is told when takeOver changes, and only then", async ({ page }) => {
  await open(page, "takeoverljos");
  // What is told when `name` of `target` (the scene or its drag) is written.
  const write = (target, name, value) =>
    page.evaluate(
      ([target, name, value]) => {
        const { scene } = window;
        scene.log = "";
        (target === "drag" ? scene.boundDrag : scene)[name] = value;
        window.flush();
        return scene.log;
      },
      [target, name, value],
    );
  expect(await write("scene", "greedy", true)).toBe("takeOver=true ");
  expect(await write("scene", "greedy", false)).toBe("takeOver=false ");
  // Permissions that are still not taking over from anything.
  expect(await write("drag", "grabPermissions", 0xf7)).toBe("");
  expect(await write("drag", "grabPermissions", 0x0f)).toBe("takeOver=true ");
});
