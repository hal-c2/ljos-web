import { expect, open, test } from "./open.js";

const attributes = (page) =>
  page.evaluate(() => {
    const said = (item) =>
      Object.fromEntries([...item.$node.attributes].filter(({ name }) => name === "role" || name.startsWith("aria-")).map(({ name, value }) => [name, value]));
    const [button, box, caption] = window.scene.items();
    return { button: said(button), box: said(box), caption: said(caption), id: caption.$node.id };
  });

test("what an item is to a reader is said in ARIA on its element", async ({ page }) => {
  await open(page, "accessible");
  expect(await page.evaluate(() => window.scene.read())).toEqual([true, "backspace", false, 43, 41]);
  let said = await attributes(page);
  expect(said.button).toEqual({ role: "button", "aria-label": "backspace" });
  expect(said.box).toEqual({ role: "checkbox", "aria-checked": "false", "aria-labelledby": said.id });
  expect(said.caption).toEqual({});
  await expect(page.getByRole("button", { name: "backspace" })).toHaveCount(1);

  await page.evaluate(() => window.scene.step());
  said = await attributes(page);
  expect(said.button).toEqual({ role: "button", "aria-label": "backspace", "aria-description": "takes one away" });
  expect(said.box["aria-checked"]).toBe("true");
  expect(said.caption).toEqual({ "aria-hidden": "true" });
});

const controls = (page) =>
  page.evaluate(() =>
    Object.fromEntries(
      Object.entries(window.scene.items()).map(([name, item]) => [
        name,
        Object.fromEntries([...item.$node.attributes].filter(({ name }) => name === "role" || name.startsWith("aria-")).map(({ name, value }) => [name, value])),
      ]),
    ),
  );

// The element each heading is, which says its level.
const headings = (page) =>
  page.evaluate(() => {
    const { title, subtitle } = window.scene.items();
    return { title: title.$node.localName, subtitle: subtitle.$node.localName };
  });

test("a control says what it is and what it is called when its author says nothing", async ({ page }) => {
  await open(page, "accessiblecontrols");
  expect(await page.evaluate(() => window.scene.read())).toEqual([true, "Go", true, true, "Options", "Remove the row", true]);
  let said = await controls(page);
  expect(said.go).toEqual({ role: "button", "aria-label": "Go" });
  expect(said.check).toEqual({ role: "checkbox", "aria-label": "Check", "aria-checked": "false" });
  expect(said.toggle).toEqual({ role: "switch", "aria-label": "Lights", "aria-checked": "false" });
  expect(said.slider).toEqual({ role: "slider", "aria-valuenow": "0", "aria-valuemin": "0", "aria-valuemax": "1" });
  expect(said.group).toEqual({ role: "group", "aria-label": "Options" });
  // Static text has no role of its own in ARIA: it is read as it is.
  expect(said.label).toEqual({});
  expect(said.tabs).toEqual({ role: "tablist" });
  expect(said.tab).toEqual({ role: "tab", "aria-label": "First", "aria-selected": "true" });
  expect(said.second).toEqual({ role: "tab", "aria-label": "Second", "aria-selected": "false" });
  expect(said.mine).toEqual({ role: "button", "aria-label": "Remove the row" });
  expect(said.told).toEqual({ role: "checkbox", "aria-label": "Told", "aria-checked": "true" });
  expect(said.other).toEqual({ role: "link", "aria-label": "Odd" });
  // A text box's saying is on its field, not the box around it:
  // the field is what a reader edits, and it is called by its
  // placeholder until it is given a name.
  expect(said.field).toEqual({});
  expect(said.named).toEqual({});
  await expect(page.getByRole("textbox", { name: "Search" })).toHaveCount(1);
  await expect(page.getByRole("textbox", { name: "Your name" })).toHaveCount(1);
  // So is one whose author says it is a combo box or a spin box, which
  // ARIA lets a text field be: the box around it says nothing, or the
  // field a reader is on would have no name.
  const framework = page.getByRole("combobox", { name: "Framework" });
  const amount = page.getByRole("spinbutton", { name: "Amount" });
  expect(said.chosen).toEqual({});
  expect(said.amount).toEqual({});
  await expect(framework).toHaveJSProperty("localName", "input");
  await expect(framework).toHaveAttribute("aria-expanded", "false");
  await expect(amount).toHaveJSProperty("localName", "input");
  await expect(page.getByRole("button", { name: "Go" })).toHaveCount(1);
  await expect(page.getByRole("checkbox", { name: "Check" })).toHaveCount(1);

  await page.evaluate(() => window.scene.step());
  said = await controls(page);
  expect(said.go["aria-label"]).toBe("Stop");
  expect(said.check["aria-checked"]).toBe("true");
  await expect(framework).toHaveAttribute("aria-expanded", "true");
});

// A control that takes no input says so, as native Ljós does, and so does
// one inside what takes none: a reader then knows its words are not
// asked of it, and a contrast check passes over them as WCAG does.
test("a control that takes no input says it is disabled, and one in something disabled is too", async ({ page }) => {
  await open(page, "accessiblecontrols");
  let said = await controls(page);
  expect(said.publish).toEqual({ role: "button", "aria-label": "Publish", "aria-disabled": "true" });
  expect(said.inner).toEqual({ role: "button", "aria-label": "Inner", "aria-disabled": "true" });
  await expect(page.getByRole("button", { name: "Publish" })).toBeDisabled();

  await page.evaluate(() => window.scene.step());
  said = await controls(page);
  expect(said.publish).toEqual({ role: "button", "aria-label": "Publish" });
  expect(said.inner["aria-disabled"]).toBe("true");
});

test("what is said is what ARIA allows on the role it is said with", async ({ page }) => {
  await open(page, "accessiblearia");
  let said = await controls(page);
  // A button that checks is a toggle button: ARIA says that with
  // `aria-pressed`, and has no `aria-checked` on a button.
  expect(said.menu).toEqual({ role: "button", "aria-label": "Menu", "aria-pressed": "false" });
  expect(said.bold).toEqual({ role: "button", "aria-label": "Bold", "aria-pressed": "false" });
  expect(said.plain).toEqual({ role: "button", "aria-label": "Plain" });
  // A menu item that checks is ARIA's menu item that checks.
  expect(said.entry).toEqual({ role: "menuitemcheckbox", "aria-label": "Wrap", "aria-checked": "false" });
  // ARIA's heading has a level; one no author gives is its own default.
  // The element is of that level, and says it: no `aria-level` says it
  // again (semantic.spec.js has one past the sixth).
  expect(said.title).toEqual({ role: "heading" });
  // One whose author gives a level is the element of it, and follows it.
  expect(said.subtitle).toEqual({ role: "heading" });
  expect(await headings(page)).toEqual({ title: "h2", subtitle: "h3" });
  await expect(page.getByRole("heading", { name: "Subtitle", level: 3 })).toHaveCount(1);
  // A name on an element with no role is no name at all to ARIA:
  // the item is a named group, as native Ljós tells it.
  expect(said.named).toEqual({ role: "group", "aria-label": "A lit scene" });
  expect(said.picture).toEqual({ role: "img", "aria-label": "A lit scene" });
  expect(said.blank).toEqual({});
  expect(said.caret).toEqual({ role: "group", "aria-label": "Here" });
  // A section is ARIA's region, which a name makes a landmark; the
  // others are landmarks of their own.
  expect(said.section).toEqual({ role: "region", "aria-label": "The page" });
  expect(said.aside).toEqual({ role: "complementary", "aria-label": "On this page" });
  expect(said.footer).toEqual({ role: "contentinfo" });
  await expect(page.getByRole("region", { name: "The page" })).toHaveCount(1);
  // The client area of a window, between its header and its footer,
  // is what the window is for: ARIA's main, which needs no name.
  expect(said.client).toEqual({ role: "main" });
  await expect(page.getByRole("main")).toHaveCount(1);
  // A control of a value says it, and where it lies; a slider with no
  // value to say is none to ARIA, which asks one of it.
  expect(said.progress).toEqual({ role: "progressbar", "aria-valuenow": "0.25", "aria-valuemin": "0", "aria-valuemax": "1" });
  // A progress bar under way at a pace it cannot tell says no value.
  expect(said.busy).toEqual({ role: "progressbar" });
  expect(said.spin).toEqual({ role: "spinbutton", "aria-valuenow": "3", "aria-valuemin": "1", "aria-valuemax": "9" });
  expect(said.puck).toEqual({ role: "group", "aria-label": "Lead the puck" });
  // ARIA has no selected list item: the one chosen is the list's current.
  expect(said.result).toEqual({ role: "listitem", "aria-label": "Result" });
  // A link to the page the reader is on is that page, which ARIA says
  // with `aria-current` (it has no selected link).
  expect(said.here).toEqual({ role: "link", "aria-label": "Docs" });
  // ARIA asks every combo box whether it is open: one whose author does
  // not say is open while its popup shows, and one with no popup is shut.
  expect(said.size).toEqual({ role: "combobox", "aria-label": "Size", "aria-expanded": "false" });
  expect(said.picker).toMatchObject({ role: "combobox", "aria-label": "Shape", "aria-expanded": "false" });
  expect(said.typeface).toEqual({ role: "combobox", "aria-label": "Font", "aria-expanded": "false" });
  // A swipe view's pages are no tabs, which ARIA asks of a tab list: it
  // is a group of them, and its role still reads as Qt's. One whose
  // author says it is a tab list is one.
  expect(said.swipe).toEqual({ role: "group" });
  expect(await page.evaluate(() => window.scene.swipeRole())).toBe(60);
  expect(said.swipe).toEqual({ role: "group" });
  expect(said.tabbed).toEqual({ role: "tablist" });
  await expect(page.getByRole("heading", { name: "Title", level: 2 })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Menu", pressed: false })).toHaveCount(1);

  await page.evaluate(() => window.scene.step());
  said = await controls(page);
  expect(said.menu["aria-pressed"]).toBe("true");
  expect(said.bold["aria-pressed"]).toBe("true");
  expect(said.entry["aria-checked"]).toBe("true");
  expect(said.progress["aria-valuenow"]).toBe("0.75");
  expect(said.subtitle).toEqual({ role: "heading" });
  expect(await headings(page)).toEqual({ title: "h2", subtitle: "h4" });
  await expect(page.getByRole("heading", { name: "Subtitle", level: 4 })).toHaveCount(1);
  expect(said.busy).toEqual({ role: "progressbar", "aria-valuenow": "0.5", "aria-valuemin": "0", "aria-valuemax": "1" });
  expect(said.result).toEqual({ role: "listitem", "aria-label": "Result", "aria-current": "true" });
  expect(said.here).toEqual({ role: "link", "aria-label": "Docs", "aria-current": "page" });
  expect(said.typeface["aria-expanded"]).toBe("true");
  expect(said.picker["aria-expanded"]).toBe("true");
});

// Qt's tools find an object by its objectName; a page's tests find the
// item's element by it, without reading words a translation changes.
test("an item's objectName is on its element, and only where it has one", async ({ page }) => {
  await open(page, "objectname");
  const named = () => page.evaluate(() => [...document.querySelectorAll("[data-object-name]")].map((node) => node.dataset.objectName));
  expect(await named()).toEqual(["card"]);
  await page.evaluate(() => (window.objects.named.objectName = "picked"));
  expect(await named()).toEqual(["picked"]);
  await page.evaluate(() => (window.objects.named.objectName = ""));
  expect(await named()).toEqual([]);
});

// Native Ljós names a popup's page by its popup's title, a menu's as a
// dialog's (ljos_controls: the menu's title follows into its item).
test("a menu and a dialog are named by their titles", async ({ page }) => {
  await open(page, "accessiblepopups");
  await page.evaluate(() => window.scene.step());
  await expect(page.getByRole("menu", { name: "Options", exact: true })).toHaveCount(1);
  await expect(page.getByRole("dialog", { name: "Settings", exact: true })).toHaveCount(1);
  await page.evaluate(() => window.scene.retitle());
  await expect(page.getByRole("menu", { name: "More", exact: true })).toHaveCount(1);
});

// What a reader is told of the page, a line for each: what has a role and
// what it is called, and the words that are read as they are.
const told = async (page) =>
  (await page.locator("body").ariaSnapshot())
    .split("\n")
    .map((line) => line.replace(/^\s*- /, "").replace(/ \[.*\]/, ""))
    .filter(Boolean);

// A script may be the first to say what an item is. What is around it and
// left out hid all it held, as nothing in it was told, and holds something
// told from then on.
test("what a script makes something of is told, in an item that is left out", async ({ page }) => {
  await open(page, "accessiblelate");
  const buttons = async () => (await told(page)).filter((line) => line.startsWith("button"));
  expect(await buttons()).toEqual([]);
  await page.evaluate(() => window.scene.tell());
  expect(await buttons()).toEqual(['button "Plain"', 'button "Deep"']);
});

// The element of a heading or a landmark says what it is by itself. When
// the item is that no more, the element says nothing.
test("an item that was a heading is not one when its role is another", async ({ page }) => {
  await open(page, "accessiblelate");
  const headed = ['heading "Framework"', 'heading "Amount"', 'heading "Words"', 'heading "Title"', 'navigation "Part"'];
  const shown = async () => (await told(page)).map((line) => line.replace(/:$/, "")).filter((line) => !line.startsWith("textbox:"));
  const parts = async () => (await shown()).filter((line) => /^(heading|navigation|combobox|spinbutton|textbox)/.test(line));
  expect(await parts()).toEqual(headed.flatMap((line) => (/Framework|Amount|Words/.test(line) ? [line, "textbox"] : [line])));
  await page.evaluate(() => window.scene.change());
  expect(await parts()).toEqual(['combobox "Framework"', 'spinbutton "Amount"', 'textbox "Words"']);
  await page.evaluate(() => window.scene.changeBack());
  expect(await parts()).toEqual(['heading "Framework"', "textbox", 'spinbutton "Amount"', 'textbox "Words"', 'heading "Title"', 'navigation "Part"']);
});

// A button and a link stay what they are to a browser that can focus them:
// one that is `role="none"` is an error, and is read as itself anyway.
test("a button or a link whose role is taken away is still one on its element", async ({ page }) => {
  await open(page, "accessiblenative");
  const read = () =>
    page.evaluate(() =>
      ["press", "link"].map((name) => {
        const node = document.querySelector(`[data-object-name="${name}"]`);
        return [node.localName, node.getAttribute("role")];
      }),
    );
  expect(await read()).toEqual([
    ["button", "button"],
    ["a", "link"],
  ]);
  await page.evaluate(() => window.scene.clear());
  expect(await read()).toEqual([
    ["button", null],
    ["a", null],
  ]);
  expect(await told(page)).toEqual(['button "Press"', 'link "Link":', '/url: "#there"']);
});

// `Accessible.ignored` takes the item out, and what is inside it stays:
// features/a11y/left-out.feature has it of native Ljós, whose tree of this
// scene these are. A word a page draws is read where native tells none, so
// "beside" is read, and one in an item that holds nothing to tell is not.
test("an ignored item is left out, and what is inside it is not", async ({ page }) => {
  await open(page, "accessibleignored");
  const still = ["text: beside", 'button "Save"', 'button "Deep"', 'textbox "Email"'];
  const rest = [...still, 'button "Quiet"', "text: Ready", 'button "Open"', 'button "Moved"'];
  expect((await told(page)).sort()).toEqual([...rest].sort());
  // The item itself says nothing, whatever it was given to say.
  const left = () =>
    page.evaluate(() =>
      Object.entries(window.scene.items())
        .filter(([, { $node }]) => !$node.ariaHidden && (($node.role ?? "none") !== "none" || $node.ariaLabel))
        .map(([name]) => name),
    );
  expect(await left()).toEqual([]);

  await page.evaluate(() => window.scene.step());
  const later = ['button "Late"', 'button "Row 0"', 'button "Row 1"', 'button "Moved"', 'toolbar "Tools":', 'button "Open"'];
  expect((await told(page)).sort()).toEqual([...still, ...later, "text: Ready"].sort());
  expect(await left()).toEqual(["tools"]);

  await page.evaluate(() => window.scene.step());
  expect((await told(page)).sort()).toEqual([...rest].sort());
  expect(await left()).toEqual([]);
});

test("a scroll bar says how far along it is, and a range that runs down its least first", async ({ page }) => {
  await open(page, "accessiblevalues");
  const values = () =>
    page.evaluate(() =>
      Object.fromEntries(
        ["part", "whole", "down"].map((name) => {
          const node = window.objects[name].$node;
          return [name, ["role", "aria-valuenow", "aria-valuemin", "aria-valuemax"].map((attribute) => node.getAttribute(attribute)).join(" ")];
        }),
      ),
    );
  expect(await values()).toEqual({ part: "scrollbar 50 0 100", whole: "scrollbar 0 0 100", down: "slider 3 1 9" });
  await page.evaluate(() => (window.objects.part.position = 0.5));
  expect((await values()).part, "at its end").toBe("scrollbar 100 0 100");
});
