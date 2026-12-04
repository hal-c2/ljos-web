// A picture its author names is an `<img>` as well as what is painted:
// its name the `alt`, its size as it is loaded the `width` and `height`,
// for a reader with no script, a search engine and a link's preview. It
// is said once, as an image, by the item's element. The scenarios are
// site-ljos/features/metadata.feature.
import AxeBuilder from "@axe-core/playwright";
import { expect, open, test } from "./open.js";

const loaded = (page) => page.waitForFunction(() => Object.values(window.scene.items()).every((item) => item.status === 1));

const pictures = (page) =>
  page.evaluate(() =>
    Object.fromEntries(
      ["named", "smaller", "plain", "described"].map((name) => {
        const item = window.scene.items()[name];
        const img = item.$node.querySelector("img.qq-picture");
        return [
          name,
          {
            role: item.$node.getAttribute("role"),
            label: item.$node.getAttribute("aria-label"),
            img: img && { alt: img.getAttribute("alt"), width: img.getAttribute("width"), height: img.getAttribute("height"), hidden: img.getAttribute("aria-hidden"), src: Boolean(img.getAttribute("src")) },
          },
        ];
      }),
    ),
  );

test("a named Image is an img with its name as alt and its loaded size", async ({ page }) => {
  await open(page, "imagealt");
  await loaded(page);
  expect(await pictures(page)).toEqual({
    named: { role: "img", label: "A red and blue flag", img: { alt: "A red and blue flag", width: "40", height: "20", hidden: "true", src: true } },
    smaller: { role: "img", label: "A small flag", img: { alt: "A small flag", width: "20", height: "10", hidden: "true", src: true } },
    plain: { role: null, label: null, img: null },
    // Described, but named by nobody: still no image to a reader, which
    // ARIA would ask a name of.
    described: { role: null, label: null, img: null },
  });
  // Read once, as an image, by its name: the `<img>` is not said again.
  await expect(page.getByRole("img", { name: "A red and blue flag" })).toHaveCount(1);
});

// ARIA asks an image for a name (axe's role-img-alt): an Image said to be
// one has it, and one nobody names, described or not, is not said to be.
test("every Image a reader is told is an image has a name", async ({ page }) => {
  await open(page, "imagealt");
  await loaded(page);
  const { violations } = await new AxeBuilder({ page }).withRules(["role-img-alt", "image-alt", "aria-allowed-attr"]).setLegacyMode(true).analyze();
  expect(violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ html }) => html) }))).toEqual([]);
});

test("a renamed Image's alt follows its name", async ({ page }) => {
  await open(page, "imagealt");
  await loaded(page);
  await page.evaluate(() => window.scene.rename());
  await expect(page.locator("img.qq-picture[alt='The flag, renamed']")).toHaveCount(1);
});

test("the img takes no pointer and is not seen over what is painted", async ({ page }) => {
  await open(page, "imagealt");
  await loaded(page);
  const style = await page.evaluate(() => {
    const img = window.scene.items().named.$node.querySelector("img.qq-picture");
    const computed = getComputedStyle(img);
    return { opacity: computed.opacity, pointer: computed.pointerEvents };
  });
  expect(style).toEqual({ opacity: "0", pointer: "none" });
});
