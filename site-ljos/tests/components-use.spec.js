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
// its Back to the example covered, so only the component differs.
const pictureOf = async (page, one, how = "rest") => {
  const sample = sampleOf(page, one);
  if (how === "rest") return (await sample.screenshot({ animations: "disabled" })).toString("base64");
  const button = sample.getByRole("button").first();
  if ((await button.count()) === 0 || !(await button.isVisible())) return "";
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
  if (how === "pressed") await repainted(page);
  const beforeAbove = how === "pressed" ? await above() : "";
  const box = await button.boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  if (how === "pressed") await page.mouse.click(x, y);
  else await page.mouse.move(x, y);
  // A tooltip waits for the pointer to rest (its delay) before it shows.
  await page.waitForTimeout(800);
  await settled(page);
  const card = cardOf(page, one);
  const mask = [controlsOf(card, one), codeOf(card), card.getByRole("button", { name: "Back to the example", exact: true })];
  const seen = (await page.screenshot({ animations: "disabled", mask })).toString("base64");
  await page.keyboard.press("Escape");
  // A toast stays its time whatever Escape does, and a knob can make
  // that time longer than any wait here, or for good: a reader closes
  // one with its own button.
  // Each once: a closed one stays to fade out before it goes, and the
  // last first, so the ones before it keep their places.
  if (how === "pressed") {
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
  if (how === "pressed") {
    const gone = async () => (await page.locator("[data-ljos-overlay]").filter({ visible: true }).count()) === 0 && (await above()) === beforeAbove;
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

// What draws over the page, as a screen reader names it: what a press
// may have left open.
const overPage = async (page) => {
  const over = await page
    .locator('[role="status"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="tooltip"]')
    .filter({ visible: true })
    .evaluateAll((all) => all.map((el) => `${el.getAttribute("role")} ${JSON.stringify(el.getAttribute("aria-label") ?? el.textContent.trim().slice(0, 60))}`));
  const shown = (await page.locator("[data-ljos-overlay]").filter({ visible: true }).count()) > 0 ? "the overlay is shown" : "the overlay is empty";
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
// longer than a breath (Spinner's 1.4 s), and any that differs from the
// first. One picture after a knob stops the motion cannot tell: the
// motion stops where it is, and the example's one picture can have been
// taken at that same phase (CI run 47612289956: Spinner's ring breathed
// down and back, stopped at the opacity the example was pictured at, and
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
      // The last other choice: the first after `base` is `neutral`, which
      // a light look draws as it draws `base`.
      const at = values.findLastIndex((v) => v !== "" && v !== now);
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

// The knobs whose change the sample does not show (hal-c2/ljos-web#270),
// each for the reason above it. One that starts to show is struck from
// here; one that stops showing fails the test.
const STILL = new Set([
  // What an empty field, an unticked box or a resting control draws: the
  // example is filled, ticked or at rest, and a picture does not focus it.
  "checkbox ground",
  "checkbox hint",
  "combobox empty",
  "combobox value",
  "command-palette empty",
  "input echoMode",
  "input readOnly",
  "input-group color",
  "otp-input color",
  "otp-input ink",
  "otp-input letters",
  "otp-input secret",
  "select placeholder",
  "switch ground",
  "switch hint",
  // The thumb is drawn while the switch is off; the example is on, for
  // its mark.
  "switch thumb",
  "textarea color",
  "textarea ink",
  "textarea readOnly",
  // What only a press or a key does: a rating cleared by a second press,
  // a slider's step, a file dialog's mode, what a click on a table's row
  // selects (the example's selected row is drawn so in every mode).
  "file-input multiple",
  "rating clearable",
  "slider stepSize",
  "table selection",
  // What is inside a popup the example leaves closed: a combo box's list
  // (its corners), a dialog (`alert` changes what closes it), a menu, a
  // menu bar's or a navigation menu's panel, a sheet (its description,
  // which the example has none of), a select's list.
  "combobox boxRadius",
  "dialog alert",
  "dropdown-menu DropdownItem.litGround",
  "dropdown-menu DropdownItem.radius",
  "dropdown-menu title",
  "menubar MenubarMenu.radius",
  "navigation-menu NavigationLink.radius",
  "sheet faint",
  "theme-controller systemText",
  // A ghost Select, as the example is, draws neither border nor ground
  // at rest, and its colour only on the ring it has focused or open.
  "theme-controller color",
  // Motion that reduced motion stops, and times a still picture cannot
  // catch.
  "carousel interval",
  "chat-bubble entering",
  "roll duration",
  "skeleton circle",
  "skeleton radius",
  "skeleton running",
  "status pulse",
  "toast duration",
  "toast hotkey",
  // Its words turn on a timer whatever is set: a picture after either
  // shows another word or the same one by when it is taken, which a
  // page that keeps up decides one way and a busy one the other.
  "text-rotate interval",
  "text-rotate running",
  // The example picks no date: pattern writes the picked one, and the
  // chosen colours paint the picked day. Some runs saw them change from
  // something other than the knob (#293).
  "date-picker chosenGround",
  "date-picker chosenInk",
  "date-picker pattern",
  // The example's notices take only their title (its Toast has no
  // noticeText, so the line under the title is not there), and faint
  // is that line's ink. It was seen to change only while a toast left
  // the page drawn a shade off where it had been (#293).
  "toast Toast.faint",
  // The example shows fewer toasts than any limit.
  "toast limit",
  // What the example has none of, or too little of to show: a badge's
  // line is drawn only outlined or dashed; a wide button fills only in a
  // layout; a carousel's slides cover its ground and its corners; the
  // message is narrower than a bubble's least width; the combo box's text
  // is too short to reach its padding; Kbd shows its keys, which the
  // example sets, over its text; a hero has no figure, no backdrop and a
  // width under its breakpoint; a footer is as narrow; a sidebar is open
  // (its rail is the closed one's) with one menu (spacing is between
  // menus); a slider's track is rounded whole at a radius of 3; a stack of
  // three cards fronts the same one at 0, 3, 6 and 9; a table's rows all
  // fit, so its header is not pinned over any; a box tab has no line; the
  // quote names no source, whose colour muted is (a source is a caption,
  // which a tile drawing the example at 0.8 puts under 11 px).
  "badge line",
  "button wide",
  "carousel ground",
  "carousel radius",
  "chat-bubble maximumBubbleWidth",
  "combobox rightPadding",
  "footer breakpoint",
  "hero breakpoint",
  "hero figureAlt",
  "hero figureRadius",
  "hero figureSide",
  "hero padding",
  "hero shade",
  "hero spacing",
  "kbd text",
  "sidebar rail",
  "sidebar spacing",
  "slider radius",
  "stack front",
  "table pinned",
  "tabs line",
  "typography muted",
  // The example draws its radios with a delegate of its own, and whether
  // a part's knob reaches the radios a delegate makes is not looked at
  // yet.
  "radio-group Radio.mark",
  // Scroll bars show while pointed at, after the picture is taken.
  "scroll-area ink",
  "scroll-area thickness",
  // A test is offline, so the picture never loads and the initials stay:
  // what setting a source changes is a few pixels of the avatar's
  // anti-aliased corners, which a reader does not see.
  "avatar source",
  // A row tells only "sm" apart (its padding and its type), and the size
  // a change takes is the last other choice, "xl", which it draws as the
  // example's "md". Its press seemed to differ only by the edge a paint
  // before it left behind, which a picture of the window drawn afresh
  // does not keep.
  "item size",
]);

// Knobs that start or stop a sample's motion, told by whether it moves
// rather than by one picture of it (see moves). Under reduced motion,
// as these tests read the page, Spinner's ring breathes instead of
// turning, and running: false holds it at whatever opacity it had.
const MOTION = new Set(["spinner running"]);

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
              let at;
              let written;
              try {
                await control.scrollIntoViewIfNeeded();
                await settled(page);
                at = await topOf(control);
                written = await change(page, card, knob);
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
              if (MOTION.has(`${one.id} ${knob.name}`)) {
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
