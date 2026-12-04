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
  await expect(page.getByRole("listitem")).toHaveCount(3);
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
    ["title", "list", "action", "footer"].map((name) => {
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
  await expect(page.locator("button.qq")).toHaveCount(2);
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
