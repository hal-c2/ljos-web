// Ljós's controls in the shell's look wherever the site shows them
// (features/control-look.feature): a Button and a TextField read the
// same corner radius, face and ink on a code example's stage, in a demo
// and on the components page, and the code card's own buttons share
// the radius and face. The values come from one place, bundle/tokens.js,
// so this reads what the browser computed, not what the tokens say. And
// it is so from the first frame: the look comes late here, and what is
// drawn meanwhile is watched frame by frame.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { liveBlock, run } from "../e2e/fixtures.js";
import { keptShell, SWITCHER } from "./kept.js";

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

const LOOK = /\/assets\/ControlsLook-[^/]+\.js$/;
// Late, and well within what a part waits for its look (bundle/dressed.js).
const LATE = 700;
// What the console says of a look that is not on.
const NOT_ON = "The shell's look for the controls is not on";

// Watches the page after each frame is painted: `painted.ever` holds each
// colour painted, with what was first painted in it, and `painted.now`
// the colours of the last frame.
function watch() {
  const painted = (window.painted = { ever: {}, now: [] });
  const after = () => {
    const now = new Set();
    for (const e of document.querySelectorAll("body *")) {
      const box = e.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const s = getComputedStyle(e);
      const colours = { background: s.backgroundColor };
      if (parseFloat(s.borderTopWidth) > 0) colours.border = s.borderTopColor;
      if ([...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) colours.ink = s.color;
      for (const [what, colour] of Object.entries(colours)) {
        now.add(colour);
        painted.ever[colour] ??= `the ${what} of <${e.localName}> by "${(e.textContent || e.parentElement?.textContent || "").trim().slice(0, 30)}"`;
      }
    }
    painted.now = [...now];
  };
  const channel = new MessageChannel();
  channel.port1.onmessage = after;
  const step = () => {
    channel.port2.postMessage(0);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

async function switcher(page, name) {
  await open(page, "/start/", "elegant");
  await page.getByRole("button", { name }).filter({ visible: true }).first().click();
}
const components = { show: (page, shell) => open(page, "/components/", shell), shown: (page) => page.getByRole("button", { name: "Book" }).first(), accented: true };
const PARTS = [
  { part: "the components page", ...components },
  { part: "the components page in the Workbench shell", shell: "workbench", ...components },
  {
    part: "an example's stage",
    show: (page) => stageOf(page, "/controls/buttons-and-toggles/", "elegant", 0),
    shown: (page) => liveBlock(page, 0).stage.getByRole("checkbox", { name: "Notify me" }),
  },
  { part: "the field guide demo", show: (page) => fieldGuideField(page, "elegant"), shown: (page) => page.getByRole("textbox", { name: /^Search by name/ }) },
  { part: "the language choices", show: (page) => switcher(page, /language/i), shown: (page) => page.getByRole("radio").first() },
  { part: "the shell choices", show: (page) => switcher(page, SWITCHER), shown: (page) => page.getByRole("radio", { name: "Workbench", exact: true }) },
  {
    part: "a shell's source",
    show: async (page) => {
      await switcher(page, SWITCHER);
      await page.getByRole("button", { name: "View this shell's source", exact: true }).click();
    },
    shown: (page) => page.getByRole("dialog").getByRole("button", { name: /^Apply/ }),
  },
];

// What a part is painted in, frame by frame, with the look's module
// answered as `answer` says.
async function paint(browser, { shell = "elegant", show, shown }, scheme, answer) {
  const context = await reader(browser, shell, scheme);
  const page = await context.newPage();
  await page.addInitScript(watch);
  const said = [];
  page.on("console", (message) => message.type() === "error" && message.text().includes(NOT_ON) && said.push(message.text()));
  let answered = 0;
  await page.route(LOOK, async (route) => {
    await answer(route);
    answered = Date.now();
  });
  await show(page, shell);
  await expect(shown(page)).toBeVisible({ timeout: 20_000 });
  // Past the look's coming and the part's, whichever was last, by longer
  // than a colour takes to turn.
  const there = Date.now();
  await expect.poll(() => answered > 0 && Date.now() - Math.max(answered, there) > 1000, { message: "the look was asked for", timeout: 20_000 }).toBe(true);
  const painted = await page.evaluate(() => window.painted);
  const filled = await fills(shown(page));
  await context.close();
  return { ...painted, filled, said };
}

// A part is shown twice: with the look dropped, which says what colours
// only the controls' own look has, and with it late, where no frame may be
// painted in one of them.
for (const part of PARTS)
  for (const scheme of SCHEMES)
    test(`${part.part}, drawn in the shell's look from its first frame: ${scheme}`, async ({ browser }) => {
      test.setTimeout(90_000);
      const [bare, late] = await Promise.all([
        paint(browser, part, scheme, (route) => route.abort()),
        paint(browser, part, scheme, async (route) => {
          await new Promise((resolve) => setTimeout(resolve, LATE));
          await route.continue();
        }),
      ]);
      const own = bare.now.filter((colour) => !late.now.includes(colour));
      expect(own, "without the look, it is drawn in colours of the controls' own").not.toEqual([]);
      const seen = Object.fromEntries(own.filter((colour) => colour in late.ever).map((colour) => [colour, late.ever[colour]]));
      expect(seen, "painted in the controls' own look before the shell's").toEqual({});
      // Asked for by name too: a button blue to the end would have its blue
      // among the colours the late look is allowed.
      if (part.accented) expect(late.filled, "filled with the shell's accent").toContain(rgb(looks[part.shell ?? "elegant"][scheme].accent));
      expect(late.said, "a look that is on is not complained of").toEqual([]);
      expect(bare.said, "the console says the look did not come").not.toEqual([]);
    });

// `paint` waits for the part to be seen, so it was drawn without its look.
test("a look that breaks as it is put on leaves the part drawn, and the console says why", async ({ browser }) => {
  test.setTimeout(90_000);
  const broken = await paint(browser, components, "light", (route) =>
    route.fulfill({ contentType: "text/javascript", body: 'export default () => { throw new Error("no such look"); };' }),
  );
  expect(broken.filled, "drawn in the controls' own look").not.toContain(rgb(looks.elegant.light.accent));
  expect(broken.said.join("\n")).toContain("no such look");
});

// A look that neither comes nor fails holds nothing up for good, and is put
// on what is drawn already once it does come.
test("a look that is held up leaves the part drawn, which takes it when it comes", async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await reader(browser, "elegant", "light");
  const page = await context.newPage();
  let come;
  const held = new Promise((resolve) => (come = resolve));
  await page.route(LOOK, async (route) => {
    await held;
    await route.continue();
  });
  await components.show(page, "elegant");
  const button = components.shown(page);
  await expect(button).toBeVisible({ timeout: 20_000 });
  const accent = rgb(looks.elegant.light.accent);
  expect(await fills(button), "drawn in the controls' own look").not.toContain(accent);
  come();
  await expect.poll(() => fills(button), { message: "it takes the shell's accent", timeout: 20_000 }).toContain(accent);
  await context.close();
});

// The colour of each thing painted inside `locator`, by its words, place and
// size there: what two pages laid out alike are compared by.
function colours(locator) {
  return locator.evaluate((holder) => {
    const from = holder.getBoundingClientRect();
    const seen = {};
    for (const e of holder.querySelectorAll("*")) {
      const box = e.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const s = getComputedStyle(e);
      const words = [...e.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent.trim()).join("");
      if (!words && s.backgroundColor === "rgba(0, 0, 0, 0)") continue;
      const place = [box.left - from.left, box.top - from.top, box.width, box.height].map(Math.round).join(",");
      seen[`${words.slice(0, 24)}@${place}`] = words ? s.color : s.backgroundColor;
    }
    return seen;
  });
}

// The look follows the reader: a page they switch is painted as one opened
// so. Both the shell's own colours and the ones the controls derive from
// them (a raised field, a line) are compared.
test("the components page switched to another scheme and shell is painted as one opened in them", async ({ browser }) => {
  test.setTimeout(150_000);
  const opened = async (shell, scheme) => {
    const context = await reader(browser, shell, scheme);
    const page = await context.newPage();
    const shown = await gallery(page, shell);
    await expect.poll(() => fills(components.shown(page)), { timeout: 20_000 }).toContain(rgb(looks[shell][scheme].accent));
    return { page, shown, context };
  };
  const { page, shown, context } = await opened("elegant", "light");
  let [shell, scheme] = ["elegant", "light"];
  for (const to of ["dark", "cyberpunk", "light", "elegant"]) {
    if (to in looks) {
      shell = to;
      await page.getByRole("button", { name: SWITCHER }).filter({ visible: true }).first().click();
      await page.getByRole("radio", { name: to[0].toUpperCase() + to.slice(1), exact: true }).click();
      await page.keyboard.press("Escape");
    } else {
      scheme = to;
      await page.getByRole("button", { name: `Use the ${to} theme` }).filter({ visible: true }).first().click();
    }
    // Off whatever the switch leaves it over.
    await page.mouse.move(5, 5);
    const fresh = await opened(shell, scheme);
    const both = async () => {
      const [is, wanted] = await Promise.all([colours(shown), colours(fresh.shown)]);
      const alike = Object.keys(is).filter((key) => key in wanted);
      return { many: alike.length > 100, off: alike.filter((key) => is[key] !== wanted[key]).map((key) => `${key}: ${is[key]}, not ${wanted[key]}`) };
    };
    await expect.poll(both, { message: `switched to ${to}: ${shell}, ${scheme}`, timeout: 15_000 }).toEqual({ many: true, off: [] });
    await fresh.context.close();
  }
  await context.close();
});

test("an example that runs takes the colours of the scheme the reader switches to", async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await reader(browser, "elegant", "light");
  const page = await context.newPage();
  const { stage } = await stageOf(page, "/controls/buttons-and-toggles/", "elegant", 0);
  const checkbox = stage.getByRole("checkbox", { name: "Notify me" });
  for (const scheme of ["dark", "light"]) {
    await page.getByRole("button", { name: `Use the ${scheme} theme` }).filter({ visible: true }).first().click();
    const tone = looks.elegant[scheme];
    await expect.poll(() => fills(checkbox), { message: `the checked box in ${scheme}`, timeout: 15_000 }).toContain(rgb(tone.accent));
    await expect.poll(async () => (await look(stage.getByRole("button", { name: "Save" }))).ink, { message: `the Button's words in ${scheme}`, timeout: 15_000 }).toBe(rgb(tone.text));
  }
  await context.close();
});
