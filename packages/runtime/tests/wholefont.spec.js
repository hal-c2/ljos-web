// A font given whole replaces every member: what the property held before,
// the members its type binds too, is gone. A member written on its own
// beside the whole font still wins, also after that font changes.
import { expect, open, test } from "./open.js";

// What `qml6` (Qt 6.12, offscreen) says of `scenes/wholefont.qml`.

test("a font assigned whole replaces a member set before it", async ({ page }) => {
  await open(page, "wholefont");
  expect(await page.evaluate(() => window.scene.assigned())).toBe(30);
});

test("a font assigned from another is a copy of it", async ({ page }) => {
  await open(page, "wholefont");
  expect(await page.evaluate(() => window.scene.copied())).toBe(18);
});

// Size, bold, italic and underline of a Text and of a caption whose type
// binds members of its font, bound whole to a font that changes and back.
test("a font bound whole follows every member of what it is bound to", async ({ page }) => {
  await open(page, "wholefont");
  const big = "40 true false false";
  const italic = "12 false true false";
  expect(await page.evaluate(() => window.scene.followed())).toEqual([big, big, italic, italic, big, big]);
});

// A Text's font written whole: over members written before it, over those
// it was declared with, from another Text's font, and with a member
// written after it, which wins.
test("an item's font written whole replaces the members it had of its own", async ({ page }) => {
  await open(page, "wholefont");
  expect(await page.evaluate(() => window.scene.replaced())).toEqual([
    "12 false true 400 false",
    "30 true false 700 false",
    "12 false true 400 true",
    "12 false true 400 false",
  ]);
});

// `qml6` refuses a file that gives one object's font both whole and a
// member, so this is Ljós's own: the member stands on the font it is given,
// written as a value or as a binding.
test("a member written beside a whole font wins over each font it is given", async ({ page }) => {
  await open(page, "wholefontmember");
  expect(await page.evaluate(() => window.scene.both())).toEqual([
    "40 true false true",
    "40 true false true",
    "12 false true true",
    "12 false true true",
    "40 true false true",
    "40 true false true",
  ]);
});
