// A list's keys moving its selection, typed on the browser's own keyboard as
// a headless drive types them (ljos-web#319): after a click on a row, Down
// and Page Down move the selection, as they do in Qt 6.11 and in Ljós's
// native shell.
import { expect, open, test } from "./open.js";

const read = (page, expr) => page.evaluate((expr) => new Function("o", `return ${expr}`)(window.objects), expr);

async function clickRow(page, index) {
  const { x, y, width } = await page.evaluate(
    () => window.objects.view.$node.getBoundingClientRect().toJSON(),
  );
  await page.mouse.click(x + width / 3, y + 26 * index + 13);
}

test("after a click on a row, the list's keys move its selection", async ({ page }) => {
  await open(page, "listviewkeys");
  await clickRow(page, 0);
  expect(await read(page, "[o.selected, o.view.currentIndex, o.view.activeFocus]"), "the click").toEqual([0, 0, true]);
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
  expect(await read(page, "[o.selected, o.view.currentIndex]"), "three Downs").toEqual([3, 3]);
  await page.keyboard.press("PageDown");
  expect(await read(page, "[o.selected, o.view.currentIndex]"), "Page Down").toEqual([13, 13]);
  await page.keyboard.press("ArrowUp");
  expect(await read(page, "o.selected"), "Up").toBe(12);
});

test("a key the field above hands on gives the list its keys", async ({ page }) => {
  await open(page, "listviewkeys");
  await page.evaluate(() => window.objects.field.forceActiveFocus());
  await page.keyboard.press("ArrowDown");
  expect(await read(page, "[o.selected, o.view.activeFocus, o.field.activeFocus]"), "Down in the field").toEqual([0, true, false]);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  expect(await read(page, "o.selected"), "two Downs in the list").toBe(2);
});

test("what the view does to its current row itself leaves the QML's binding on it", async ({ page }) => {
  await open(page, "listviewkeys");
  await page.evaluate(() => (window.objects.picked = 5));
  expect(await read(page, "o.listed.currentIndex"), "bound").toBe(5);
  // A row above the current one goes: the current row is the same one,
  // one up.
  await page.evaluate(() => window.objects.names.remove(0));
  expect(await read(page, "o.listed.currentIndex"), "a row above it removed").toBe(4);
  await page.evaluate(() => window.objects.names.insert(0, { name: "again" }));
  expect(await read(page, "o.listed.currentIndex"), "a row above it inserted").toBe(5);
  await page.evaluate(() => window.objects.names.move(0, 10, 1));
  expect(await read(page, "o.listed.currentIndex"), "a row above it moved below").toBe(4);
  // The binding is still there: what it reads moves the view.
  await page.evaluate(() => (window.objects.picked = 10));
  expect(await read(page, "o.listed.currentIndex"), "the binding after").toBe(10);
  // Key navigation is the view's own change too.
  await page.evaluate(() => window.objects.listed.incrementCurrentIndex());
  expect(await read(page, "o.listed.currentIndex"), "incrementCurrentIndex").toBe(11);
  await page.evaluate(() => (window.objects.picked = 2));
  expect(await read(page, "o.listed.currentIndex"), "the binding after a step").toBe(2);
  // An assignment ends it, as any does.
  await page.evaluate(() => (window.objects.listed.currentIndex = 7));
  await page.evaluate(() => (window.objects.picked = 3));
  expect(await read(page, "o.listed.currentIndex"), "assigned, then the binding's input").toBe(7);
});
