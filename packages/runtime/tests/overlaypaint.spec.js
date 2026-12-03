// A popup draws over the window and leaves what is under it as it was:
// the window opened and closed under a popup is the same picture as
// before it opened, to the pixel. A popup that painted into the page's
// own picture had the page drawn again where it had been, only there,
// and curves crossing that edge came back a shade off (a toast left
// the site's search field so, hal-c2/ljos-web#293).
import { expect, open, test } from "./open.js";

const frames = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

test("a popup that opened and closed leaves the window under it drawn as before", async ({ page }) => {
  await open(page, "overlaypaint");
  const scene = page.locator("#scene");
  await frames(page);
  const before = await scene.screenshot();
  for (const round of [1, 2, 3]) {
    await page.evaluate(() => window.scene.step(0));
    await frames(page);
    expect(await page.evaluate(() => window.objects.notice.visible), `round ${round}: open`).toBe(true);
    await scene.screenshot();
    await page.evaluate(() => window.scene.step(1));
    await frames(page);
    expect(await page.evaluate(() => window.objects.notice.visible), `round ${round}: closed`).toBe(false);
    expect((await scene.screenshot()).equals(before), `round ${round}: the window under the popup as it was drawn before it opened`).toBe(true);
  }
});
