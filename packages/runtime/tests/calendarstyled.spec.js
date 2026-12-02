// The Basic style's calendar controls, whose content items are empty: the
// template puts a cell of the style's delegate in them for each row, and
// spreads the cells over them `spacing` apart, as Ljós's native engine does
// (ljos-ui's crates/ljos_controls/src/calendar.rs, whose Basic style these
// are copied from). Without that they draw nothing at all.
import { expect, open, test } from "./open.js";

const round = (value) => Math.round(value * 100) / 100;

// Where each of `count` cells of a content item `width` by `height`, in
// `across` columns, is: [x, y, width, height].
function spread(count, across, down, width, height, spacing) {
  const wide = (width - spacing * (across - 1)) / across;
  const high = (height - spacing * (down - 1)) / down;
  return Array.from({ length: count }, (_, index) => {
    const column = index % across;
    const row = Math.floor(index / across);
    return [round(column * (wide + spacing)), round(row * (high + spacing)), round(wide), round(high)];
  });
}

const placed = (cells) => cells.map((cell) => cell.slice(0, 4));
const texts = (cells) => cells.map((cell) => cell[4]).join(" ");

test("Basic's DayOfWeekRow, MonthGrid and WeekNumberColumn show their days, names and week numbers, and an application's own content item is left as it is", async ({ page }) => {
  await open(page, "calendarstyled");
  const answers = await page.evaluate(() => JSON.parse(JSON.stringify(window.scene.answers())));
  const rows = answers.heights;

  expect(texts(answers.days)).toBe("Sun Mon Tue Wed Thu Fri Sat");
  expect(placed(answers.days)).toEqual(spread(7, 7, 1, 200, rows[0], 6));

  expect(texts(answers.grid)).toBe(
    "29 30 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 1 2 3 4 5 6 7 8 9",
  );
  expect(placed(answers.grid)).toEqual(spread(42, 7, 6, 200, 160, 6));

  expect(texts(answers.weeks)).toBe("48 49 50 51 52 53");
  expect(answers.weeks.map((cell) => cell[1])).toEqual(spread(6, 1, 6, 0, rows[1], 6).map((cell) => cell[1]));

  expect(answers.own).toBe(0);
  expect(answers.sizes).toEqual([true, true, true, true, true, true]);
  for (const [asks, cells] of await page.evaluate(() => window.scene.rooms())) expect(asks).toEqual(cells);
});

test("Basic's MonthGrid shows another month's days when it is given one, and spreads them again at another spacing", async ({ page }) => {
  await open(page, "calendarstyled");
  await page.evaluate(() => window.scene.step());
  const answers = await page.evaluate(() => JSON.parse(JSON.stringify(window.scene.answers())));
  expect(texts(answers.grid)).toBe(
    "27 28 29 30 31 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 1 2 3 4 5 6",
  );
  expect(placed(answers.grid)).toEqual(spread(42, 7, 6, 200, 160, 2));
});
