// The components page used as a reader uses it (features/components.feature,
// Scenario Outline "A reader plays with every control where it stands",
// and "A card's controls start from the look"): every control
// of every card is changed by hand, one at a time from the example, and
// each change redraws the component, is written into its code, and leaves
// the page where the reader is; "Back to the example" gives the example
// back before the next.
import { writeFile } from "node:fs/promises";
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
const codeOf = (card) => card.getByRole("textbox", { name: "Edit Main.ljos", exact: true });
const controlsOf = (card, one) => card.getByRole("group", { name: `Set ${one.name}`, exact: true });

// The cards are a module the page fetches once it runs: until it is in,
// each card is a heading of the page as written, which the deck then
// hides. A card found before then is that heading, hidden for good, and
// an action on it waits on "element is not visible" until it times out.
const deckIn = (page) => expect(page.locator('[data-object-name="componentGallery"]'), "the components deck, fetched once the page runs").toBeAttached({ timeout: 60_000 });

async function open(browser, colorScheme) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(route);
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  await deckIn(page);
  return { context, page };
}

// A card far down is made after every card above it, one at a time
// (ComponentsDeck.ljos), so how long it takes grows with how far down it
// is and how busy the machine is: sixty-odd cards above Roll took twenty
// seconds on a quiet machine and over a minute on a CI runner with the
// suite's four workers on its four cores (#436). So the wait is on the
// deck making cards, not on a clock: it fails once no card has been made
// for half a minute, saying how many were and which was last. Counting
// them is a CSS lookup, not a search by role of a page that grows to
// some 78,000 elements as they are made.
const STALL = 30_000;
const madeCards = (page) => page.locator('[data-object-name^="componentCard-"]');
const reveal = async (page, one) => {
  const card = cardOf(page, one);
  await card.scrollIntoViewIfNeeded();
  const made = page.locator(`[data-object-name="componentCard-${one.id}"]`);
  let count = -1;
  let since = Date.now();
  while ((await made.count()) === 0) {
    const now = await madeCards(page).count();
    if (now !== count) {
      count = now;
      since = Date.now();
    } else if (Date.now() - since > STALL) {
      const last = await madeCards(page)
        .last()
        .getAttribute("data-object-name")
        .catch(() => null);
      throw new Error(`${one.id}: no card made for ${STALL / 1000} s while waiting for it, ${count} made, the last ${last ?? "none"}`);
    }
    await page.waitForTimeout(250);
  }
  await expect(card.getByRole("table", { name: `What ${one.name} takes`, exact: true }), one.id).toBeAttached({ timeout: 60_000 });
  return card;
};

// Where a thing is on the screen: the page moving under the reader moves it.
const topOf = (locator) => locator.evaluate((el) => Math.round(el.getBoundingClientRect().top));
// The code's words, its blanks aside: the editor that takes the block
// over keeps its lines apart without the newlines the static block had.
const bare = (text) => text.replace(/\s+/g, "");
const settled = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 150)))));
// The window drawn afresh, every pixel of it. The browser repaints only
// what changed, by the ink a change covers, and the coloured edge
// subpixel text gets reaches a pixel past that ink: a heading that
// slid away while the deck made the cards above it (the page moving
// under a reader for seconds on a slow machine) can leave that edge
// behind until something draws over it again. A press draws over the
// window and takes it away, and a "before" picture that kept it would
// differ from the "after" for nothing the page drew. A change of the
// page's own ground makes the browser draw the whole window again; it
// is put back before anything is pictured.
const repainted = (page) =>
  page.evaluate(
    () =>
      new Promise((done) => {
        const root = document.documentElement.style;
        const was = root.backgroundColor;
        const frame = () => new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next)));
        root.backgroundColor = "rgb(1, 2, 3)";
        frame().then(() => {
          root.backgroundColor = was;
          frame().then(() => setTimeout(done, 150));
        });
      }),
  );
// Where two pictures of the same place differ: how many pixels, and
// the box round them, in the window's coordinates.
const differenceOf = (page, before, after) =>
  page.evaluate(
    async ([before, after]) => {
      const pixels = async (data) => {
        const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: "image/png" }));
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const pen = canvas.getContext("2d");
        pen.drawImage(bitmap, 0, 0);
        return pen.getImageData(0, 0, bitmap.width, bitmap.height);
      };
      const [a, b] = await Promise.all([pixels(before), pixels(after)]);
      if (a.width !== b.width || a.height !== b.height) return `the pictures are ${a.width}×${a.height} and ${b.width}×${b.height}`;
      let count = 0;
      let [left, top, right, bottom] = [a.width, a.height, -1, -1];
      for (let i = 0; i < a.data.length; i += 4) {
        if (a.data[i] === b.data[i] && a.data[i + 1] === b.data[i + 1] && a.data[i + 2] === b.data[i + 2] && a.data[i + 3] === b.data[i + 3]) continue;
        const [x, y] = [(i / 4) % a.width, Math.floor(i / 4 / a.width)];
        count += 1;
        [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
      }
      return count === 0 ? "the pictures are the same" : `${count} px differ, within x ${left}–${right}, y ${top}–${bottom}`;
    },
    [before, after],
  );
// What the sample shows, as a reader sees it: at rest; with the pointer
// on its button (a tooltip shows so); and with that button pressed (a
// popover, a dialog, a toast: each draws over the page once opened, and
// a popup's sample at rest is the button that opens it). The window is
// seen from one place each time, with the card's controls, its code and
// its Back to the example covered, so only the component differs. What
// draws over the page once pressed is told by what a screen reader
// names it too: an alert dialog and a dialog, or a menu by its title,
// can be drawn alike. A knob that shows only while the sample is used
// another way (SEE) gives that use as `how`, done as a press is, and
// what it answers (a file dialog's wishes) is part of what is seen.
const pictureOf = async (page, one, how = "rest") => {
  const sample = sampleOf(page, one);
  if (how === "rest") return (await sample.screenshot({ animations: "disabled" })).toString("base64");
  const own = typeof how === "function";
  const pressed = how !== "pointed";
  const button = sample.getByRole("button").first();
  if (!own && ((await button.count()) === 0 || !(await button.isVisible()))) return "";
  await sample.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await settled(page);
  // Seen before the press as after it: the pointer at the card's corner,
  // where nothing takes it (a sample's own corner can be its button's,
  // and a tooltip would show there).
  const rest = async () => {
    const corner = await cardOf(page, one).boundingBox();
    await page.mouse.move(corner.x + 2, corner.y + 2);
    await settled(page);
  };
  await rest();
  // The window above the card: what a press opened draws there too (a
  // toast at the top, a dialog's shade everywhere), and what it leaves,
  // while the sample may keep what the press did (a toggle stays on, a
  // page stays turned, a section stays open and moves what is under it).
  const above = async () => {
    const top = await topOf(cardOf(page, one));
    return top <= 0 ? "" : (await page.screenshot({ animations: "disabled", clip: { x: 0, y: 0, width: page.viewportSize().width, height: top } })).toString("base64");
  };
  // Pictured as the page draws it, not as an earlier paint left it.
  if (pressed) await repainted(page);
  const beforeAbove = pressed ? await above() : "";
  let answered = "";
  if (own) answered = (await how(page, sample)) ?? "";
  else {
    const box = await button.boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    if (pressed) await page.mouse.click(x, y);
    else await page.mouse.move(x, y);
  }
  // A tooltip waits for the pointer to rest (its delay) before it shows.
  await page.waitForTimeout(800);
  await settled(page);
  const card = cardOf(page, one);
  const mask = [controlsOf(card, one), codeOf(card), card.getByRole("button", { name: "Back to the example", exact: true })];
  const seen = [(await page.screenshot({ animations: "disabled", mask })).toString("base64"), answered, ...(pressed ? await namedOver(page) : [])].join("\n");
  await page.keyboard.press("Escape");
  // A toast stays its time whatever Escape does, and a knob can make
  // that time longer than any wait here, or for good: a reader closes
  // one with its own button.
  // Each once: a closed one stays to fade out before it goes, and the
  // last first, so the ones before it keep their places.
  if (pressed) {
    const closers = await page.getByRole("status").getByRole("button", { name: "Close", exact: true }).filter({ visible: true }).all();
    // A short toast can go by itself between the look and the press:
    // gone is what the press asks for, so only one still there fails.
    for (const closer of closers.reverse())
      await closer.click({ timeout: 2000 }).catch(async (error) => {
        if (await closer.isVisible()) throw error;
      });
    // What was pressed keeps the focus, and with it what it shows while
    // focused (a tooltip's note): the reader goes back to the code, as
    // the next knob would take them, with the page left where it is.
    await codeOf(cardOf(page, one)).evaluate((el) => el.focus({ preventScroll: true }));
    await settled(page);
  }
  await rest();
  // What a press opened is gone before the next look, and the window
  // above the card is drawn as it was before the press: one left over
  // would be in the next picture as a change of the knob's.
  if (pressed) {
    const gone = async () => (await drawnOver(page)) === 0 && (await above()) === beforeAbove;
    const back = await expect
      .poll(gone, { timeout: 10_000, intervals: [250] })
      .toBe(true)
      .then(
        () => true,
        () => false,
      );
    if (!back) {
      const afterAbove = await above();
      // Whether the difference is drawn by the page or kept from an
      // earlier paint: the window drawn afresh says which.
      await repainted(page);
      const afresh = await above();
      const where =
        beforeAbove === "" || afterAbove === ""
          ? "the card was at the window's top once"
          : `${await differenceOf(page, beforeAbove, afterAbove)}; drawn afresh, the window ${afresh === afterAbove ? "is as after the press" : afresh === beforeAbove ? "is as before the press" : `differs again (${await differenceOf(page, beforeAbove, afresh)} from before)`}`;
      for (const [name, picture] of [["before", beforeAbove], ["after", afterAbove]]) {
        // A card at the window's top has nothing above it to picture.
        if (picture === "") {
          await test.info().attach(`${one.id} above the card ${name} the press`, { body: "the card is at the window's top: nothing above it was pictured", contentType: "text/plain" });
          continue;
        }
        const path = test.info().outputPath(`${one.id}-above-${name}.png`);
        await writeFile(path, Buffer.from(picture, "base64"));
        await test.info().attach(`${one.id} above the card ${name} the press`, { path, contentType: "image/png" });
      }
      throw new Error(`${one.id}: 10 s after its press was closed, the overlay is not empty or the window above the card is not as it was before it (${where}); over the page then: ${await overPage(page)}`);
    }
  }
  return seen;
};

// How many things the overlay draws. Not whether the overlay itself is
// shown: an overlay holding only hidden items is visible, as Qt 6.12
// answers, and a Toaster keeps its stack of notices there, hidden while
// it has none.
const drawnOver = (page) => page.locator("[data-ljos-overlay] > *").filter({ visible: true }).count();

// What draws over the page, as a screen reader names it: what a press
// may have left open.
const namedOver = (page) =>
  page
    .locator('[role="status"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="tooltip"]')
    .filter({ visible: true })
    .evaluateAll((all) => all.map((el) => `${el.getAttribute("role")} ${JSON.stringify(el.getAttribute("aria-label") ?? el.textContent.trim().slice(0, 60))}`));
const overPage = async (page) => {
  const over = await namedOver(page);
  const shown = (await drawnOver(page)) > 0 ? "the overlay draws something" : "the overlay draws nothing";
  const focused = await page.evaluate(() => {
    const el = document.activeElement;
    return el === null || el === document.body ? "nothing" : `${el.getAttribute("role") ?? el.tagName.toLowerCase()} ${JSON.stringify(el.getAttribute("aria-label") ?? el.textContent.trim().slice(0, 40))}`;
  });
  return `${shown}; focus on ${focused}; ${over.length > 0 ? over.join(", ") : "nothing a screen reader names (the difference is in what the page draws)"}`;
};

// Whether the sample at rest differs from `rest` within `time` of being
// looked at. The time is the page's: a picture started in it is waited
// for, as one picture of a busy page (four tests side by side) can take
// longer than the time itself, and a deadline that ran out while the
// camera worked would say the page had not redrawn when it had.
async function redrawnWithin(page, one, rest, time) {
  const until = Date.now() + time;
  for (let wait = 100; ; wait = Math.min(wait * 2, 500)) {
    if ((await pictureOf(page, one)) !== rest) return true;
    if (Date.now() >= until) return false;
    await page.waitForTimeout(Math.min(wait, Math.max(0, until - Date.now())));
  }
}

// Whether the sample at rest moves: pictures a quarter second apart for
// as long as a breath (Status's 1.6 s), and any that differs from the
// first. One picture after a knob stops the motion cannot tell: the
// motion stops where it is, and the example's one picture can have been
// taken at that same phase (CI run 47612289956: Spinner's ring, which
// breathed then, stopped at the opacity the example was pictured at, and
// the two pictures were the same to the pixel).
async function moves(page, one) {
  const first = await pictureOf(page, one);
  const until = Date.now() + 1_600;
  while (Date.now() < until) {
    await page.waitForTimeout(250);
    if ((await pictureOf(page, one)) !== first) return true;
  }
  return false;
}

// A knob's control, by what it is: each knob's row holds one control of
// its kind shown, the others hidden.
// How a sample is seen, in the order it is looked at: a change most
// samples show at rest is not looked for under the pointer.
const HOWS = ["rest", "pointed", "pressed"];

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

// One knob changed by hand, as its control takes it: to `value` where
// one is given (a choice's value, a switch's state, how far along its
// track a number is dragged, a colour's or a text's words), else as
// below. Returns what the code then holds for it, or null where a
// choice has no other value to take.
async function change(page, card, knob, value) {
  // A part's knob (`Radio.mark`) is written in each of the part's
  // blocks, by its name there.
  const name = knob.name.replace(/^[A-Z]\w*\./, "");
  switch (knob.kind) {
    case "choice": {
      const control = controlOf(card, knob);
      const now = (await control.textContent()).trim();
      const values = knob.values ?? [];
      // The last other choice: the first after `base` is `neutral`, which
      // a light look draws as it draws `base`.
      const at = value === undefined ? values.findLastIndex((v) => v !== "" && v !== now) : values.indexOf(value);
      // A value SEE names that the knob does not have is a mistake in SEE,
      // never a knob with nothing else to be: it would leave the knob
      // unlooked at.
      if (at < 0 && value !== undefined) throw new Error(`${knob.name} has no choice ${JSON.stringify(value)}`);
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
      if (value === was) return `${name}: ${was}`;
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
      const [from, to] = value !== undefined ? [value > 0.5 ? 0.3 : 0.7, value] : was - min > (max - min) / 2 ? [0.7, 0.3] : [0.3, 0.7];
      const y = box.y + box.height / 2;
      // A pixel in from either end, where the track still takes the pointer.
      const along = (part) => box.x + Math.min(Math.max(box.width * part, 1), box.width - 1);
      await page.mouse.move(along(from), y);
      await page.mouse.down();
      await page.mouse.move(along(to), y, { steps: 6 });
      await page.mouse.up();
      return `${name}: `;
    }
    case "color": {
      const control = controlOf(card, knob);
      const next = value ?? ((await control.inputValue()).toLowerCase() === "#d1307a" ? "#2a7fd4" : "#d1307a");
      await pressOn(page, control);
      await control.fill(next);
      return `${name}: "${next}"`;
    }
    case "text": {
      const control = controlOf(card, knob);
      await pressOn(page, control);
      await control.fill(value ?? "Changed by hand");
      return value ?? "Changed by hand";
    }
  }
  // Only SEE's `with` reaches a knob no control is made for.
  throw new Error(`${knob.name} is a ${knob.kind} knob, which has no control to change it`);
}

// The knobs whose change a reader cannot see in the sample, even by
// using it as SEE does (hal-c2/ljos-web#270), each for the reason above
// it. One that starts to show is struck from here; one that stops
// showing fails the test. A knob is never both here and in SEE.
const STILL = new Set([
  // Roll moves only while its text changes, and nothing on the card
  // changes the example's text: duration is how long a change takes.
  "roll duration",
  // Muted is a quote's source's colour, and a source is a caption, which
  // a tile drawing the example at 0.8 puts under 11 px, so the example
  // names none.
  "typography muted",
]);

// A picture the page has without the network: a test is offline, and a
// knob that takes a picture's address shows what it does once one loads.
const PICTURE = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="#2a7fd4"/><circle cx="160" cy="100" r="60" fill="#d1307a"/></svg>').toString("base64")}`;

// Uses of a sample, as a reader goes about it, for SEE.
const FIELD = 'input, textarea, [contenteditable="true"]';
// Words a use typed into a field, reached as the use reached it, and
// the field given back what it held. A field keeps what is typed into
// it, and the knob's change does not make the sample afresh: without
// this the use after the change would start from the first use's words,
// and a field the change made read-only would show them as its own.
const typing = (reach, words, replace) => {
  let was = "";
  const how = async (page, sample) => {
    const field = sample.locator(FIELD).first();
    was = await field.evaluate((el) => ("value" in el ? el.value : el.textContent));
    await reach(page, field);
    if (replace) await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type(words);
  };
  how.undo = async (page, sample) => {
    await reach(page, sample.locator(FIELD).first());
    await page.keyboard.press("ControlOrMeta+A");
    // A box a letter (a one-time code's) takes them back one at a time.
    for (let i = 0; i <= words.length; i++) await page.keyboard.press("Backspace");
    if (was !== "") await page.keyboard.type(was);
  };
  return how;
};
// Words typed into its first field, over what it held.
const typed = (words) => typing((page, field) => field.click(), words, true);
// Words typed into its first field where it is drawn over: a press on
// where the field is, as a reader's lands on the boxes drawn on it.
const typedOver = (words) =>
  typing(
    async (page, field) => {
      const box = await field.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    },
    words,
    false,
  );
// Keys pressed with its first field focused.
const keyed = (...keys) => async (page, sample) => {
  await sample.locator('input, textarea, [contenteditable="true"]').first().click();
  for (const key of keys) await page.keyboard.press(key);
};
// Its first button pressed, and then what is opened used: keys pressed,
// words typed, or the pointer on what `point` finds.
const opened =
  ({ keys = [], words = "", point } = {}) =>
  async (page, sample) => {
    await sample.getByRole("button").first().click();
    await page.waitForTimeout(400);
    for (const key of keys) await page.keyboard.press(key);
    if (words !== "") await page.keyboard.type(words);
    if (point !== undefined) await point(page, sample).hover();
  };
// The pointer on what `on` finds in it, or on its middle.
const pointed = (on) => async (page, sample) => {
  if (on !== undefined) return void (await on(sample).hover());
  const box = await sample.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
};
// A press on what `on` finds in it, at `along` of its width.
const pressedOn =
  (on, along = 0.5) =>
  async (page, sample) => {
    const box = await on(sample).boundingBox();
    await page.mouse.click(box.x + box.width * along, box.y + box.height / 2);
  };

// How many times the word a sample shows turns within `time`, by the
// page's clock: the word drawn most opaque, looked at every 40 ms (a
// word fading out under reduced motion is still in the page).
const turnsOf = (sample, time) =>
  sample.evaluate(
    (el, time) =>
      new Promise((done) => {
        const shown = () => {
          let best = null;
          let most = 0;
          for (const leaf of el.querySelectorAll("*")) {
            if (leaf.children.length > 0 || leaf.textContent.trim() === "" || leaf.getClientRects().length === 0) continue;
            let opacity = 1;
            for (let at = leaf; at !== null && at !== el.parentElement; at = at.parentElement) opacity *= Number(getComputedStyle(at).opacity);
            if (opacity > most) [best, most] = [leaf.textContent.trim(), opacity];
          }
          return best;
        };
        let last = shown();
        let turns = 0;
        const timer = setInterval(() => {
          const now = shown();
          if (now !== null && now !== last) [last, turns] = [now, turns + 1];
        }, 40);
        setTimeout(() => {
          clearInterval(timer);
          done(turns);
        }, time);
      }),
    time,
  );

// The degrees a sample's mark turns at a step, with motion as a reader
// who did not ask for less of it has it: every angle it stands at within
// a second and a half, and the least between two of them, so a page too
// busy to show one of the steps answers the same. 0 where it stands.
const stepOf = async (page, sample) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  try {
    return await sample.evaluate(
      (el) =>
        new Promise((done) => {
          const angles = new Set();
          const look = () => {
            for (const at of el.querySelectorAll("*")) {
              const { a, b } = new DOMMatrixReadOnly(getComputedStyle(at).transform);
              if (Math.abs(b) > 1e-6 || a < 0) angles.add(Math.round((Math.atan2(b, a) * 180) / Math.PI));
            }
          };
          const timer = setInterval(look, 40);
          setTimeout(() => {
            clearInterval(timer);
            const all = [...angles].sort((a, b) => a - b);
            done(all.length < 2 ? 0 : Math.min(...all.slice(1).map((angle, i) => angle - all[i])));
          }, 1_500);
        }),
    );
  } finally {
    await page.emulateMedia({ reducedMotion: "reduce" });
  }
};

// Knobs whose change shows only with the sample set up or used as a
// reader would to see it (hal-c2/ljos-web#270). Each may say
// - `with`: other knobs set first, as [name, value] (see change), the
//   way the sample shows this one: a picture to show a figure's corners;
// - `to`: the value this knob is changed to, where the usual one does
//   not differ as a reader sees it: a number's place along its track
//   (0 its least), a choice, an address;
// - `how`: what is done to the sample before it is pictured (a field
//   typed into, a list opened, a row pressed), done before the change and
//   after it;
// - `told`: what `how` answers is all that is looked at, where a
//   picture of the moment it ends would differ by when it is taken;
// - `motion`: whether it moves is what is looked at, with motion as a
//   reader who did not ask for less of it has it.
// The sample before the change is the one set up so, not the example.
const SEE = {
  "avatar source": { to: PICTURE },
  "carousel interval": { to: 0.1, motion: true },
  "chat-bubble maximumBubbleWidth": { to: 0 },
  "combobox boxRadius": { how: keyed("ArrowDown") },
  "combobox empty": { how: typed("zz") },
  // Long words reach the padding, where the field stops drawing them.
  "combobox rightPadding": { how: typed("Svelte, SolidJS and every framework after them") },
  // An option's value: words that are none pick nothing, as the example.
  "combobox value": { to: "svelte" },
  "command-palette empty": { how: opened({ words: "zz" }) },
  "date-picker hoverGround": { how: opened({ point: (page) => page.locator("[data-ljos-overlay]").getByRole("button", { name: "Next month", exact: true }).first() }) },
  // Pressed outside, an alert stays open and a dialog closes.
  "dialog alert": {
    how: async (page, sample) => {
      await sample.getByRole("button").first().click();
      await page.waitForTimeout(400);
      await page.mouse.click(4, page.viewportSize().height - 4);
    },
  },
  "dropdown-menu DropdownItem.litGround": { how: opened({ keys: ["ArrowDown"] }) },
  "dropdown-menu DropdownItem.radius": { how: opened({ keys: ["ArrowDown"] }) },
  // A file dialog is the system's: what it is asked for is what is seen.
  "file-input multiple": {
    how: async (page, sample) => {
      await page.evaluate(() => {
        window.asked = "";
        window.showOpenFilePicker = async (options) => {
          window.asked = `one file or more: ${options?.multiple === true}`;
          throw new DOMException("The reader closed it", "AbortError");
        };
      });
      await sample.getByRole("button").first().click();
      await page.waitForTimeout(200);
      return page.evaluate(() => window.asked);
    },
  },
  // Under its breakpoint the window's 360 is wide.
  "footer breakpoint": { to: 0 },
  // With a figure, which stands beside the words where the window is
  // wide and under them where it is not.
  "hero breakpoint": { to: 0, with: [["figure", PICTURE]] },
  "hero figureAlt": { with: [["figure", PICTURE]] },
  "hero figureRadius": { with: [["figure", PICTURE]] },
  "hero figureSide": { with: [["figure", PICTURE], ["breakpoint", 0]] },
  "hero shade": { with: [["backdrop", PICTURE]] },
  "hero spacing": { with: [["figure", PICTURE]] },
  // Hidden as it is typed: the last choice, PasswordEchoOnEdit, shows
  // the words while they are typed, which is when they are pictured.
  "input echoMode": { to: "TextInput.Password", how: typed("hunter2") },
  "input readOnly": { how: typed("hunter2") },
  "input-group color": { how: typed("42") },
  // A choice other than the example's that draws otherwise: "xl" is drawn
  // as "md".
  "item size": { to: "sm" },
  "menubar MenubarMenu.radius": { how: pointed((sample) => sample.getByRole("menuitem").first()) },
  "navigation-menu NavigationLink.radius": { how: opened({ point: (page, sample) => sample.or(page.locator("[data-ljos-overlay]")).getByRole("link", { name: "Introduction", exact: true }).first() }) },
  "otp-input color": { how: typedOver("123456") },
  "otp-input ink": { how: typedOver("123456") },
  "otp-input letters": { how: typedOver("ab12cd") },
  "otp-input secret": { how: typedOver("123456") },
  // A bar or track is rounded whole at any radius over half its thickness.
  "progress radius": { to: 0 },
  // The picked star pressed again, and the pointer taken off the stars,
  // which while it is on them show the rating it would give.
  "rating clearable": {
    how: async (page, sample) => {
      await pressedOn((sample) => sample.getByRole("slider").first(), 0.5)(page, sample);
      const box = await sample.boundingBox();
      await page.mouse.move(box.x + 2, box.y + 2);
    },
  },
  "scroll-area ink": { how: pointed() },
  "scroll-area thickness": { how: pointed() },
  "sidebar rail": { with: [["expanded", false]] },
  "skeleton running": { motion: true },
  // As a progress bar's radius.
  "slider radius": { to: 0 },
  // Pressed, as a reader gives it the keys (the page's focus alone does
  // not), and stepped twice.
  "slider stepSize": {
    how: async (page, sample) => {
      await pressedOn((sample) => sample.getByRole("slider").first(), 0.4)(page, sample);
      for (const key of ["ArrowRight", "ArrowRight"]) await page.keyboard.press(key);
    },
  },
  // The ring stands still under reduced motion, as these tests read the
  // page: whether it turns, and how far at each step, show without it.
  "spinner running": { motion: true },
  "spinner steps": { told: true, how: async (page, sample) => `the ring turns ${await stepOf(page, sample)}° a step` },
  // Three cards front the same one at 0, 3, 6 and 9.
  "stack front": { to: 0.15 },
  // The list scrolled to its last row, under the header. Not the wheel:
  // the table's edge is drawn over the list, and on the web a wheel over
  // an item that takes none goes to the page rather than to the list
  // under it. Not End either: a press on a row takes no focus, as in Qt,
  // so End scrolls whatever kept it, the knob that was just turned.
  "table pinned": {
    how: async (page, sample) => {
      await sample.getByRole("row", { name: "photo.jpg", exact: true }).evaluate((row) => {
        const list = row.closest("qq-flick");
        list.scrollTop = list.scrollHeight;
      });
      await page.waitForTimeout(300);
    },
  },
  "table selection": { how: pressedOn((sample) => sample.getByRole("row", { name: "photo.jpg", exact: true })) },
  "tabs line": { with: [["variant", "border"]] },
  "text-rotate running": { motion: true },
  // How many times the word turns in three seconds, by the page's clock:
  // a picture at one moment shows one word or another by when it is
  // taken, which a busy page decides.
  "text-rotate interval": { to: 0, told: true, how: async (page, sample) => `the word turned ${(await turnsOf(sample, 3_000)) >= 4 ? "four times or more" : "fewer than four times"} in 3 s` },
  // A toast shown, and looked at a while after: the example's stays 4 s,
  // and one of under a second (0.07 of the track, 0 being one that
  // stays until closed) is gone by then.
  "toast duration": {
    to: 0.07,
    how: async (page, sample) => {
      await sample.getByRole("button").first().click();
      await page.waitForTimeout(1_000);
    },
  },
  // The hot key the reader set, pressed with a toast shown: the keyboard
  // goes to the notice, which is what a screen reader then reads.
  "toast hotkey": {
    to: "F8",
    how: async (page, sample) => {
      await sample.getByRole("button").first().click();
      await page.waitForTimeout(400);
      await page.keyboard.press("F8");
      await page.waitForTimeout(200);
      return page.evaluate(() => `focus on ${document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.localName}`);
    },
  },
  // Three toasts raised: the example shows three at once, one at most
  // shows the newest.
  "toast limit": {
    to: 0,
    how: async (page, sample) => {
      for (let i = 0; i < 3; i++) {
        await sample.getByRole("button").first().click();
        await page.waitForTimeout(150);
      }
    },
  },
  "textarea color": { how: typed("Bring the slides") },
  "textarea ink": { how: typed("Bring the slides") },
  // One word: a space typed where nothing is taken scrolls the page.
  "textarea readOnly": { how: typed("Slides") },
  "theme-controller color": { how: pressedOn((sample) => sample.getByRole("combobox").first()) },
  "theme-controller systemText": { how: pressedOn((sample) => sample.getByRole("combobox").first()) },
};

// The knob of a card by its name, as `change` takes it.
const knobOf = (one, name) => ({ ...one.knobs.find((knob) => knob.name === name), one });

// What a reader sees of a sample as SEE says to look at it: what a
// screen reader says of it and its picture, or whether it moves.
async function seenAs(page, one, see) {
  await sampleOf(page, one).scrollIntoViewIfNeeded();
  await settled(page);
  if (see.motion) {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    try {
      return (await moves(page, one)) ? "moves" : "still";
    } finally {
      await page.emulateMedia({ reducedMotion: "reduce" });
    }
  }
  if (see.told) return String(await see.how(page, sampleOf(page, one)));
  const picture = await pictureOf(page, one, see.how ?? "rest");
  // What a screen reader says of it once it is used, as its picture is:
  // said before the use, a field's words would differ from the use
  // after the change by the words typed, whatever the knob does.
  const said = await sampleOf(page, one).ariaSnapshot();
  if (see.how?.undo !== undefined) {
    await see.how.undo(page, sampleOf(page, one));
    // The reader goes back to the code, as after any use (see pictureOf).
    await codeOf(cardOf(page, one)).evaluate((el) => el.focus({ preventScroll: true }));
    await settled(page);
  }
  return `${said}\n${picture}`;
}

// Knobs that start or stop a sample's motion, told by whether it moves
// rather than by one picture of it (see moves). Status's example pulses,
// which under reduced motion, as these tests read the page, is its dot
// breathing: pulse: false stops it at full opacity, the top of each
// breath, where the example's one picture can have been taken.
const MOTION = new Set(["status pulse"]);

test.describe.configure({ mode: "parallel", timeout: 900_000 });
// A control a reader cannot reach is said as such, not waited on until the
// test runs out of time.
test.use({ actionTimeout: 15_000 });
// A failure's trace keeps the actions' times and the page's console, but
// no copy of the page at each action: with every card made the page is
// over a hundred thousand elements, and copying them took half a second
// an action, as long as the action itself (a run of every card took two
// hours on CI).
test.use({ trace: { mode: "retain-on-failure", snapshots: false } });

// Every card, a few cards a test so the tests run side by side. Two
// cards a test: each knob is changed, pictured three ways and taken back,
// and four cards (Menu to NavigationMenu, Dock to Carousel) ran to 14.3
// and 14.1 of a test's 15 minutes on CI. In light only: a control
// changes its component and its code the same way in either scheme,
// and what dark draws is held by components.spec.js (every card made
// at a phone's width in dark, each sample on its own ground) and by the
// look's test below. The dark run of the first six cards repeated the
// light one's checks, 2.3 minutes of the nightly suite.
const CHUNK = 2;
const runs = [];
for (let at = 0; at < sampled.length; at += CHUNK) runs.push(["light", sampled.slice(at, at + CHUNK)]);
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
        await test.step(one.id, async () => {
          const card = await reveal(page, one);
          const code = codeOf(card);
          // The editor writes out only the lines near the window: the example
          // is read with the code in view, as Back to the example reads it,
          // or a long one's last lines are missing from it.
          await code.evaluate((el) => el.scrollIntoView({ block: "nearest" }));
          await settled(page);
          const exampleCode = await code.textContent();
          await sampleOf(page, one).scrollIntoViewIfNeeded();
          await settled(page);
          // The example as a reader sees it, at rest, pointed at and pressed.
          const example = {};
          for (const how of HOWS) example[how] = await pictureOf(page, one, how);
          if (one.knobs.some((knob) => MOTION.has(`${one.id} ${knob.name}`))) example.moves = await moves(page, one);
          // What a screen reader says of it: a knob that names the component
          // changes that, not its picture.
          const said = await sampleOf(page, one).ariaSnapshot();
          const back = card.getByRole("button", { name: "Back to the example", exact: true });
          for (const knob of await controlledIn(card, one)) {
            // A step each, so a run cut off names the card and the control it was on.
            await test.step(`${one.id}: ${knob.name}`, async () => {
              const control = controlOf(card, knob);
              const see = SEE[`${one.id} ${knob.name}`];
              let at;
              let written;
              let before;
              try {
                // Set up as SEE says, and seen so before the change.
                if (see !== undefined) {
                  for (const [name, value] of see.with ?? []) {
                    const first = await change(page, card, knobOf(one, name), value);
                    await expect.poll(() => code.textContent(), { message: `${one.id} ${name} written first`, timeout: 10_000 }).toContain(first);
                    await page.keyboard.press("Escape");
                  }
                  // A picture set first is loaded before it is looked at.
                  if ((see.with ?? []).length > 0) await page.waitForTimeout(500);
                  before = await seenAs(page, one, see);
                }
                await control.scrollIntoViewIfNeeded();
                await settled(page);
                at = await topOf(control);
                written = await change(page, card, knob, see?.to);
              } catch (error) {
                unusable.push(`${one.id} ${knob.name}: ${error.message.split("\n")[0]}`);
                return;
              }
              if (written === null) return;
              await expect.poll(() => code.textContent(), { message: `${one.id} ${knob.name} written`, timeout: 10_000 }).toContain(written).catch(() => unwritten.push(`${one.id} ${knob.name}: no \`${written}\``));
              await page.keyboard.press("Escape");
              await settled(page);
              const now = await topOf(control);
              if (Math.abs(now - at) > 1) moved.push(`${one.id} ${knob.name}: ${at} → ${now}`);
              // This knob redrew the sample: at rest, or else pointed at, or
              // else pressed, it is not the example. A knob in STILL is not
              // looked at: nothing is asked of its picture, and looking took
              // a seventh of this file's time (#294), the most of it waiting
              // out the whole moment and both presses of a knob that shows
              // nothing.
              if (see !== undefined) {
                // A redraw can follow the code by a frame or a loaded
                // picture: a picture at rest is given a moment to differ.
                await page.waitForTimeout(300);
                let after = await seenAs(page, one, see);
                for (const until = Date.now() + 2_000; after === before && see.how === undefined && !see.motion && Date.now() < until; ) {
                  await page.waitForTimeout(250);
                  after = await seenAs(page, one, see);
                }
                if (after === before) unchanged.push(`${one.id} ${knob.name}, seen as SEE says`);
              } else if (MOTION.has(`${one.id} ${knob.name}`)) {
                await sampleOf(page, one).scrollIntoViewIfNeeded();
                await settled(page);
                if ((await moves(page, one)) === example.moves) unchanged.push(`${one.id} ${knob.name}: ${example.moves ? "moves" : "still"} as the example is`);
              } else if (!STILL.has(`${one.id} ${knob.name}`)) {
                await sampleOf(page, one).scrollIntoViewIfNeeded();
                await settled(page);
                // A redraw can follow the code by a frame or a loaded picture: the
                // rest picture is given a moment to differ before it is pressed.
                let redrawn = (await sampleOf(page, one).ariaSnapshot()) !== said;
                if (!redrawn) redrawn = await redrawnWithin(page, one, example.rest, 2_000);
                for (const how of HOWS.slice(1)) if (!redrawn && (redrawn = (await pictureOf(page, one, how)) !== example[how])) break;
                if (!redrawn) unchanged.push(`${one.id} ${knob.name}`);
              }
              await back.scrollIntoViewIfNeeded();
              await settled(page);
              // The button goes once the code is the example again: where the
              // reader is, is where the card's code stands.
              const from = await topOf(code);
              await back.click();
              await expect.poll(async () => bare(await code.textContent()), { message: `${one.id} back to its example`, timeout: 10_000 }).toBe(bare(exampleCode)).catch(async (error) => {
                const holds = await code.textContent().catch((why) => `unread: ${why.message.split("\n")[0]}`);
                unreset.push(`${one.id} after ${knob.name}: ${error.message.split("\n").find((line) => /Error|Received|resolved|elements/.test(line)) ?? error.message.split("\n")[0]} | the code then: ${JSON.stringify(holds.slice(-160))}`);
              });
              await settled(page);
              const after = await topOf(code);
              if (Math.abs(after - from) > 1) moved.push(`${one.id} Back to the example after ${knob.name}: ${from} → ${after}`);
            });
          }
        });
      }
      expect(unusable, "controls a reader cannot use").toEqual([]);
      expect(moved, "controls the page scrolled away from").toEqual([]);
      expect(unwritten, "changes the code does not hold").toEqual([]);
      expect(unreset, "cards Back to the example left changed").toEqual([]);
      expect(unchanged, "controls that left the component as it was").toEqual([]);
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
