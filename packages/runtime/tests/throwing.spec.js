// What a program throws where QML runs its JavaScript: it is told of, the
// property keeps what it had, and the rest of the page goes on (#564).
//
// The tables are what Qt 6.11.2 shows for the same scene, but where a line
// says otherwise.
import { expect } from "@playwright/test";
import { open, test } from "./open.js";

test.use({ told: [/no such luck/] });

// Each binding: made whole, broken, mended; then made broken, and mended.
const BINDINGS = {
  ownX: [7, 7, 7, 0, 7],
  // An item made without a width of its own has its Loader's, and keeps it.
  ownWidth: [100, 100, 100, 100, 100],
  ownVar: ["held", "held", "held", undefined, "held"],
  textOf: ["word", "word", "word", "", "word"],
  fontOf: [20, 20, 20, 12, 20],
  colorOf: ["#ff0000", "#ff0000", "#ff0000", "#ffffff", "#ff0000"],
  gradientOf: ["#ff0000", "#ff0000", "#ff0000", "#000000", "#ff0000"],
  visibleOf: [false, false, false, true, false],
  opacityOf: [0.5, 0.5, 0.5, 1, 0.5],
  zOf: [3, 3, 3, 0, 3],
  scaleOf: [2, 2, 2, 1, 2],
  parentOf: [true, true, true, false, true],
  fillOf: [100, 100, 100, 0, 100],
  marginOf: [9, 9, 9, 0, 9],
  transformOf: [4, 4, 4, 0, 4],
  spacingOf: [20, 20, 20, 10, 20],
  layoutOf: [40, 40, 40, 10, 40],
  contentOf: [400, 400, 400, -1, 400],
  areaOf: [false, false, false, true, false],
  aliasOf: [11, 11, 11, 0, 11],
  repeaterModel: [3, 3, 3, 0, 3],
  // The web counts a model's rows where there is no delegate; Qt says 0.
  repeaterDelegate: [2, 2, 2, 2, 2],
  repeaterRow: [12, 12, 12, 0, 12],
  listModel: [3, 3, 3, 0, 3],
  listDelegate: [2, 2, 2, 2, 2],
  listRow: [24, 24, 24, 0, 24],
  gridModel: [3, 3, 3, 0, 3],
  objectsModel: [3, 3, 3, 1, 3],
  elementOf: [2, 2, 2, 0, 2],
  loaderActive: [true, true, true, true, true],
  loaderComponent: [true, true, true, false, true],
  // A Loader without a source has `undefined` on the web, "" in Qt.
  loaderSource: ["", "", "", "undefined", ""],
  imageSource: ["", "", "", "", ""],
  connectionsTarget: [true, true, true, false, true],
  bindingValue: [6, 6, 6, 1, 6],
  // `when` is true until it is given, as in Ljós; Qt waits for it.
  bindingWhen: [6, 6, 6, 6, 6],
  stateWhen: [6, 6, 6, 1, 6],
  stateValue: [6, 6, 6, 1, 6],
  stateName: [6, 6, 6, 1, 6],
  timerInterval: [50, 50, 50, 1000, 50],
  // `to` is nothing until it is given, as in Ljós; 0 in Qt.
  animationTo: [5, 5, 5, undefined, 5],
  animationRunning: [true, true, true, false, true],
  behaviorEnabled: [false, false, false, true, false],
  assigned: [8, 8, 8, 1, 8],
  created: [8, 8, 8, 5, 8],
  stateExplicit: [6, 6, 6, 1, 1],
  // Mended, it moves, as in Ljós; Qt leaves it where it was.
  stateMoved: [6, 6, 6, 1, 6],
  stateAnchored: [100, 100, 100, 1, 100],
  columnWidths: [33, 8, 33, 8, 33],
  // Nothing, as in Ljós; Qt shows the error in the box.
  spunText: ["v1", "", "v3", "", "v2"],
  checkedNext: [2, 0, 2, 0, 2],
  filtered: [2, 0, 2, 0, 2],
  sorted: [3, 1, 3, 1, 3],
  // A column's roles are learnt from the first row, once: broken then, it
  // has none. Qt has the value again once mended.
  columnGiven: ["cell", "undefined", "cell", "undefined", "undefined"],
};

// Each handler, and how often it is heard, throwing every time.
const HANDLERS = {
  completed: 1,
  completedInside: 2,
  changed: 3,
  changedOther: 2,
  connected: 2,
  later: 3,
  ticked: 3,
  scripted: 3,
  painted: 3,
  rowsAdded: 3,
  rowsCompleted: 3,
  loaded: 3,
  ended: 1,
  loadedAtFirst: 3,
  stacked: 3,
  stated: 1,
  stateScript: 1,
  stateHeard: 2,
  framed: 6,
};

// Counts what the page tells of, as a warning or as an error it reports.
function telling(page) {
  const told = { count: 0 };
  page.on("console", (message) => (told.count += /no such luck/.test(message.text())));
  page.on("pageerror", () => told.count++);
  return told;
}

// Runs `act` in the page and waits for what comes of it to be drawn.
async function run(page, act, given) {
  const value = await page.evaluate(act, given);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 20))));
  return value;
}

const look = () => window.scene.look();

test("a binding that throws is told of, and the page goes on", async ({ page }) => {
  test.setTimeout(120_000);
  const told = telling(page);
  await open(page, "throwing");
  const shown = {};
  const silent = [];
  for (const name of Object.keys(BINDINGS)) {
    const said = (shown[name] = []);
    for (const [made, broken] of [
      [true, false],
      [false, true],
      [false, false],
      [true, true],
      [false, false],
    ]) {
      const before = told.count;
      await run(
        page,
        ({ name, made, broken }) => {
          if (made) window.scene.show("");
          window.scene.broken = broken;
          if (made) window.scene.show(name);
        },
        { name, made, broken },
      );
      said.push(await run(page, look));
      if (told.count > before !== broken) silent.push(`${name}: told ${told.count - before} times, broken: ${broken}`);
    }
  }
  expect(shown).toEqual(BINDINGS);
  // Worked out once, as the state is entered.
  expect(silent).toEqual(["stateExplicit: told 0 times, broken: true"]);
  expect(await run(page, () => Object.keys(window.scene.bindings))).toEqual(Object.keys(BINDINGS));
});

test("a handler that throws is told of, and the page goes on", async ({ page }) => {
  const told = telling(page);
  await open(page, "throwing");
  await run(page, () => void (window.scene.broken = true));
  const heard = {};
  const silent = [];
  for (const name of Object.keys(HANDLERS)) {
    const before = told.count;
    await run(
      page,
      (name) => {
        window.scene.asked = [];
        window.scene.show(name);
      },
      name,
    );
    const follows = [];
    for (let step = 0; step < 2; step++) follows.push(await run(page, () => window.scene.follows()));
    heard[name] = follows.includes(false) ? "nothing follows" : await run(page, () => window.scene.asked.length);
    if (told.count - before !== heard[name]) silent.push(`${name}: told ${told.count - before} times of ${heard[name]}`);
    await run(page, () => window.scene.show(""));
  }
  expect(heard).toEqual(HANDLERS);
  expect(silent).toEqual([]);
  expect(await run(page, () => Object.keys(window.scene.handlers))).toEqual(Object.keys(HANDLERS));
});

// The first move goes past the threshold. A MouseArea's handler throws in the
// second, which is to count all the same; a DragHandler's throws in each.
for (const [whose, name, steps] of [
  ["a MouseArea's", "dragged", 2],
  ["a DragHandler's", "handled", 5],
]) {
  test(`${whose} handler that throws as it is dragged is told of, and the drag goes on`, async ({ page }) => {
    const told = telling(page);
    await open(page, "throwing");
    await run(
      page,
      (name) => {
        window.scene.broken = true;
        window.scene.show(name);
      },
      name,
    );
    await page.mouse.move(5, 5);
    await page.mouse.down();
    await page.mouse.move(60, 60, { steps });
    expect(await run(page, look)).toBeGreaterThan(20);
    await page.mouse.up();
    const [asked, follows] = await run(page, () => [window.scene.asked.length, window.scene.follows()]);
    expect(follows).toBe(true);
    // As it begins and as it ends, or with each move.
    expect(asked).toBeGreaterThan(1);
    expect(told.count).toBe(asked);
  });
}

test("a swipe's handlers that throw are told of, and whoever else listens hears it", async ({ page }) => {
  const told = telling(page);
  await open(page, "throwing");
  await run(page, () => {
    window.scene.broken = true;
    window.scene.show("swiped");
    window.scene.look();
  });
  await expect.poll(() => page.evaluate(() => window.scene.shown)).toBe(1);
  expect(await run(page, () => [window.scene.asked.length, window.scene.follows()])).toEqual([3, true]);
  expect(told.count).toBe(3);
});

test.describe(() => {
  test.use({ told: [/non-error value/] });
  test("what is thrown need not have a text", async ({ page }) => {
    const said = [];
    page.on("console", (message) => message.type() === "warning" && said.push(message.text()));
    await open(page, "throwing");
    await run(page, () => {
      window.scene.broken = true;
      window.scene.show("textless");
    });
    expect(await run(page, look)).toBe(0);
    expect(said).toEqual(["x: <non-error value thrown>"]);
    await run(page, () => void (window.scene.broken = false));
    expect(await run(page, look)).toBe(7);
  });
});

// Made, broken and mended before anything is drawn.
test("a binding that is broken and mended at once ends mended", async ({ page }) => {
  await open(page, "throwing");
  const last = await run(page, () =>
    ["ownX", "textOf", "repeaterModel", "loaderComponent", "assigned"].map((name) => window.scene.run(name).at(-1)),
  );
  expect(last).toEqual([7, "word", 3, true, 8]);
});
