// The keyboard switches Ljos.Controls turns on (#283): `pressesOnEnter`,
// `fullKeyboard`, `menubarKeys`, `windowSplitter` and `collapseDuration`.
// What is expected is what ljos-ui's engine answers for the same QML
// (features/controls/ljos-button-keys.feature, ljos-style-range-slider,
// ljos-menu-bar-keys, ljos-split-view-handles, ljos-style-split-view), and
// with a switch off, what Qt 6's own styles do.
import { expect, open, test } from "./open.js";
import { still } from "./follow.js";
import { advance, call, read, set, take } from "./notes.js";

const Return = 16777220;

const focus = (page, name) => call(page, `${name}.forceActiveFocus`);

test.describe("pressesOnEnter", () => {
  for (const name of ["button", "tool", "round", "tab", "delegate"]) {
    test(`Return, Enter and Space press a Ljós ${name}, let it go and click it`, async ({ page }) => {
      await open(page, "ljoscontrolkeys");
      await focus(page, name);
      for (const key of ["Enter", "NumpadEnter", "Space"]) {
        await take(page);
        await page.keyboard.press(key);
        expect(await take(page), key).toEqual([`${name}.pressed`, `${name}.released`, `${name}.clicked`]);
      }
    });
  }

  for (const name of ["check", "toggle", "radio", "basic", "basicCheck", "plain"]) {
    test(`Return does not press ${name}, and goes on to the items it is in`, async ({ page }) => {
      await open(page, "ljoscontrolkeys");
      await focus(page, name);
      await take(page);
      await page.keyboard.press("Enter");
      expect(await take(page)).toEqual([`parent ${Return}`]);
      expect(await read(page, `${name}.pressed`)).toEqual([false]);
      // Space is still theirs.
      await page.keyboard.press("Space");
      expect(await take(page)).toEqual(name === "plain" ? ["plain.clicked"] : [`${name}.clicked`]);
    });
  }

  test("a button of an application's own presses on Return when it says so", async ({ page }) => {
    await open(page, "ljoscontrolkeys");
    await focus(page, "own");
    await take(page);
    await page.keyboard.press("Enter");
    expect(await take(page)).toEqual(["own.pressed", "own.released", "own.clicked"]);
  });

  test("the key that went down on a button is the one whose release clicks it", async ({ page }) => {
    await open(page, "ljoscontrolkeys");
    await focus(page, "button");
    await take(page);
    await page.keyboard.down("Space");
    await page.keyboard.up("Enter");
    expect(await take(page)).toEqual(["button.pressed"]);
    expect(await read(page, "button.pressed")).toEqual([true]);
    // Return going down while Space holds the button presses it no more.
    await page.keyboard.press("Enter");
    expect(await take(page)).toEqual([]);
    expect(await read(page, "button.pressed")).toEqual([true]);
    await page.keyboard.up("Space");
    expect(await take(page)).toEqual(["button.released", "button.clicked"]);
  });

  test("a press Return began ends on Return though the button no longer presses on it", async ({ page }) => {
    await open(page, "ljoscontrolkeys");
    await focus(page, "turning");
    await take(page);
    await page.keyboard.press("Enter");
    expect(await take(page)).toEqual(["turning.released", "turning.clicked"]);
    expect(await read(page, "turning.pressed", "turning.pressesOnEnter")).toEqual([false, false]);
  });

  test("a menu's rows take Return whatever their style says of buttons", async ({ page }) => {
    await open(page, "ljoscontrolkeys");
    await call(page, "menu.open");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await take(page);
    await page.keyboard.press("Enter");
    expect(await take(page)).toEqual(["open.triggered"]);
  });
});

test.describe("fullKeyboard", () => {
  test("a Ljós slider takes the slider pattern's keys, as far as the track", async ({ page }) => {
    await open(page, "ljoscontrolkeys");
    await focus(page, "slider");
    const after = async (key) => {
      await page.keyboard.press(key);
      return (await read(page, "slider.value"))[0];
    };
    expect(await after("ArrowUp")).toBe(21);
    expect(await after("PageUp")).toBe(26);
    expect(await after("End")).toBe(50);
    expect(await after("Home")).toBe(0);
    expect(await after("ArrowDown")).toBe(0);
    expect(await take(page)).toEqual(["slider.moved", "slider.moved", "slider.moved", "slider.moved"]);
    expect(await after("ArrowRight")).toBe(1);
    expect(await after("PageDown")).toBe(0);
  });

  test("Left and Right go the other way on a slider that reads from the right", async ({ page }) => {
    await open(page, "ljoscontrolkeys");
    await focus(page, "mirroredSlider");
    await page.keyboard.press("ArrowLeft");
    expect(await read(page, "mirroredSlider.value")).toEqual([21]);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    expect(await read(page, "mirroredSlider.value")).toEqual([19]);
  });

  test("both pairs of arrow keys and the page keys step a range slider's handle", async ({ page }) => {
    await open(page, "ljoscontrolkeys");
    await focus(page, "range");
    const first = async (key) => {
      await page.keyboard.press(key);
      return (await read(page, "range.first.value"))[0];
    };
    expect(await first("ArrowRight")).toBe(21);
    expect(await first("ArrowUp")).toBe(22);
    expect(await first("ArrowDown")).toBe(21);
    expect(await first("ArrowLeft")).toBe(20);
    expect(await take(page)).toEqual(["range.first.moved", "range.first.moved", "range.first.moved", "range.first.moved"]);
    expect(await first("PageUp")).toBe(30);
    expect(await first("PageDown")).toBe(20);
    expect(await first("PageDown")).toBe(10);
  });

  test("Home and End go as far as the other handle lets a handle go", async ({ page }) => {
    await open(page, "ljoscontrolkeys");
    await focus(page, "range");
    await page.keyboard.press("End");
    expect(await read(page, "range.first.value")).toEqual([80]);
    await page.keyboard.press("Home");
    expect(await read(page, "range.first.value")).toEqual([0]);
    await page.keyboard.press("Tab");
    expect(await read(page, "range.second.handle.activeFocus")).toEqual([true]);
    await page.keyboard.press("End");
    expect(await read(page, "range.second.value")).toEqual([100]);
    await page.keyboard.press("Home");
    expect(await read(page, "range.second.value", "range.first.value")).toEqual([0, 0]);
  });

  test("Left and Right go the other way on a range slider that reads from the right", async ({ page }) => {
    await open(page, "ljoscontrolkeys");
    await focus(page, "mirroredRange");
    await page.keyboard.press("ArrowLeft");
    expect(await read(page, "mirroredRange.first.value")).toEqual([21]);
    await page.keyboard.press("ArrowRight");
    expect(await read(page, "mirroredRange.first.value")).toEqual([20]);
  });

  test("with the switch off, a slider keeps to Qt's arrows along it", async ({ page }) => {
    await open(page, "ljoscontrolkeys");
    await focus(page, "basicSlider");
    for (const key of ["Home", "End", "PageUp", "PageDown", "ArrowUp", "ArrowDown"]) {
      await page.keyboard.press(key);
      expect(await read(page, "basicSlider.value"), key).toEqual([5]);
    }
    await page.keyboard.press("ArrowRight");
    expect(await read(page, "basicSlider.value")).toEqual([6]);
    await focus(page, "basicRange");
    for (const key of ["Home", "End", "PageUp", "ArrowUp"]) {
      await page.keyboard.press(key);
      expect(await read(page, "basicRange.first.value", "basicRange.second.value"), key).toEqual([2, 8]);
    }
  });
});

test.describe("menubarKeys", () => {
  const bar = (page, of = "bar") =>
    page.evaluate((of) => {
      const scene = window.scene;
      return { lit: scene.lit(scene[of]), open: scene.open(scene[of]) };
    }, of);
  const menu = (page, title) =>
    page.evaluate((title) => {
      const menu = window.scene.menu(window.scene.bar, title);
      return { visible: menu.visible, activeFocus: menu.activeFocus, currentIndex: menu.currentIndex };
    }, title);

  test("Tab goes to the bar and highlights its first item, Shift+Tab leaves it with none", async ({ page }) => {
    await open(page, "ljosmenubarkeys");
    await page.keyboard.press("Tab");
    expect(await read(page, "bar.activeFocus")).toEqual([true]);
    expect(await bar(page)).toEqual({ lit: ["File"], open: [] });
    await page.keyboard.press("Shift+Tab");
    expect(await read(page, "before.activeFocus")).toEqual([true]);
    expect(await bar(page)).toEqual({ lit: [], open: [] });
  });

  for (const [first, second, item] of [
    ["ArrowRight", "ArrowRight", "View"],
    ["ArrowRight", "ArrowLeft", "File"],
    ["ArrowLeft", "ArrowRight", "File"],
    ["ArrowLeft", "ArrowLeft", "Edit"],
    ["End", "Home", "File"],
    ["Home", "End", "View"],
    ["End", "ArrowRight", "File"],
  ]) {
    test(`${first}, ${second} highlight ${item}, around the ends`, async ({ page }) => {
      await open(page, "ljosmenubarkeys");
      await page.keyboard.press("Tab");
      await page.keyboard.press(first);
      await page.keyboard.press(second);
      expect(await bar(page)).toEqual({ lit: [item], open: [] });
    });
  }

  test("Tab comes back to the item the bar highlighted last", async ({ page }) => {
    await open(page, "ljosmenubarkeys");
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    expect(await read(page, "bar.activeFocus")).toEqual([true]);
    expect(await bar(page)).toEqual({ lit: ["Edit"], open: [] });
  });

  for (const key of ["Control+ArrowRight", "Alt+ArrowLeft", "Meta+End", "Alt+ArrowDown"]) {
    test(`${key} is not the bar's, and the highlight stays`, async ({ page }) => {
      await open(page, "ljosmenubarkeys");
      await page.keyboard.press("Tab");
      await page.keyboard.press(key);
      expect(await bar(page)).toEqual({ lit: ["File"], open: [] });
    });
  }

  for (const key of ["ArrowDown", "Enter", "NumpadEnter", "Space"]) {
    test(`${key} opens the highlighted item's menu on its first item`, async ({ page }) => {
      await open(page, "ljosmenubarkeys");
      await page.keyboard.press("Tab");
      await page.keyboard.press(key);
      expect(await menu(page, "File")).toEqual({ visible: true, activeFocus: true, currentIndex: 0 });
    });
  }

  test("Up opens the menu on its last item", async ({ page }) => {
    await open(page, "ljosmenubarkeys");
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowUp");
    expect(await menu(page, "File")).toEqual({ visible: true, activeFocus: true, currentIndex: 2 });
  });

  test("Right in an open menu opens the next on its first item; Escape gives the bar its item back", async ({ page }) => {
    await open(page, "ljosmenubarkeys");
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight");
    expect((await menu(page, "File")).visible).toBe(false);
    expect(await menu(page, "Edit")).toEqual({ visible: true, activeFocus: true, currentIndex: 0 });
    await page.keyboard.press("Escape");
    await expect.poll(() => bar(page)).toEqual({ lit: ["Edit"], open: [] });
    expect(await read(page, "bar.activeFocus")).toEqual([true]);
  });

  test("the keys pass over an item and a row that are not shown", async ({ page }) => {
    await open(page, "ljosmenubarkeys");
    await set(page, "hideFile", true);
    await set(page, "hideCut", true);
    await page.keyboard.press("Tab");
    expect(await bar(page)).toEqual({ lit: ["Edit"], open: [] });
    for (const [first, second, item] of [
      ["ArrowRight", "ArrowRight", "Edit"],
      ["End", "Home", "Edit"],
      ["ArrowLeft", "ArrowLeft", "Edit"],
    ]) {
      await page.keyboard.press("Home");
      await page.keyboard.press(first);
      await page.keyboard.press(second);
      expect(await bar(page), `${first}, ${second}`).toEqual({ lit: [item], open: [] });
    }
    await page.keyboard.press("ArrowDown");
    expect(await menu(page, "Edit")).toEqual({ visible: true, activeFocus: true, currentIndex: 1 });
    await page.keyboard.press("ArrowLeft");
    expect(await bar(page)).toEqual({ lit: ["View"], open: ["View"] });
    await page.keyboard.press("ArrowRight");
    expect(await bar(page)).toEqual({ lit: ["Edit"], open: ["Edit"] });
  });

  test("the item the pointer left stays highlighted while the bar has the keyboard", async ({ page }) => {
    await open(page, "ljosmenubarkeys");
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => {
      const { x, y, width, height } = window.scene.item(window.scene.bar, "Edit").$node.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    });
    await page.mouse.move(at.x, at.y);
    await page.mouse.move(580, 200);
    expect(await bar(page)).toEqual({ lit: ["Edit"], open: [] });
    await page.keyboard.press("ArrowDown");
    expect(await bar(page)).toEqual({ lit: ["Edit"], open: ["Edit"] });
  });

  test("with the switch off, a bar keeps to Qt's keys: no Home or End", async ({ page }) => {
    await open(page, "ljosmenubarkeys");
    await focus(page, "basicBar");
    await page.keyboard.press("ArrowRight");
    const was = await bar(page, "basicBar");
    await page.keyboard.press("End");
    expect(await bar(page, "basicBar")).toEqual(was);
    await page.keyboard.press("Home");
    expect(await bar(page, "basicBar")).toEqual(was);
  });
});

test.describe("windowSplitter", () => {
  const width = (page, ...names) => read(page, ...names.map((name) => `${name}.width`));
  const separator = (page, name = "Resize") => page.getByRole("separator", { name });

  test("the middle handle moves the pane before it and no other", async ({ page }) => {
    await still(page, "ljossplitviewkeys");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowRight");
    expect(await width(page, "m", "a")).toEqual([116, 100]);
    await page.keyboard.press("Home");
    expect(await width(page, "m", "a")).toEqual([50, 100]);
  });

  test("a fold another handle interrupts ends where it was going", async ({ page }) => {
    await still(page, "ljossplitviewkeys");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await advance(page, 50);
    const folding = (await width(page, "a"))[0];
    expect(folding).toBeGreaterThan(50);
    expect(folding).toBeLessThan(100);
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowRight");
    expect(await width(page, "a", "m")).toEqual([50, 116]);
    await advance(page, 500);
    expect(await width(page, "a")).toEqual([50]);
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Enter");
    await advance(page, 500);
    expect(await width(page, "a", "m")).toEqual([100, 116]);
  });

  test("a fold its own handle interrupts ends where it was going", async ({ page }) => {
    await still(page, "ljossplitviewkeys");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await advance(page, 50);
    await page.keyboard.press("ArrowRight");
    expect(await width(page, "a")).toEqual([66]);
  });

  test("a fold that is running when the handles are made again ends where it was going", async ({ page }) => {
    await still(page, "ljossplitviewkeys");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await advance(page, 50);
    await set(page, "swap", true);
    expect(await width(page, "a")).toEqual([50]);
    await advance(page, 500);
    expect(await width(page, "a")).toEqual([50]);
  });

  test("a view that stops being a window splitter takes it back from its handles", async ({ page }) => {
    await open(page, "ljossplitviewkeys");
    await set(page, "three", false);
    await set(page, "splitter", false);
    await page.keyboard.press("Tab");
    await expect(separator(page)).toHaveCount(0);
    await page.keyboard.press("ArrowRight");
    expect(await width(page, "a")).toEqual([100]);
    await set(page, "splitter", true);
    await page.keyboard.press("Tab");
    await expect(separator(page)).toBeFocused();
  });

  test("a Ljós handle is a separator that says where it is, as a share of the view", async ({ page }) => {
    await open(page, "ljossplitviewstyle");
    expect(await read(page, "a.width", "b.x")).toEqual([100, 108]);
    const handle = separator(page);
    await expect(handle).toHaveAttribute("aria-valuenow", "25");
    await expect(handle).toHaveAttribute("aria-valuemin", "12.5");
    await expect(handle).toHaveAttribute("aria-valuemax", "50");
    expect(await page.evaluate(() => window.scene.part("focusRing").visible)).toBe(false);
    await page.keyboard.press("Tab");
    await expect(handle).toBeFocused();
    expect(await page.evaluate(() => window.scene.part("focusRing").visible)).toBe(true);
    await page.keyboard.press("ArrowRight");
    expect(await width(page, "a")).toEqual([116]);
    await expect(handle).toHaveAttribute("aria-valuenow", "29");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    expect(await width(page, "a")).toEqual([84]);
    await page.keyboard.press("End");
    expect(await width(page, "a")).toEqual([200]);
    await page.keyboard.press("Home");
    expect(await width(page, "a")).toEqual([50]);
  });

  test("a row that reads from the right is laid out and moved from the right", async ({ page }) => {
    await open(page, "ljossplitviewstyle");
    await set(page, "rtl", true);
    expect(await read(page, "a.x", "b.x")).toEqual([300, 0]);
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowLeft");
    expect(await read(page, "a.width", "a.x")).toEqual([116, 284]);
  });

  test("the arrow keys move a handle of a column up and down", async ({ page }) => {
    await open(page, "ljossplitviewstyle");
    await set(page, "column", true);
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowDown");
    expect(await read(page, "a.height")).toEqual([116]);
    await page.keyboard.press("ArrowRight");
    expect(await read(page, "a.height")).toEqual([116]);
    await page.keyboard.press("ArrowUp");
    expect(await read(page, "a.height")).toEqual([100]);
  });

  test("Enter folds a pane up over the view's collapseDuration, lit, and opens it again", async ({ page }) => {
    await still(page, "ljossplitviewstyle");
    const line = () => page.evaluate(() => String(window.scene.part("line").color));
    await page.keyboard.press("Tab");
    expect(await line()).not.toBe("#0066cc");
    await page.keyboard.press("Enter");
    await advance(page, 50);
    const folding = (await width(page, "a"))[0];
    expect(folding).toBeGreaterThan(50);
    expect(folding).toBeLessThan(100);
    await advance(page, 500);
    expect(await width(page, "a")).toEqual([50]);
    expect(await line()).toBe("#0066cc");
    await page.keyboard.press("Enter");
    await advance(page, 500);
    expect(await width(page, "a")).toEqual([100]);
    expect(await line()).not.toBe("#0066cc");
  });

  test("with reduced motion a pane folds at once, and its handle still fades to show it", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await still(page, "ljossplitviewstyle");
    const line = () => page.evaluate(() => String(window.scene.part("line").color));
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await advance(page, 20);
    expect(await width(page, "a")).toEqual([50]);
    expect(await line()).not.toBe("#0066cc");
    await advance(page, 500);
    expect(await line()).toBe("#0066cc");
  });

  test("with the switch off, Qt's handles take no keyboard", async ({ page }) => {
    await open(page, "ljossplitviewkeys");
    await set(page, "splitter", false);
    await page.keyboard.press("Tab");
    for (const key of ["ArrowRight", "End", "Enter"]) await page.keyboard.press(key);
    expect(await width(page, "a", "m")).toEqual([100, 100]);
    await expect(separator(page)).toHaveCount(0);
  });
});
