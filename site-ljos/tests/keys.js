// Whether the page kept a key from the browser. A key the site's QML
// accepts has its default prevented (ljos-web's QtQuick/Keys.js
// `dispatch`), so a browser's own Back and Forward (Alt+Left and
// Alt+Right, Cmd on a Mac), Ctrl+PageUp and Ctrl+PageDown and the rest
// never run. A key held with Alt, Ctrl or Cmd is left to them
// (bundle/chord.ts); the same key alone is the site's.
//
// Read once the key is through, from the key itself and not from Alt,
// Ctrl or Meta going down before it.
import { expect } from "@playwright/test";

const HELD = ["Alt", "Control", "Meta", "Shift"];

/**
 * @param {import("@playwright/test").Page} page
 * @param {string} keys as `page.keyboard.press` takes them ("Alt+ArrowRight")
 * @returns {Promise<boolean>} whether the page prevented the key's default
 */
export async function took(page, keys) {
  await page.evaluate((held) => {
    window.tookKey = undefined;
    if (window.watchingKeys) return;
    window.watchingKeys = true;
    window.addEventListener("keydown", (key) => {
      if (held.includes(key.key)) return;
      setTimeout(() => {
        window.tookKey = key.defaultPrevented;
      });
    });
  }, HELD);
  await page.keyboard.press(keys);
  await page.waitForFunction(() => window.tookKey !== undefined);
  return page.evaluate(() => window.tookKey);
}

/**
 * Each of `keys` is left to the browser.
 * @param {import("@playwright/test").Page} page
 * @param {string[]} keys
 * @param {string} where what has the keys, for the failure
 */
export async function leaves(page, keys, where) {
  for (const key of keys) expect(await took(page, key), `${key} on ${where} is the browser's`).toBe(false);
}
