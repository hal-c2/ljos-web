// A page opened with a kept shell, once that shell frames it.
//
// A kept shell is put in only if it is in before the head's watchdog
// (2500 ms) shows the page; after that the page stays in Elegant, as
// the reader saw it, and `data-ljos-shell-shown` never comes. On a busy
// machine that happens however fast the shell loads. A test about what
// a shell is, not about how a kept one arrives, then picks the kept
// shell as a reader would, says so in the report, and goes on, rather
// than waiting out its timeout. tests/shells.spec.js's open() does the
// same, and also holds the arrival itself.
import { expect, test } from "@playwright/test";

// The header's shell switcher, with its words or as an icon.
export const SWITCHER = /^(Switch shell|Current shell: \w+)$/;
const showing = (page) => page.evaluate(() => document.documentElement.dataset.ljosShellShowing);
const swapped = (page) => page.waitForFunction(() => !document.documentElement.dataset.ljosSwap);

/**
 * @param {import("@playwright/test").Page} page hydrated, with `kept` in its storage
 * @param {string} kept the shell kept, as stored ("elegant", "workbench", …)
 */
export async function keptShell(page, kept) {
  await page.waitForFunction(() => {
    const said = document.documentElement.dataset;
    return "ljosShellLate" in said || ("ljosShellShown" in said && said.ljosShellShowing);
  });
  await swapped(page);
  if (!(await page.evaluate(() => "ljosShellLate" in document.documentElement.dataset)) || kept === "elegant") return;
  test.info().annotations.push({ type: "late", description: `${new URL(page.url()).pathname}: the head's watchdog showed Elegant; ${kept} was then picked` });
  // On a phone, Elegant keeps the switcher in its menu.
  const switcher = page.getByRole("button", { name: SWITCHER }).filter({ visible: true });
  const menu = page.getByRole("button", { name: "Menu", exact: true }).filter({ visible: true });
  const opened = (await switcher.count()) === 0 && (await menu.count()) > 0;
  if (opened) await menu.first().click();
  await switcher.first().click();
  await page.getByRole("radio", { name: kept[0].toUpperCase() + kept.slice(1), exact: true }).click();
  await expect.poll(() => showing(page), { message: `the ${kept} shell frames the page`, timeout: 30_000, intervals: [50] }).toBe(kept);
  await swapped(page);
  if (opened) {
    const close = page.getByRole("button", { name: "Close menu", exact: true }).filter({ visible: true });
    if ((await close.count()) > 0) await close.first().click();
    await expect(close).toHaveCount(0);
  }
}
