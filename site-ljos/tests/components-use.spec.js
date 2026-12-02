// The components page used as a reader uses it (features/components.feature,
// Scenario Outline "A reader plays with every control where it stands",
// and "A card's controls start from the look"): every control
// of every card is changed by hand, and each change redraws the component,
// is written into its code, and leaves the page where the reader is; "Back
// to the example" gives the example back.
import { expect, test } from "@playwright/test";
import { findComponentsDir } from "../scripts/components-dir.mjs";
import { readCatalogue } from "../scripts/components.mjs";

const found = findComponentsDir();
if (found.problem) throw new Error(found.problem);
const catalogue = readCatalogue(found.dir);
const base = (process.env.LJOS_SITE_BASE ?? "/").replace(/\/?$/, "/");
const route = `${base}components/`;
const live = catalogue.components.filter((one) => one.example !== "" && one.id !== catalogue.look?.id);
const sampled = live.filter((one) => one.sampled);
const cardOf = (page, one) => page.getByRole("region", { name: one.name, exact: true });
const sampleOf = (page, one) => page.locator(`[data-object-name="componentSample-${one.id}"]`);
const codeOf = (card) => card.getByRole("textbox", { name: "Edit Main.qml", exact: true });
const controlsOf = (card, one) => card.getByRole("group", { name: `Set ${one.name}`, exact: true });

async function open(browser, colorScheme) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(route);
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  return { context, page };
}

const reveal = async (page, one) => {
  const card = cardOf(page, one);
  await card.scrollIntoViewIfNeeded();
  await expect(card.getByRole("table", { name: `What ${one.name} takes`, exact: true }), one.id).toBeAttached({ timeout: 60_000 });
  return card;
};

// Where a thing is on the screen: the page moving under the reader moves it.
const topOf = (locator) => locator.evaluate((el) => Math.round(el.getBoundingClientRect().top));
// The code's words, its blanks aside: the editor that takes the block
// over keeps its lines apart without the newlines the static block had.
const bare = (text) => text.replace(/\s+/g, "");
const settled = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 150)))));
// What the sample shows, as a reader sees it: at rest; with the pointer
// on its button (a tooltip shows so); and with that button pressed (a
// popover, a dialog, a toast: each draws over the page once opened, and
// a popup's sample at rest is the button that opens it). The window is
// seen from one place each time, so only the component differs.
const pictureOf = async (page, one, how = "rest") => {
  const sample = sampleOf(page, one);
  if (how === "rest") return (await sample.screenshot({ animations: "disabled" })).toString("base64");
  const button = sample.getByRole("button").first();
  if ((await button.count()) === 0 || !(await button.isVisible())) return "";
  await sample.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await settled(page);
  const box = await button.boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  if (how === "pressed") await page.mouse.click(x, y);
  else await page.mouse.move(x, y);
  // A tooltip waits for the pointer to rest (its delay) before it shows.
  await page.waitForTimeout(800);
  await settled(page);
  const seen = (await page.screenshot({ animations: "disabled" })).toString("base64");
  await page.keyboard.press("Escape");
  const corner = await sample.boundingBox();
  await page.mouse.move(corner.x + 2, corner.y + 2);
  await settled(page);
  return seen;
};

// A knob's control, by what it is: each knob's row holds one control of
// its kind shown, the others hidden.
const ROLES = { choice: "combobox", bool: "switch", number: "slider", color: "textbox", text: "textbox" };
const controlOf = (card, knob) => controlsOf(card, knob.one).getByRole(ROLES[knob.kind], { name: knob.name, exact: true });

// The knobs a card has a control for, as the page decides (a part's knob
// only where the example makes the part).
const controlledIn = async (card, one) => {
  const out = [];
  for (const knob of one.knobs.filter((k) => k.kind in ROLES && k.how !== "look")) {
    const mine = { ...knob, one };
    if ((await controlOf(card, mine).count()) > 0) out.push(mine);
  }
  return out;
};

// A press where the reader sees the field: an empty one's placeholder
// lies over it, and the press goes through to the field as a pointer's.
async function pressOn(page, control) {
  const box = await control.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

// One knob changed by hand, as its control takes it. Returns what the
// code then holds for it, or null where the knob has no single word.
async function change(page, card, knob) {
  // A part's knob (`Radio.mark`) is written in each of the part's
  // blocks, by its name there.
  const name = knob.name.replace(/^[A-Z]\w*\./, "");
  switch (knob.kind) {
    case "choice": {
      const control = controlOf(card, knob);
      const now = (await control.textContent()).trim();
      const values = knob.values ?? [];
      const at = values.findIndex((v) => v !== "" && v !== now);
      if (at < 0) return null;
      await control.click();
      await page.keyboard.press("Home");
      for (let i = 0; i < at; i++) await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      return `${name}: ${/^[A-Z]\w*\.[A-Z]\w*$/.test(values[at]) ? values[at] : `"${values[at]}"`}`;
    }
    case "bool": {
      const control = controlOf(card, knob);
      const was = (await control.getAttribute("aria-checked")) === "true";
      await control.click();
      return `${name}: ${!was}`;
    }
    case "number": {
      // Dragged along its track, as a pointer moves it: from a third of
      // the way to two thirds, or back where it stands past the middle.
      const control = controlOf(card, knob);
      const box = await control.boundingBox();
      const was = Number(await control.getAttribute("aria-valuenow"));
      const min = Number(await control.getAttribute("aria-valuemin"));
      const max = Number(await control.getAttribute("aria-valuemax"));
      const [from, to] = was - min > (max - min) / 2 ? [0.7, 0.3] : [0.3, 0.7];
      const y = box.y + box.height / 2;
      await page.mouse.move(box.x + box.width * from, y);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * to, y, { steps: 6 });
      await page.mouse.up();
      return `${name}: `;
    }
    case "color": {
      const control = controlOf(card, knob);
      const next = (await control.inputValue()).toLowerCase() === "#d1307a" ? "#2a7fd4" : "#d1307a";
      await pressOn(page, control);
      await control.fill(next);
      return `${name}: "${next}"`;
    }
    case "text": {
      const control = controlOf(card, knob);
      await pressOn(page, control);
      await control.fill("Changed by hand");
      return "Changed by hand";
    }
  }
  return null;
}

test.describe.configure({ mode: "parallel", timeout: 900_000 });
// A control a reader cannot reach is said as such, not waited on until the
// test runs out of time.
test.use({ actionTimeout: 15_000 });

// Light goes through every card, a few cards a test so the tests run side
// by side; dark through the first few, as the page is the same page.
const CHUNK = 4;
const runs = [];
for (let at = 0; at < sampled.length; at += CHUNK) runs.push(["light", sampled.slice(at, at + CHUNK)]);
runs.push(["dark", sampled.slice(0, 6)]);
for (const [colorScheme, shown] of runs) {
  test(`in ${colorScheme}, every control of ${shown[0].name} to ${shown.at(-1).name} changes its component and its code where the reader is`, async ({ browser }) => {
    const { context, page } = await open(browser, colorScheme);
    const moved = [];
    const unwritten = [];
    const unchanged = [];
    const unreset = [];
    const unusable = [];
    try {
      for (const one of shown) {
        const card = await reveal(page, one);
        const code = codeOf(card);
        const example = await code.textContent();
        await controlsOf(card, one).scrollIntoViewIfNeeded();
        await settled(page);
        const before = [await pictureOf(page, one), await pictureOf(page, one, "pointed")];
        for (const knob of await controlledIn(card, one)) {
          const control = controlOf(card, knob);
          let at;
          let written;
          try {
            await control.scrollIntoViewIfNeeded();
            await settled(page);
            at = await topOf(control);
            written = await change(page, card, knob);
          } catch (error) {
            unusable.push(`${one.id} ${knob.name}: ${error.message.split("\n")[0]}`);
            continue;
          }
          if (written === null) continue;
          await expect.poll(() => code.textContent(), { message: `${one.id} ${knob.name} written`, timeout: 10_000 }).toContain(written).catch(() => unwritten.push(`${one.id} ${knob.name}: no \`${written}\``));
          await page.keyboard.press("Escape");
          await settled(page);
          const now = await topOf(control);
          if (Math.abs(now - at) > 1) moved.push(`${one.id} ${knob.name}: ${at} → ${now}`);
        }
        await sampleOf(page, one).scrollIntoViewIfNeeded();
        await settled(page);
        // At rest and pointed at as it was: pressed, it is held against
        // its example pressed once Back to the example has given it back.
        const same = (await pictureOf(page, one)) === before[0] && (await pictureOf(page, one, "pointed")) === before[1];
        const pressed = same ? await pictureOf(page, one, "pressed") : "";
        const back = card.getByRole("button", { name: "Back to the example", exact: true });
        await back.scrollIntoViewIfNeeded();
        await settled(page);
        // The button goes once the code is the example again: where the
        // reader is, is where the card's code stands.
        const at = await topOf(code);
        await back.click();
        await expect.poll(async () => bare(await code.textContent()), { message: `${one.id} back to its example`, timeout: 10_000 }).toBe(bare(example)).catch(async (error) => {
          const holds = await code.textContent().catch((why) => `unread: ${why.message.split("\n")[0]}`);
          unreset.push(`${one.id}: ${error.message.split("\n").find((line) => /Error|Received|resolved|elements/.test(line)) ?? error.message.split("\n")[0]} | the code then: ${JSON.stringify(holds.slice(-160))}`);
        });
        await settled(page);
        const now = await topOf(code);
        if (Math.abs(now - at) > 1) moved.push(`${one.id} Back to the example: ${at} → ${now}`);
        if (same && (await pictureOf(page, one, "pressed")) === pressed) unchanged.push(one.id);
      }
      expect(unusable, "controls a reader cannot use").toEqual([]);
      expect(moved, "controls the page scrolled away from").toEqual([]);
      expect(unwritten, "changes the code does not hold").toEqual([]);
      expect(unreset, "cards Back to the example left changed").toEqual([]);
      expect(unchanged, "cards whose every control left the component as it was").toEqual([]);
    } finally {
      await context.close();
    }
  });
}

// A component's look is the look's, which is Ljos.Controls' Theme: the
// controls start from it, not from what an example once set.
test("a card's controls start from the look, as Ljos.Controls draws", async ({ browser }) => {
  for (const colorScheme of ["light", "dark"]) {
    const { context, page } = await open(browser, colorScheme);
    try {
      const one = sampled.find((card) => card.id === "carousel");
      test.skip(one === undefined, "no carousel in the registry");
      const card = await reveal(page, one);
      // Look.radiusBox: Theme.radius (8) half again, as a Controls card.
      await expect(card.getByRole("slider", { name: "radius", exact: true })).toHaveAttribute("aria-valuenow", "12");
      // The dots and their pill are the look's neutral, read against the
      // page's ground: dark dots on a light pill, or light on dark.
      const ink = await card.getByRole("textbox", { name: "dotsInk", exact: true }).inputValue();
      const ground = await card.getByRole("textbox", { name: "dotsGround", exact: true }).inputValue();
      expect(ink, colorScheme).not.toEqual(ground);
      await expect(codeOf(card)).not.toContainText("radius:");
      await expect(codeOf(card)).not.toContainText("dotsInk:");
    } finally {
      await context.close();
    }
  }
});
