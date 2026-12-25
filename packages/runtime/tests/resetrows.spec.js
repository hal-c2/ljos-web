// What a view's rows say as the view is given a model, and as its model is
// reset: none of the rows there are then is told of as added, and none of the
// last ones as removed. What is expected is what Qt 6.11 says, except that the
// web's ListView destroys the rows first to last, and Qt's the current one last.
import { expect, open, test } from "./open.js";

const gone = (...rows) => rows.map((index) => `gone ${index}`);
const items = (...rows) => rows.map((at) => `item ${at} -1`);

// The steps of tests/scenes/resetrows.qml, in turn.
const SAID = {
  "another model": gone(0, 1, 2),
  "a row more": ["add 2"],
  "an empty model": gone(0, 1, 2),
  "its first row": ["add 0"],
  "a clear": ["remove -1", "gone -1"],
  "a row after it": ["add 0"],
  "back to nothing": ["remove -1", "gone -1"],
  "a model after an empty one": [],
  "a number": gone(0, 1, 2),
  "a bigger one": gone(0, 1, 2),
  "an array": gone(0, 1, 2, 3, 4),
  "a proxy": gone(0, 1),
  "the proxy of another": [...items(2, 1, 0), ...gone(-1, -1, -1)],
  "the proxy of an empty one": [...items(2, 1, 0), ...gone(-1, -1, -1)],
  "its first row there": ["add 0"],
  "the proxy back": [...items(0), ...gone(-1)],
  "another delegate": gone(-1, -1, -1),
  "a model and a row": [...gone(0, 1, 2), "add 3"],
};

test("the rows of a model that is given or reset are not added to it, nor its last ones removed", async ({ page }) => {
  await open(page, "resetrows");
  const said = {};
  for (const name of Object.keys(SAID)) {
    said[name] = await page.evaluate(async (name) => {
      window.scene.took();
      window.scene.step(name);
      await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
      return [...window.scene.took()];
    }, name);
    // The Repeater follows the proxy before the view does, or after.
    said[name].sort((one, other) => other.startsWith("item") - one.startsWith("item"));
  }
  expect(said).toEqual(SAID);
});
