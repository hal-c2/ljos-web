// Ljós's controls in the shell's look wherever the site shows them
// (features/control-look.feature): a Button and a TextField read the
// same corner radius, face and ink on a code example's stage, in a demo
// and on the components page, and the code card's own buttons share
// the radius and face. The values come from one place, bundle/tokens.js,
// so this reads what the browser computed, not what the tokens say.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { liveBlock, run } from "../e2e/fixtures.js";
import { keptShell } from "./kept.js";

const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const at = (route) => `${base}${route.replace(/^\//, "")}`;
const HYDRATED = '#app[data-ljos-hydrated="true"]';
const SHELLS = ["elegant", "cyberpunk", "workbench", "desktop"];
const SCHEMES = ["light", "dark"];

// bundle/tokens.js, read as the build reads it.
const { looks } = (() => {
  const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../bundle/tokens.js"), "utf8").replace(/^\.pragma library$/m, "");
  return new Function(`${source}\nreturn { looks };`)();
})();

// A token's colour as the browser writes a computed one.
function rgb(hex) {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

async function reader(browser, shell, scheme) {
  return browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: scheme,
    storageState: {
      cookies: [],
      origins: [
        {
          origin: "http://127.0.0.1:4471",
          localStorage: [
            { name: "ljos.dev:shell", value: shell },
            { name: "ljos.dev:scheme", value: scheme },
          ],
        },
      ],
    },
  });
}

async function open(page, route, shell) {
  await page.goto(at(route));
  await page.waitForSelector(HYDRATED);
  await keptShell(page, shell);
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.ljosShellShowing ?? "elegant")).toBe(shell);
}

// What a control looks like: the painted box around its words (the
// smallest box with a fill, a border or round corners that holds them;
// a control's plate is its words' sibling, not their parent), and the
// face and ink of the words.
function look(locator) {
  return locator.evaluate((control) => {
    const words =
      control.matches("input, textarea") || control.querySelector("input, textarea")
        ? (control.matches("input, textarea") ? control : control.querySelector("input, textarea"))
        : [control, ...control.querySelectorAll("*")].find((e) => [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()));
    const held = words.getBoundingClientRect();
    const painted = (e) => {
      const s = getComputedStyle(e);
      return s.backgroundColor !== "rgba(0, 0, 0, 0)" || parseFloat(s.borderTopWidth) > 0 || parseFloat(s.borderTopLeftRadius) > 0;
    };
    const holds = (e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.left <= held.left + 1 && r.right >= held.right - 1 && r.top <= held.top + 1 && r.bottom >= held.bottom - 1;
    };
    let plate = null;
    for (let up = words, i = 0; up && i < 6 && !plate; up = up.parentElement, i++) {
      const found = [up, ...up.querySelectorAll("*")].filter((e) => e !== words && painted(e) && holds(e));
      found.sort((a, b) => a.getBoundingClientRect().width * a.getBoundingClientRect().height - b.getBoundingClientRect().width * b.getBoundingClientRect().height);
      plate = found[0] ?? null;
    }
    const face = getComputedStyle(words);
    const box = plate ? plate.getBoundingClientRect() : held;
    return {
      radius: plate ? getComputedStyle(plate).borderTopLeftRadius : "none",
      family: face.fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, ""),
      size: face.fontSize,
      ink: face.color,
      height: Math.round(box.height),
      inset: Math.round(held.left - box.left),
    };
  });
}

// Every fill painted inside a control (its indicator's, say).
function fills(locator) {
  return locator.evaluate((control) => [control, ...control.querySelectorAll("*")].map((e) => getComputedStyle(e).backgroundColor).filter((c) => c !== "rgba(0, 0, 0, 0)"));
}

// The stage of a page's `index`th live example, run.
async function stageOf(page, route, shell, index) {
  await open(page, route, shell);
  await run(page, index);
  return liveBlock(page, index);
}

async function fieldGuideField(page, shell) {
  await open(page, "/demos/", shell);
  const start = page.getByRole("button", { name: "Run the field guide" });
  await start.scrollIntoViewIfNeeded();
  await start.click();
  await expect(start).toBeHidden({ timeout: 40_000 });
  // The guide's own field: the site's header has a search field too.
  const field = page.getByRole("textbox", { name: /^Search by name/ });
  await expect(field).toBeVisible();
  return field;
}

async function gallery(page, shell) {
  await open(page, "/components/", shell);
  const shown = page.locator('[data-object-name="componentGallery"]');
  await shown.scrollIntoViewIfNeeded();
  return shown;
}

for (const shell of SHELLS)
  for (const scheme of SCHEMES) {
    const sans = looks[shell].fonts.sans.split(",")[0].trim().replace(/^'|'$/g, "");
    const radius = `${looks[shell].shape.radiusSmall}px`;
    const tone = looks[shell][scheme];

    test(`a button is drawn alike on a stage and on the components page: ${shell}, ${scheme}`, async ({ browser }) => {
      test.setTimeout(150_000);
      const context = await reader(browser, shell, scheme);
      const page = await context.newPage();
      const block = await stageOf(page, "/controls/buttons-and-toggles/", shell, 0);
      const staged = await look(block.stage.getByRole("button", { name: "Save" }));
      const checked = await fills(block.stage.getByRole("checkbox", { name: "Notify me" }));
      const copy = await look(block.block.getByRole("button", { name: /^Copy/ }).first());
      const shown = await gallery(page, shell);
      const component = shown.getByRole("button", { name: "Book" }).first();
      await expect(component).toBeVisible();
      const components = await look(component);
      await context.close();

      expect(copy, "the code card's Copy button wears the shell's small radius and face").toMatchObject({ radius, family: sans });
      expect(staged, "the stage's Button matches the code card's").toMatchObject({ radius: copy.radius, family: copy.family });
      expect(components, "the components page's Button matches the stage's").toMatchObject({ radius: staged.radius, family: staged.family });
      // The shell's colours, not Ljos.Design's: the Button's words in its
      // ink, and the checked box filled with its accent.
      expect(staged, "the stage's Button is inked in the shell's text").toMatchObject({ ink: rgb(tone.text) });
      expect(checked, "the stage's checked CheckBox is filled with the shell's accent").toContain(rgb(tone.accent));
    });

    test(`a text field is drawn alike on a stage, in a demo and on the components page: ${shell}, ${scheme}`, async ({ browser }) => {
      test.setTimeout(150_000);
      const context = await reader(browser, shell, scheme);
      const page = await context.newPage();
      const block = await stageOf(page, "/controls/value-inputs/", shell, 2);
      const staged = await look(block.stage.locator("input").first());
      const demo = await look(await fieldGuideField(page, shell));
      const shown = await gallery(page, shell);
      const components = await look(shown.getByRole("textbox", { name: "Email" }).first());
      await context.close();

      // Its ink is the shell's text too: the demo's and the gallery's are
      // compared with the stage's, so a wrong ink shared by all three would
      // pass those alone.
      expect(staged, "the stage's TextField wears the shell's small radius, face and ink").toMatchObject({ radius, family: sans, ink: rgb(tone.text) });
      expect(demo, "the demo's TextField is the stage's").toMatchObject({ radius: staged.radius, family: staged.family, ink: staged.ink, size: staged.size, height: staged.height, inset: staged.inset });
      // Its face is not compared: Ljos.Components' Input takes the face
      // the file using it gives (its own `font`), not the one around it,
      // and its look has no face of its own to take the shell's.
      expect(components, "the components page's field matches the stage's").toMatchObject({ radius: staged.radius, ink: staged.ink });
    });
  }
