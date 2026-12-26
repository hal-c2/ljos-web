// Rows that go while something else is being taken down or shown. What is
// expected is what Qt 6.11 logs for the same scene, except where said.
import { expect, open, test } from "./open.js";

// What is said as the second of four rows goes, and then the first two left.
const removal = (page, kind, how) =>
  page.evaluate(
    ([kind, how]) => {
      const { scene } = window;
      scene.make(kind);
      window.flush();
      scene.view.forceLayout?.();
      scene.took();
      return [
        [1, 1],
        [0, 2],
      ].map((where) => {
        scene[how](...where);
        window.flush();
        scene.view.forceLayout?.();
        return [...scene.took()];
      });
    },
    [kind, how],
  );

const indexes = [
  ["b index -1", "c index 1", "d index 2"],
  ["a index -1", "c index -1", "d index 0"],
];
const kinds = {
  // The current row is that until it went, by a binding as by its own name.
  // Qt destroys the last of a view's rows first.
  list: (late) => [
    [`b removed -1 ${late} false false`, `b destroyed -1 ${late}`],
    [`a removed -1 ${late} true true`, `c removed -1 ${late} false false`, "a selected false", `a destroyed -1 ${late}`, `c destroyed -1 ${late}`, "d selected true"],
  ],
  repeater: (late) => [
    [`b item 1 -1 ${late}`, `b destroyed -1 ${late}`],
    [`a item 0 -1 ${late}`, `a destroyed -1 ${late}`, `c item 0 -1 ${late}`, `c destroyed -1 ${late}`],
  ],
};
kinds.instantiator = (late) => kinds.repeater(late).map((steps) => steps.map((step) => step.replace("item", "object")));

for (const [kind, goes] of Object.entries(kinds)) {
  test(`a row hears that it goes before it does: ${kind}`, async ({ page }) => {
    await open(page, "removedwithin");
    expect(await removal(page, kind, "remove")).toEqual(goes(99).map((steps, turn) => [...indexes[turn], ...steps]));
  });

  // The handler of what a Loader takes down runs in the flush that does so.
  // What it changes is settled after, so the rows hear of it once it is
  // done, as in Qt a ListView's do (a Repeater's and an Instantiator's do
  // inside).
  test(`and where the row is removed as something else is taken down: ${kind}`, async ({ page }) => {
    await open(page, "removedwithin");
    expect(await removal(page, kind, "within")).toEqual(goes(199).map((steps, turn) => ["within", ...indexes[turn], ...steps]));
  });

  // An animation that starts settles what it changed, inside that flush too:
  // the page stopped for good (#530).
  test(`and where an animation starts as it is: ${kind}`, async ({ page }) => {
    await open(page, "removedwithin");
    expect(await removal(page, kind, "turned")).toEqual(goes(199).map((steps, turn) => ["within", ...indexes[turn], ...steps]));
  });
}

// `clear()` tells of every row, as a removal does.
for (const how of ["remove", "within"]) {
  for (const kind of Object.keys(kinds)) {
    test(`rows that are all cleared go as removed ones do: ${kind}, ${how}`, async ({ page }) => {
      await open(page, "removedwithin");
      const said = await page.evaluate(
        ([kind, how]) => {
          const { scene } = window;
          scene.make(kind);
          window.flush();
          scene.view.forceLayout?.();
          scene.took();
          scene[how](0, 0);
          window.flush();
          return [...scene.took()];
        },
        [kind, how],
      );
      const late = how === "within" ? 199 : 99;
      const names = [..."abcd"];
      const word = { repeater: "item", instantiator: "object" }[kind];
      expect(said).toEqual([
        ...(how === "within" ? ["within"] : []),
        ...names.map((name) => `${name} index -1`),
        ...(kind === "list"
          ? [...names.map((name) => `${name} removed -1 ${late} ${name === "a"} ${name === "a"}`), "a selected false", ...names.map((name) => `${name} destroyed -1 ${late}`)]
          : names.flatMap((name) => [`${name} ${word} 0 -1 ${late}`, `${name} destroyed -1 ${late}`])),
      ]);
    });
  }
}

// What removes a row as it goes may have the view in it: each row ends once,
// and has nothing to say after, nor when the model changes later.
for (const kind of Object.keys(kinds)) {
  test(`a view goes as one of its rows does: ${kind}`, async ({ page }) => {
    await open(page, "removedwithin");
    const said = await page.evaluate((kind) => {
      const { scene } = window;
      scene.surround(kind);
      window.flush();
      window.clock.advance(50);
      scene.took();
      scene.end();
      window.flush();
      scene.rows.remove(0, 1);
      window.flush();
      return [...scene.took()];
    }, kind);
    expect(said.length, said.join(", ")).toBeGreaterThan(3);
    for (const name of "abcd") {
      const own = said.filter((step) => step.startsWith(`${name} `));
      expect(own.filter((step) => step.includes(" destroyed ")), said.join(", ")).toHaveLength(1);
      expect(own.at(-1), said.join(", ")).toContain(" destroyed ");
    }
  });
}

test("an object taken out of a model and put back at once is shown where it was put", async ({ page }) => {
  await open(page, "removedwithin");
  const said = await page.evaluate(() => {
    const { scene } = window;
    scene.members();
    window.flush();
    const before = scene.shown();
    scene.swap();
    window.flush();
    return [before, scene.shown()];
  });
  expect(said).toEqual(["a@0 b@20 c@40", "b@0 c@20 a@40"]);
});

// What the proxy, a ListView and a Repeater of it have, and what was said.
const followed = (page, how, names, role, work) =>
  page.evaluate(
    ([how, names, role, work]) => {
      const { scene } = window;
      scene.follow(how, names, role);
      window.flush();
      scene.view.first.forceLayout();
      scene.took();
      scene[work]();
      window.flush();
      return [scene.through(), [...scene.took()]];
    },
    [how, names, role, work],
  );

for (const how of ["index", "remove"]) {
  test(`a proxy keeps no row its source lost as another went: ${how}`, async ({ page }) => {
    await open(page, "removedwithin");
    const [shown, said] = await followed(page, how, "abc", "all", "sourced");
    expect(shown).toBe("1 | c0 | c0");
    // By the time the source has said so, the proxy has too.
    expect(said).toContain("within 1");
    expect(said.filter((step) => step.startsWith("+"))).toEqual([]);
  });

  // Qt 6.11 shows `x`, and `y` twice, after this.
  test(`a proxy shows what its filter last said, not what it was putting in: ${how}`, async ({ page }) => {
    await open(page, "removedwithin");
    const [shown, said] = await followed(page, how, "abxy", "ab", "replaced");
    expect(shown).toBe("1 | y0 | y0");
    expect(said).not.toContain("+x");
  });
}

// Every view hears of the rows that came before one of theirs changes the
// filter again.
test("a proxy's filter can change as a row it lets in is made", async ({ page }) => {
  await open(page, "removedwithin");
  const [shown] = await followed(page, "made", "abxy", "ab", "replaced");
  expect(shown).toBe("1 | y0 | y0");
});
