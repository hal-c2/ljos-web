// The code editor over a QML item (`codeblock/attach`), as a page that
// draws its own code blocks has it: it takes the look of the Text it
// stands in for, and keeps taking it while it is there.
import { expect, open, test } from "./open.js";

// `codeblock/attach`, from where the page has its runtime.
async function attachIn(page) {
  return page.evaluateHandle(async () => {
    const object = performance.getEntriesByType("resource").find(({ name }) => /\/object\.ts(\?|$)/.test(name)).name;
    return await import(new URL("codeblocks/attach.js", object.replace(/[?#].*$/, "")).href);
  });
}

// With no `--ljos-code-fg` of a page's, the editor's words are the
// Text's colour: a scheme picked once the editor is in (a page's dark
// theme) is the new colour there too, and the new size.
test("the code editor follows the look of the Text it took the place of", async ({ page }) => {
  await open(page, "editorink");
  const attach = await attachIn(page);
  await page.evaluate((attach) => {
    window.editor = attach.attachCodeEditor(window.scene.fieldItem(), { like: window.scene.shownText() });
  }, attach);
  const editor = page.locator(".cm-editor");
  await expect(editor).toBeVisible();
  const look = () => editor.evaluate((element) => ({ color: getComputedStyle(element).color, size: getComputedStyle(element).fontSize }));
  expect(await look()).toEqual({ color: "rgb(27, 31, 42)", size: "14px" });
  await page.evaluate(() => (window.scene.dark = true));
  await expect.poll(look, { message: "the editor's words are the Text's new colour and size" }).toEqual({ color: "rgb(238, 240, 247)", size: "15px" });
  // Gone, it watches nothing: a change after that reaches no editor.
  await page.evaluate(() => (window.host = document.querySelector(".ljos-codeblock__editor--item")));
  await page.evaluate(() => window.editor.destroy());
  await expect(editor).toHaveCount(0);
  await page.evaluate(() => (window.scene.dark = false));
  // The Text took the light scheme (its own style changed, which is what
  // the editor watched), and the editor's old host kept the dark ink.
  const textInk = () => page.evaluate(() => {
    const node = window.scene.shownText().$node;
    return getComputedStyle(node.querySelector(".qq-markup, .qq-text") ?? node).color;
  });
  await expect.poll(textInk).toBe("rgb(27, 31, 42)");
  expect(await page.evaluate(() => window.host.style.color)).toBe("rgb(238, 240, 247)");
});

// Reset writes the editor's text again from its top (`setText`), and
// shows that top in the editor's own frame: a pane that scrolls nothing
// but the editor (a demo's code) is brought back to it, and a page that
// holds more than the editor (a component's card among others) stays
// where the reader put it, even with the editor's top out of sight.
// The start can lie below a pane's bottom edge too: a pane shorter than
// what stands above its editor and a line. A reset scrolls the pane down
// to the editor's first line, no further, and nothing around it.
test("a reset editor brings its start up from below its pane's bottom edge", async ({ page }) => {
  await open(page, "editorframe");
  const attach = await attachIn(page);
  await page.evaluate((attach) => {
    const fields = window.scene.fields();
    window.inSlot = attach.attachCodeEditor(fields.slot, { like: fields.slotText, label: "In a slot" });
  }, attach);
  await expect(page.locator(".cm-editor")).toHaveCount(1);
  const read = () =>
    page.evaluate(() => {
      const scrolls = (el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY);
      const own = window.scene.views().slot.$node;
      const slot = scrolls(own) ? own : [...own.querySelectorAll("*")].find(scrolls);
      const editor = window.inSlot.view;
      const top = slot.getBoundingClientRect().top + slot.clientTop;
      const start = editor.dom.getBoundingClientRect().top;
      return {
        scrollTop: slot.scrollTop,
        firstLineShown: start >= top - 0.5 && start + editor.defaultLineHeight <= top + slot.clientHeight + 0.5,
        startAtTop: Math.abs(start - top) < 0.5,
        window: document.scrollingElement.scrollTop,
      };
    });
  const before = await read();
  expect(before.scrollTop).toBe(0);
  expect(before.firstLineShown, "the slot shows its strip, the first line below it").toBe(false);
  await page.evaluate(() => window.inSlot.setText(Array.from({ length: 30 }, (_, i) => `// again ${i + 1}`).join("\n")));
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 100)))));
  const after = await read();
  expect(after.firstLineShown, "the slot shows the editor's first line").toBe(true);
  expect(after.startAtTop, "brought in to the slot's top edge, no further").toBe(true);
  expect(after.window, "nothing around the slot moved").toBe(before.window);
});

test("a reset editor shows its start in its own pane and never scrolls the page around it", async ({ page }) => {
  await open(page, "editorframe");
  const attach = await attachIn(page);
  await page.evaluate((attach) => {
    const fields = window.scene.fields();
    window.onPage = attach.attachCodeEditor(fields.page, { like: fields.pageText, label: "On the page" });
    window.inPane = attach.attachCodeEditor(fields.pane, { like: fields.paneText, label: "In its pane" });
  }, attach);
  await expect(page.locator(".cm-editor")).toHaveCount(2);
  // Each Flickable's scroll container: its node, or the first under it
  // that scrolls.
  const where = await page.evaluate(() => {
    const scrolls = (el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY);
    window.scrollerOf = (name) => {
      const own = window.scene.views()[name].$node;
      return scrolls(own) ? own : [...own.querySelectorAll("*")].find(scrolls) ?? null;
    };
    return { page: window.scrollerOf("page") !== null, pane: window.scrollerOf("pane") !== null };
  });
  expect(where, "each Flickable scrolls in the page").toEqual({ page: true, pane: true });
  // The page scrolled so the editor's first lines are above it, its last
  // ones shown; the pane scrolled to the editor's middle.
  await page.evaluate(() => {
    const page = window.scrollerOf("page");
    const editor = window.onPage.view.dom;
    page.scrollTop += editor.getBoundingClientRect().top - page.getBoundingClientRect().top + 100;
    window.scrollerOf("pane").scrollTop = 150;
  });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const before = await page.evaluate(() => ({ page: window.scrollerOf("page").scrollTop, pane: window.scrollerOf("pane").scrollTop }));
  expect(before.page, "the page is scrolled past the editor's top").toBeGreaterThan(400);
  expect(before.pane).toBeGreaterThan(0);
  await page.evaluate(() => {
    const text = Array.from({ length: 30 }, (_, i) => `// again ${i + 1}`).join("\n");
    window.onPage.setText(text);
    window.inPane.setText(text);
  });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 100)))));
  const after = await page.evaluate(() => {
    const pane = window.scrollerOf("pane");
    return {
      page: window.scrollerOf("page").scrollTop,
      paneShowsStart: window.inPane.view.dom.getBoundingClientRect().top >= pane.getBoundingClientRect().top - 0.5,
    };
  });
  expect(after.page, "the page stays where the reader put it").toBe(before.page);
  expect(after.paneShowsStart, "the pane shows the editor's first line").toBe(true);
});
