// An item whose role HTML has an element for is that element: a heading
// an `h1`–`h6`, a button a `button`, a window's client area `main`, a
// list `ul` and its items `li`. Its role is still said with ARIA, so a
// role that changes later is said too; a heading whose level changes
// becomes the element of its new level. What HTML's parser would not let
// stand is a `div` with its role. The scenarios are site-ljos/features/semantic-html.feature.
import { expect, open, test } from "./open.js";

const elements = (page) =>
  page.evaluate(() =>
    Object.fromEntries(
      Object.entries(window.scene.items()).map(([name, item]) => [name, item.$node.localName]),
    ),
  );

test("each item is the element its role names, where HTML lets it stand", async ({ page }) => {
  await open(page, "semantic");
  expect(await elements(page)).toEqual({
    banner: "header",
    navigation: "nav",
    home: "a",
    client: "main",
    title: "h1",
    plain: "h2",
    deep: "h3",
    inner: "div",
    list: "ul",
    stray: "div",
    action: "button",
    nested: "div",
    control: "button",
    label: "label",
    footer: "footer",
    steps: "ol",
    form: "form",
    innerForm: "div",
    section: "section",
    aside: "aside",
    quote: "blockquote",
    dropDown: "button",
    menuButton: "button",
  });
  // The Repeater's rows are the list's items.
  expect(await page.evaluate(() => [...window.scene.items().list.$node.children].map((child) => child.localName).filter((tag) => tag !== "div"))).toEqual(["li", "li"]);
});

test("the elements read as their roles, with no role lost", async ({ page }) => {
  await open(page, "semantic");
  await expect(page.getByRole("banner")).toHaveCount(1);
  await expect(page.getByRole("navigation", { name: "Site" })).toHaveCount(1);
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(page.getByRole("contentinfo")).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1, name: "Title" })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 2, name: "Plain" })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 3, name: "Deep" })).toHaveCount(1);
  await expect(page.getByRole("listitem")).toHaveCount(5);
  await expect(page.getByRole("list")).toHaveCount(2);
  await expect(page.getByRole("form", { name: "Sign up" })).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Part" })).toHaveCount(1);
  await expect(page.getByRole("complementary")).toHaveCount(1);
  await expect(page.getByRole("blockquote")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Act" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Nested" })).toHaveCount(1);
  await expect(page.getByRole("textbox", { name: "Your name" })).toHaveCount(1);
});

test("a heading whose level changes is the element of its new level", async ({ page }) => {
  await open(page, "semantic");
  await expect(page.locator("h1.qq")).not.toHaveAttribute("aria-level");
  await page.evaluate(() => window.scene.retitle());
  await expect(page.locator("h1.qq")).toHaveCount(0);
  const node = page.locator("h4.qq");
  await expect(node).toHaveText("Title");
  await expect(node).toHaveAttribute("role", "heading");
  await expect(node).not.toHaveAttribute("aria-level");
  await expect(page.getByRole("heading", { level: 4, name: "Title" })).toHaveCount(1);
  expect(await page.evaluate(() => window.scene.items().title.$node.localName)).toBe("h4");
});

test("a heading past the sixth level is an h6 that says its level, and is still written to", async ({ page }) => {
  await open(page, "semantic");
  await page.evaluate(() => window.scene.deepen());
  const node = page.locator("h6.qq");
  await expect(node).toHaveText("Title");
  await expect(node).toHaveAttribute("aria-level", "7");
  // What writes to the item's element writes to the one it is now.
  expect(await page.evaluate(() => window.scene.items().title.$node.style.transform)).toContain("12px");
});

test("an item that is HTML's own element looks as a div would", async ({ page }) => {
  await open(page, "semantic");
  const looks = await page.evaluate(() =>
    ["title", "list", "action", "footer", "steps", "form", "section", "aside", "quote", "dropDown"].map((name) => {
      const style = getComputedStyle(window.scene.items()[name].$node);
      return [name, style.marginTop, style.paddingLeft, style.fontWeight, style.listStyleType, style.borderTopWidth];
    }),
  );
  for (const [name, margin, padding, weight, bullets, border] of looks) {
    expect(margin, `${name}'s margin`).toBe("0px");
    expect(padding, `${name}'s padding`).toBe("0px");
    expect(weight, `${name}'s weight`).toBe("400");
    expect(bullets, `${name}'s bullets`).toBe("none");
    expect(border, `${name}'s border`).toBe("0px");
  }
});

test("a button sends no form, and a press on it is the program's", async ({ page }) => {
  await open(page, "semantic");
  await expect(page.locator("button.qq")).toHaveCount(6);
  for (const type of await page.locator("button.qq").evaluateAll((buttons) => buttons.map((button) => button.getAttribute("type"))))
    expect(type).toBe("button");
  await page.getByRole("button", { name: "Act" }).click();
  await page.getByRole("button", { name: "Control" }).click();
  await expect.poll(() => page.evaluate(() => window.scene.pressed)).toBe(2);
});

test("a press on a label puts the reader in the field it labels", async ({ page }) => {
  await open(page, "semantic");
  await page.getByText("Your name", { exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Your name" })).toBeFocused();
});

test("a press on a button that answers nothing itself is what holds it's", async ({ page }) => {
  await open(page, "semantic");
  await expect(page.locator("button.qq[aria-label='Held']")).toHaveCount(1);
  await page.getByRole("button", { name: "Held" }).click();
  await expect.poll(() => page.evaluate(() => window.scene.held)).toBe(1);
});

test("a heading that draws is drawn on the element of its new level", async ({ page }) => {
  await open(page, "semantic");
  await expect(page.locator("h2.qq[aria-label='Band']")).toHaveCount(1);
  await page.evaluate(() => window.scene.reband());
  const band = page.locator("h3.qq[aria-label='Band']");
  await expect(band).toHaveCount(1);
  await expect(band).toHaveCSS("background-color", "rgb(0, 0, 255)");
  await expect(band).toHaveCSS("border-top-left-radius", "4px");
});

test("a field in a heading keeps the reader's focus and selection as the heading's level changes", async ({ page }) => {
  await open(page, "semantic");
  const field = page.locator("h2.qq input.qq-edit");
  await field.focus();
  await field.evaluate((input) => input.setSelectionRange(2, 5));
  await page.evaluate(() => window.scene.relevel());
  const moved = page.locator("h3.qq input.qq-edit");
  await expect(moved).toBeFocused();
  expect(await moved.evaluate((input) => [input.selectionStart, input.selectionEnd])).toEqual([2, 5]);
});

// What HTML's parser does not let stand is judged where the item is,
// however it got there: by a `parent` given as it is made, or by one
// given later, to it or to what it is in.
const tags = (page, names) => page.evaluate((names) => Object.fromEntries(names.map((name) => [name, window.scene.placed()[name].$node.localName])), names);
const nestedSo = (page) =>
  page.evaluate(() => document.querySelectorAll(":is(h1, h2, h3, h4, h5, h6) :is(h1, h2, h3, h4, h5, h6), :is(a, button) :is(a, button), form form").length);

test("a heading given a heading as its parent as it is made is a div with its role", async ({ page }) => {
  await open(page, "semantic");
  expect(await tags(page, ["adopted"])).toEqual({ adopted: "div" });
  expect(await page.evaluate(() => window.scene.placed().adopted.$node.parentNode === window.scene.placed().deep.$node)).toBe(true);
  await expect(page.getByRole("heading", { level: 2, name: "Adopted", exact: true })).toHaveCount(1);
  expect(await nestedSo(page), "elements HTML's parser would close or move").toBe(0);
});

test("a heading or a button moved into another is a div with its role from then on", async ({ page }) => {
  await open(page, "semantic");
  expect(await tags(page, ["moved", "carried", "loose"])).toEqual({ moved: "h5", carried: "h2", loose: "button" });
  await page.evaluate(() => window.scene.move());
  await expect.poll(() => tags(page, ["moved", "carried", "loose"])).toEqual({ moved: "div", carried: "div", loose: "div" });
  expect(await nestedSo(page), "elements HTML's parser would close or move").toBe(0);
  await expect(page.getByRole("heading", { level: 5, name: "Moved", exact: true })).toHaveText("Moved");
  await expect(page.getByRole("heading", { level: 2, name: "Carried", exact: true })).toHaveText("Carried");
  await expect(page.getByRole("button", { name: "Loose", exact: true })).toHaveCount(1);
  // A `div` sends no form and goes nowhere: what only a button or a link reads is not on it.
  expect(await page.evaluate(() => window.scene.placed().loose.$node.hasAttribute("type"))).toBe(false);
  // Its level is ARIA's to say from then on: it is no heading's element again.
  await page.evaluate(() => window.scene.relevelMoved());
  await expect(page.getByRole("heading", { level: 6, name: "Moved", exact: true })).toHaveCount(1);
  expect(await tags(page, ["moved"])).toEqual({ moved: "div" });
  expect(await nestedSo(page), "elements HTML's parser would close or move").toBe(0);
});

test("a press beside a heading field's text puts the reader in it, after its level changes too", async ({ page }) => {
  await open(page, "semantic");
  // Below the field's line and inside the item: on the item's own element.
  const beside = async () => {
    const node = await page.evaluateHandle(() => window.scene.placed().headedField.$node);
    const { width, height } = await node.evaluate((element) => element.getBoundingClientRect());
    await node.click({ position: { x: width - 10, y: height - 4 } });
  };
  const focused = () => page.evaluate(() => document.activeElement === window.scene.placed().headedField.$input);
  await beside();
  await expect.poll(focused).toBe(true);
  await page.evaluate(() => document.activeElement.blur());
  await page.evaluate(() => window.scene.relevelField());
  await expect.poll(() => tags(page, ["headedField"])).toEqual({ headedField: "h6" });
  await beside();
  await expect.poll(focused).toBe(true);
});

test("an id a label is given names nothing else in the page", async ({ page }) => {
  await open(page, "semantic");
  // Ids the page already holds that this page's count did not give, as a
  // prerendered page holds its own: the next ones the count would give.
  await page.evaluate(() => {
    const given = [...document.querySelectorAll("[id^='qq-accessible-']")].map((node) => Number(node.id.slice("qq-accessible-".length)));
    const from = Math.max(0, ...given);
    for (let at = from + 1; at <= from + 50; at++) {
      const taken = document.createElement("div");
      taken.id = `qq-accessible-${at}`;
      taken.className = "taken";
      document.body.append(taken);
    }
  });
  await page.evaluate(() => window.scene.relabel());
  const said = await page.evaluate(() => {
    const { lateLabel, lateField } = window.scene.placed();
    const label = lateLabel.$node;
    const input = lateField.$node.querySelector("input.qq-edit");
    return {
      label: label.localName,
      forIsTheField: document.getElementById(label.getAttribute("for")) === input,
      labelledByIsTheLabel: document.getElementById(lateField.$node.getAttribute("aria-labelledby")) === label,
      shared: [...document.querySelectorAll("[id]")].map((node) => node.id).filter((id, index, ids) => ids.indexOf(id) !== index),
    };
  });
  expect(said).toEqual({ label: "label", forIsTheField: true, labelledByIsTheLabel: true, shared: [] });
  // A press on the label is a press on its own field, not on what else bears its id.
  await page.getByText("Later", { exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.activeElement === window.scene.placed().lateField.$input)).toBe(true);
});
