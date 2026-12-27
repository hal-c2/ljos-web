// The header's choices (Site/HeaderTip.ljos): the shell, the language,
// reduced motion and the theme each say what they do and how they stand,
// in a tip that comes a moment after a pointer rests on them and at once
// when the keyboard reaches them, inside the window, and goes on Escape.
// A screen reader hears the same words as the control's description.
import { expect, test } from "@playwright/test";
import { keptShell } from "./kept.js";

const HYDRATED = '#app[data-ljos-hydrated="true"]';
const SIZES = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };

// The tips' words, by state.
const SAYS = {
  themeLight: "Theme: light – switch to dark",
  themeDark: "Theme: dark – switch to light",
  motionOn: "Reduce motion: on – use full motion",
  motionOff: "Reduce motion: off – use less motion",
  shell: (shell) => "Shell: {shell} – choose another layout".replace("{shell}", shell),
  language: (language) => "Language: {language} – choose another".replace("{language}", language),
};

async function open(browser, { shell = "elegant", colorScheme = "light", viewport = SIZES.desktop } = {}) {
  const context = await browser.newContext({ viewport, colorScheme, reducedMotion: "no-preference" });
  await context.addInitScript((name) => {
    try {
      localStorage.setItem("ljos.dev:shell", name);
    } catch {}
  }, shell);
  // When the reader's pointer last moved, in the page's own time: when
  // hover() returns can be well after that on a busy machine. The agent
  // the landing replays presses its app with a pointer of its own, whose
  // moves the page makes: they rest on no control, and counted from one
  // of them a tip that has waited its time looks early (#556).
  await context.addInitScript(() => {
    const moved = (event) => event.isTrusted && (window.ljosTestRested = event.timeStamp);
    addEventListener("pointermove", moved, { capture: true, passive: true });
  });
  const page = await context.newPage();
  await page.goto("/");
  await page.waitForSelector(HYDRATED, { state: "attached" });
  await keptShell(page, shell);
  if (shell !== "elegant") await expect(page.locator("html")).toHaveAttribute("data-ljos-shell-showing", shell);
  return { context, page };
}

const theme = (page) => page.getByRole("button", { name: /^Use the (light|dark) theme$/ }).filter({ visible: true }).first();
const motion = (page) => page.getByRole("checkbox", { name: "Reduce motion" }).filter({ visible: true }).first();
const shellButton = (page) => page.getByRole("button", { name: /^(Current shell: |Switch shell$)/ }).filter({ visible: true }).first();
const language = (page) => page.getByRole("button", { name: /Language: / }).filter({ visible: true }).first();

// The tip with `words`, shown and wholly inside the window.
async function tipSays(page, words) {
  const tip = page.getByText(words, { exact: true }).filter({ visible: true });
  await expect(tip, `a tip saying "${words}"`).toHaveCount(1);
  const box = await tip.boundingBox();
  const { width, height } = page.viewportSize();
  expect(box.x, "inside the window's left").toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, "inside the window's right").toBeLessThanOrEqual(width);
  expect(box.y + box.height, "inside the window's bottom").toBeLessThanOrEqual(height);
  return tip;
}

// What each shell shows at a desktop's width, and the tip each says. The
// Workbench keeps the site's choices in its Appearance popover; Workbench
// and Desktop give the compact shell switcher a tip of their own, and the
// Desktop's theme is a toolbar button with its own tip (its reduced
// motion is an item of its View menu, which names it).
const switcher = (page) => page.getByRole("button", { name: "Switch shell" }).filter({ visible: true }).first();
const CASES = {
  elegant: (page, dark) => [
    [theme(page), dark ? SAYS.themeDark : SAYS.themeLight],
    [motion(page), SAYS.motionOff],
    [shellButton(page), SAYS.shell("Elegant")],
    [language(page), SAYS.language("English")],
  ],
  cyberpunk: (page, dark) => [
    [theme(page), dark ? SAYS.themeDark : SAYS.themeLight],
    [motion(page), SAYS.motionOff],
    [shellButton(page), SAYS.shell("Cyberpunk")],
    [language(page), SAYS.language("English")],
  ],
  workbench: (page, dark) => [
    [switcher(page), "Shell switcher", { own: true }],
    [page.getByRole("button", { name: "Appearance settings" }), null, { click: true }],
    [theme(page), dark ? SAYS.themeDark : SAYS.themeLight],
    [motion(page), SAYS.motionOff],
    [language(page), SAYS.language("English")],
  ],
  desktop: (page) => [
    [switcher(page), "Switch between Elegant, Cyberpunk, Workbench, and Desktop shells", { own: true }],
    [page.getByRole("button", { name: "Scheme" }).filter({ visible: true }), "Toggle light and dark colour scheme", { own: true }],
  ],
};

for (const shell of ["elegant", "cyberpunk", "workbench", "desktop"]) {
  for (const colorScheme of ["light", "dark"]) {
    test(`in ${shell}, ${colorScheme}, each header choice has a tip on hover that says how it stands`, async ({ browser }) => {
      const { context, page } = await open(browser, { shell, colorScheme });
      try {
        for (const [control, words, how = {}] of CASES[shell](page, colorScheme === "dark")) {
          if (how.click) {
            await control.click();
            continue;
          }
          await control.hover();
          if (!how.own) {
            // Not at once: a pointer passing over the header raises none. A
            // look that comes after the tip's 600 ms wait, as on a busy
            // machine, tells nothing, so only an earlier one is held to it.
            // The time is the page's, from the pointer's last move to after
            // the look, so it is never less than the tip had.
            await page.waitForTimeout(150);
            const shown = await page.getByText(words, { exact: true }).filter({ visible: true }).count();
            const rested = await page.evaluate(() => window.ljosTestRested && performance.now() - window.ljosTestRested);
            expect(rested, "the page saw the pointer move onto the control").toEqual(expect.any(Number));
            const after = Math.round(rested);
            if (after < 500) expect(shown, `no tip ${after} ms after the pointer came to rest`).toBe(0);
          }
          await tipSays(page, words);
          // One tip at a time: the site's own is not shown over a shell's.
          await expect(page.getByText(/^(Theme|Reduce motion|Shell|Language): .* – /).filter({ visible: true })).toHaveCount(how.own ? 0 : 1);
          if (!how.own) await expect(control).toHaveAttribute("aria-description", words);
          if (shell === "workbench") continue;
          // Off it, the tip goes.
          await page.mouse.move(5, 600);
          await expect(page.getByText(words, { exact: true }).filter({ visible: true })).toHaveCount(0);
        }
      } finally {
        await context.close();
      }
    });
  }
}

// Workbench makes an activity bar button's tip the first time the
// pointer comes (#264): made under the pointer, it still waits as a tip
// does, rather than showing the moment it is made. Every activity bar and
// pane header button is the shell's one Tool component; Explorer's word
// is not on the page otherwise, so its tip alone is what the count sees.
test("in workbench, an activity bar tip made on first hover still waits before it shows", async ({ browser }) => {
  const { context, page } = await open(browser, { shell: "workbench" });
  try {
    const tip = page.getByText("Explorer", { exact: true }).filter({ visible: true });
    await expect(tip, "no Explorer tip before the pointer comes").toHaveCount(0);
    await page.getByRole("button", { name: "Explorer", exact: true }).filter({ visible: true }).first().hover();
    // As for the header's tips: only a look well inside the wait, in
    // the page's own time, is held to it.
    await page.waitForTimeout(150);
    const shown = await tip.count();
    const rested = await page.evaluate(() => window.ljosTestRested && performance.now() - window.ljosTestRested);
    expect(rested, "the page saw the pointer move onto the button").toEqual(expect.any(Number));
    const after = Math.round(rested);
    if (after < 500) expect(shown, `no Explorer tip ${after} ms after the pointer came to rest`).toBe(0);
    await tipSays(page, "Explorer");
    await page.mouse.move(700, 450);
    await expect(tip).toHaveCount(0);
  } finally {
    await context.close();
  }
});

// The Appearance button's tip stands beside it, where its popover opens,
// and a tip takes presses as Qt's does: shown while the pointer stays on
// the button, it would cover the popover's choices (the nightly's i18n
// run timed out on the language, 2026-12-19). It holds back while the
// popover is open. Each choice's trial click is short, so a choice
// covered again fails here naming what covers it, not at the test's end.
test("in workbench, the Appearance tip holds back while its popover is open, and each choice there takes a click", async ({ browser }) => {
  const { context, page } = await open(browser, { shell: "workbench" });
  try {
    await page.getByRole("button", { name: "Appearance settings" }).click();
    await expect(theme(page)).toBeVisible();
    // Past the tip's 600 ms wait, with the pointer still on the button.
    await page.waitForTimeout(1_200);
    await expect(page.getByRole("tooltip").filter({ hasText: "Appearance settings" }).filter({ visible: true })).toHaveCount(0);
    for (const choice of [language(page), motion(page), theme(page)]) await choice.click({ trial: true, timeout: 5_000 });
    // Closed again, the tip comes back as any tip does.
    await page.keyboard.press("Escape");
    await expect(theme(page)).toBeHidden();
    await page.getByRole("button", { name: "Appearance settings" }).hover();
    await tipSays(page, "Appearance settings");
  } finally {
    await context.close();
  }
});

// Tab, as a reader goes, until the tip with `words` is shown: the
// keyboard reaching a control shows its tip at once.
async function tabTo(page, words, key = "Tab") {
  const tip = page.getByText(words, { exact: true }).filter({ visible: true });
  for (let tabs = 0; !(await tip.count()); tabs++) {
    expect(tabs, `${key} comes to the control whose tip says "${words}"`).toBeLessThan(60);
    await page.keyboard.press(key);
  }
  return tipSays(page, words);
}

test("a tip comes at once with the keyboard, follows the state, and goes on Escape", async ({ browser }) => {
  const { context, page } = await open(browser);
  try {
    await tabTo(page, SAYS.themeLight);
    await page.keyboard.press("Escape");
    await expect(page.getByText(SAYS.themeLight, { exact: true }).filter({ visible: true })).toHaveCount(0);
    // Pressed, the theme is dark and the tip says so.
    await page.keyboard.press("Enter");
    await expect(theme(page)).toHaveAccessibleName("Use the light theme");
    await expect(theme(page)).toHaveAttribute("aria-description", SAYS.themeDark);
    // Back to the toggle before it: reduced motion, which Space turns on.
    await tabTo(page, SAYS.motionOff, "Shift+Tab");
    await page.keyboard.press("Space");
    await tipSays(page, SAYS.motionOn);
    await expect(motion(page)).toHaveAttribute("aria-description", SAYS.motionOn);
  } finally {
    await context.close();
  }
});

for (const shell of ["elegant", "cyberpunk", "workbench", "desktop"]) {
  test(`on a phone in ${shell}, each header choice in the menu has its tip, inside the window`, async ({ browser }) => {
    const { context, page } = await open(browser, { shell, viewport: SIZES.phone });
    try {
      // On a phone the choices are in the menu.
      await page.getByRole("button", { name: "Menu" }).click();
      for (const [control, words] of [
        [theme(page), SAYS.themeLight],
        [motion(page), SAYS.motionOff],
        [shellButton(page), SAYS.shell(shell[0].toUpperCase() + shell.slice(1))],
        [language(page), SAYS.language("English")],
      ]) {
        await expect(control).toHaveAttribute("aria-description", words);
        await control.hover();
        await tipSays(page, words);
      }
    } finally {
      await context.close();
    }
  });
}
