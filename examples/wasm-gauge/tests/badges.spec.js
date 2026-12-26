// What a native type does outside its hooks, and what it says of itself.
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  page.problems = [];
  page.on("pageerror", (error) => page.problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") page.problems.push(message.text());
  });
  await page.goto("/?scene=Badges");
  await page.waitForFunction(() => window.ready);
});

test.afterEach(async ({ page }) => {
  expect(page.problems).toEqual([]);
});

const settled = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
const state = (page) => page.evaluate(() => { const b = window.scene.plain; return [b.runs, b.seen, b.implicitWidth > 0]; });

test("text is measured outside a paint", async ({ page }) => {
  const [short, long] = await page.evaluate(() => {
    const badge = window.scene.plain;
    const short = badge.measured();
    badge.text = "A longer text";
    return [short, badge.measured()];
  });
  expect(short).toBeGreaterThan(0);
  expect(long).toBeGreaterThan(short);
});

test("an effect runs again for what it read, and not for what it read untracked", async ({ page }) => {
  await page.evaluate(() => window.scene.plain.follow());
  await settled(page);
  expect(await state(page)).toEqual([1, "Mail a 100", true]);
  await page.evaluate(() => { window.scene.plain.hint = "b"; window.scene.plain.width = 60; });
  await settled(page);
  expect(await state(page)).toEqual([1, "Mail a 100", true]);
  await page.evaluate(() => { window.scene.plain.text = "Post"; });
  await settled(page);
  expect(await state(page)).toEqual([2, "Post b 60", true]);
});

test("an effect asks for a repaint, which comes after its run", async ({ page }) => {
  // Read from a copy: Chromium warns about a canvas that is read twice.
  const painted = () =>
    page.evaluate(() => {
      const copy = new OffscreenCanvas(1, 1).getContext("2d");
      copy.drawImage(window.scene.plain.$node.querySelector("canvas"), -5, -5);
      return copy.getImageData(0, 0, 1, 1).data[3];
    });
  await page.evaluate(() => window.scene.plain.follow());
  await settled(page);
  expect(await painted()).toBe(0);
  await page.evaluate(() => { window.scene.plain.text = "Post"; });
  await settled(page);
  expect(await painted()).toBe(255);
});

test("an effect that stops itself says what it did, and runs no more", async ({ page }) => {
  await page.evaluate(() => window.scene.plain.follow());
  await settled(page);
  await page.evaluate(() => { window.scene.plain.text = ""; });
  await settled(page);
  expect(await state(page)).toEqual([2, " a 100", false]);
  await page.evaluate(() => { window.scene.plain.text = "Post"; });
  await settled(page);
  expect(await state(page)).toEqual([2, " a 100", false]);
  // Another can be made after it, and stopped before it ever runs again.
  await page.evaluate(() => window.scene.plain.follow());
  await settled(page);
  expect(await state(page)).toEqual([1, "Post a 100", true]);
});

test("an effect made in an effect follows its own reads", async ({ page }) => {
  const runs = () => page.evaluate(() => { const b = window.scene.plain; return [b.runs, b.inner, b.implicitWidth > 0, b.implicitHeight > 0]; });
  await page.evaluate(() => window.scene.plain.nest());
  await settled(page);
  expect(await runs()).toEqual([1, 1, true, true]);
  await page.evaluate(() => { window.scene.plain.hint = "b"; });
  await settled(page);
  expect(await runs()).toEqual([1, 2, true, true]);
  await page.evaluate(() => { window.scene.plain.text = "Post"; });
  await settled(page);
  expect(await runs()).toEqual([2, 2, true, true]);
});

test("an effect that is told to stop does not make the run it was waiting for", async ({ page }) => {
  await page.evaluate(() => window.scene.plain.follow());
  await settled(page);
  // In `gather` a change waits, and the run it asks for with it: the first
  // comes once `gather` is done, the second is stopped while it waits.
  const runs = await page.evaluate(() => {
    const badge = window.scene.plain;
    const seen = [];
    window.gather(() => { badge.text = "Post"; seen.push(badge.runs); });
    seen.push(badge.runs);
    window.gather(() => { badge.text = "Parcel"; badge.unfollow(); seen.push(badge.runs); });
    seen.push(badge.runs);
    return seen;
  });
  expect(runs).toEqual([1, 2, 2, 2]);
  await settled(page);
  expect(await state(page)).toEqual([2, "Post a 100", true]);
  await page.evaluate(() => { window.scene.plain.text = "Letter"; });
  await settled(page);
  expect(await state(page)).toEqual([2, "Post a 100", true]);
});

test("every effect of an object ends with it", async ({ page }) => {
  // What they follow and where they count is an object that stays.
  const counts = () => page.evaluate(() => { const b = window.scene.plain; return [b.runs, b.inner]; });
  await page.evaluate(() => { const { gone, plain } = window.scene; gone.other = plain; gone.tally(); });
  await settled(page);
  expect(await counts()).toEqual([1, 1]);
  await page.evaluate(() => { window.scene.plain.text = "Post"; });
  await settled(page);
  expect(await counts()).toEqual([2, 2]);
  await page.evaluate(() => { window.scene.shown = false; });
  await settled(page);
  expect(await page.evaluate(() => window.scene.gone)).toBe(null);
  await page.evaluate(() => { window.scene.plain.text = "Parcel"; });
  await settled(page);
  expect(await counts()).toEqual([2, 2]);
});

test("a type says its role, name and description until its author does", async ({ page }) => {
  const said = () =>
    page.evaluate(() => [window.scene.plain, window.scene.worded, window.scene.asked].map(({ $node }) => ["role", "aria-label", "aria-description"].map((name) => $node.getAttribute(name))));
  expect(await said()).toEqual([["img", "Mail", "4 letters"], ["button", "Inbox", "4 letters"], ["img", "News", "4 letters"]]);
  expect(await page.evaluate(() => window.scene.askedFor)).toBe("News/4 letters");
  await page.evaluate(() => { for (const name of ["plain", "worded", "asked"]) window.scene[name].text = "Post it"; });
  await settled(page);
  expect(await said()).toEqual([["img", "Post it", "6 letters"], ["button", "Inbox", "6 letters"], ["img", "Post it", "6 letters"]]);
  expect(await page.evaluate(() => window.scene.askedFor)).toBe("Post it/6 letters");
  // Letters, not the bytes they are kept in, and one is not "letters".
  for (const [text, letters] of [["Þjóð", "4 letters"], ["é", "1 letter"], ["e\u0301", "1 letter"], ["", "0 letters"]]) {
    await page.evaluate((text) => { window.scene.plain.text = text; }, text);
    await settled(page);
    expect((await said())[0][2], text).toBe(letters);
  }
});
