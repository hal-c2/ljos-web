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

test("a font assigned itself, or the same font again, is that font", async ({ page }) => {
  await open(page, "wholefont");
  expect(await page.evaluate(() => window.scene.reassigned())).toEqual([24, 16, false]);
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

// What a theme puts over a member stays over it while a whole font is
// written under it; taken off, the member is what that font says.
test("a font written whole under a member's layer is what the member is when the layer is taken off", async ({ page }) => {
  await open(page, "wholefontlayered");
  expect(
    await page.evaluate(() => {
      const item = window.scene.layered();
      item.font.pixelSize = 24;
      const over = window.override(item, "font$pixelSize", { value: 30 });
      item.font = window.scene.sized(12);
      const said = [item.font.pixelSize];
      over.remove();
      said.push(item.font.pixelSize);
      return said;
    }),
  ).toEqual([30, 12]);
});

// A font bound whole through an alias (`property alias face: label.font`)
// replaces the members the label declares of its own: `qml6` says
// "40 true false false", then "12 false true false".
test("a font bound whole through an alias replaces the members its target declares", async ({ page }) => {
  await open(page, "wholefontalias");
  expect(await page.evaluate(() => window.scene.followed())).toEqual([
    "40 true false false",
    "12 false true false",
    "40 true false false",
  ]);
});

// Through an alias of an alias the font is assigned as the binding
// changes, and follows a member of the bound font written later: `qml6`
// says "40 true false false", "12 false true false", "50 false true false".
test("a font bound whole through an alias of an alias follows the font it is bound to", async ({ page }) => {
  await open(page, "wholefontalias");
  expect(await page.evaluate(() => window.scene.relayed())).toEqual([
    "40 true false false",
    "12 false true false",
    "50 false true false",
  ]);
});

// Ljós's own, as above: a member given beside the whole font through the
// alias stands on each font it is given, and follows its own binding.
test("a member given beside a font bound whole through an alias wins over it", async ({ page }) => {
  await open(page, "wholefontaliasmember");
  expect(await page.evaluate(() => window.scene.both())).toEqual([
    "40 true false false",
    "12 true true false",
    "12 false true false",
  ]);
});

// The same member the label declares of its own, given beside the whole
// font, is given again and wins over the font, which has none.
test("a member given beside a whole font as its target declares it wins over the font", async ({ page }) => {
  await open(page, "wholefontaliasmember");
  expect(await page.evaluate(() => window.scene.again())).toBe("16 false false true");
});

// An object property given by the instance is no group: what the type's
// file says of the object it holds (`target.height: 7`,
// `target.onWidthChanged`) is still said. `qml6` says it of the object the
// file's own default held when the file's bindings were made; Ljós says
// it of the object the property holds once the instance is complete.
test("an object property given by the instance keeps what the type says of what it holds", async ({ page }) => {
  await open(page, "wholefontobject");
  expect(await page.evaluate(() => window.scene.kept())).toEqual([true, 7, 0, 1]);
});
