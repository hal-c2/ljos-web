// One focus: the runtime's and the page's are the same. A screen reader
// says what the page's focus is on, and the keys a reader types go where
// the page's focus is, so the item with active focus is the one whose
// element has the page's focus, however it came to have it: a press, a
// key, or the page's focus put on it from outside the runtime (#298).
import { expect, open, rect, test } from "./open.js";

const focused = (page) =>
  page.evaluate(() => {
    const at = document.activeElement;
    if (at === document.body) return { owner: null, tag: "BODY" };
    const owner = Object.keys(window.objects).find((name) => {
      const item = window.objects[name];
      return Boolean(item?.$node) && (item.$node === at || item.$node.contains(at));
    });
    return { owner: owner ?? null, tag: at?.tagName ?? null };
  });

const active = (page, name) => page.evaluate((name) => window.objects[name].activeFocus, name);

const press = async (page, name) => {
  const { x, y, width, height } = await rect(page, name);
  await page.mouse.click(x + width / 2, y + height / 2);
};

// Something of the page's own, outside the scene, that a reader can be on:
// a link of the site's, its code, a Skip-to-content target.
const outside = (page) =>
  page.evaluate(() => {
    const button = document.createElement("button");
    button.textContent = "Elsewhere";
    button.id = "elsewhere";
    document.body.append(button);
  });

test("a press that focuses a control puts the page's focus on it", async ({ page }) => {
  await open(page, "tabdom");
  await press(page, "one");
  expect(await active(page, "one")).toBe(true);
  expect(await focused(page)).toEqual({ owner: "one", tag: "BUTTON" });
  await expect(page.locator(":focus")).toHaveRole("button");
  await expect(page.locator(":focus")).toHaveAccessibleName("One");
  // A press is no key: the style draws no focus of its own, and the
  // browser does not ring it either.
  expect(await page.evaluate(() => window.objects.one.visualFocus)).toBe(false);
  expect(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle)).toBe("none");

  await press(page, "two");
  expect(await active(page, "one")).toBe(false);
  expect(await focused(page)).toEqual({ owner: "two", tag: "BUTTON" });
  // And the keys go on from there.
  await page.keyboard.press("Shift+Tab");
  expect(await focused(page)).toEqual({ owner: "one", tag: "BUTTON" });
  expect(await active(page, "one")).toBe(true);
});

test("a press on nothing that takes focus leaves the focus where it is", async ({ page }) => {
  await open(page, "tabdom");
  await press(page, "one");
  const { x, y } = await rect(page, "one");
  // Below the link and right of the field: only the scene is there.
  await page.mouse.click(x + 250, y + 100);
  expect(await active(page, "one")).toBe(true);
  expect(await focused(page)).toEqual({ owner: "one", tag: "BUTTON" });
});

test("the page's focus leaving the scene takes the runtime's with it, and a press brings it back", async ({ page }) => {
  await open(page, "tabdom");
  await outside(page);
  await press(page, "one");
  await page.locator("#elsewhere").focus();
  // The button keeps its focus in its scope, as an item in a window that
  // is not the active one does, without the keys.
  expect(await active(page, "one")).toBe(false);
  expect(await page.evaluate(() => window.objects.one.focus)).toBe(true);
  // Keys typed elsewhere are not the scene's.
  await page.evaluate(() => {
    window.clicked = 0;
    window.objects.one.clicked.connect(() => window.clicked++);
  });
  await page.keyboard.press("Space");
  expect(await page.evaluate(() => window.clicked)).toBe(0);

  await press(page, "two");
  expect(await active(page, "two")).toBe(true);
  expect(await focused(page)).toEqual({ owner: "two", tag: "BUTTON" });
});

test("the page's focus put on an item's element gives that item the keys", async ({ page }) => {
  await open(page, "tabdom");
  await outside(page);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  expect(await active(page, "two")).toBe(true);
  await page.locator("#elsewhere").focus();
  expect(await active(page, "two")).toBe(false);
  // As a screen reader or the page's code puts it back on the first.
  await page.evaluate(() => window.objects.one.$node.focus());
  expect(await active(page, "one")).toBe(true);
  expect(await active(page, "two")).toBe(false);
  await page.evaluate(() => {
    window.clicked = 0;
    window.objects.one.clicked.connect(() => window.clicked++);
  });
  await page.keyboard.press("Space");
  expect(await page.evaluate(() => window.clicked)).toBe(1);

  // Back from elsewhere to the window's own element, not onto an item:
  // what had the keys has them again.
  await page.locator("#elsewhere").focus();
  expect(await active(page, "one")).toBe(false);
  await page.evaluate(() => {
    const view = window.objects.one.parent.parent.$node;
    view.tabIndex = -1;
    view.focus();
  });
  expect(await active(page, "one")).toBe(true);
  expect(await page.evaluate(() => window.objects.one.parent.parent.activeFocus)).toBe(false);
});
