// What Qt's `Qt` object held, under the names Ljós's API gives it (ljos-ui's
// `features/language/no-qt-global.feature`, "The same file in Ljós's API
// has them from Ljos.Core and Ljos.Ui"): a file of that API has no `Qt`.
import { expect, open, test } from "./open.js";

test("colours, fonts, a binding, the application, a locale and enum keys come from Ljos.Core and Ljos.Ui", async ({ page }) => {
  await open(page, "ljoshomes");
  const answers = await page.evaluate(async () => {
    const { core, ui, base, twice } = window.objects;
    const { App, Color, Locale, bind, matrix4x4, rgba } = core;
    const { Align, Font, Key, Modifier, MouseButton } = ui;
    const c = rgba(0.8, 0.4, 0.2, 1);
    twice.width = bind(() => base.width * 2);
    base.width = 4;
    window.flush();
    const before = App.language;
    App.language = "is_IS";
    return {
      dark: `${Color.of(c).darker(2)}`,
      same: Color.of("red").equals("#ff0000"),
      // What names no colour throws, as `Qt.color` does.
      named: (() => {
        try {
          return `${Color.of("nonsense")}`;
        } catch (error) {
          return error.message;
        }
      })(),
      px: Font.of({ family: "Sans", pixelSize: 20 }).pixelSize,
      listed: Array.isArray(Font.families()),
      m11: matrix4x4(2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1).m11,
      day: Locale.current.formatDate("2020-01-02T12:00", "yyyy-MM-dd"),
      german: Locale.named("de_DE").name,
      hinted: App.hints.mousePressAndHoldInterval > 0,
      typing: App.inputMethod.visible,
      corner: Align.Left | Align.Top,
      digit: Key.Digit0,
      button: MouseButton.Left,
      control: Modifier.Control,
      twice: twice.width,
      changed: before !== App.language,
      language: App.language,
      qt: "Qt" in core || "Qt" in ui,
    };
  });
  expect(answers).toEqual({
    dark: "#66331a",
    same: true,
    named: '"nonsense" is not a valid color name',
    px: 20,
    listed: true,
    m11: 2,
    day: "2020-01-02",
    german: "de_DE",
    hinted: true,
    typing: false,
    corner: 33,
    digit: 48,
    button: 1,
    control: 67108864,
    twice: 8,
    changed: true,
    language: "is_IS",
    qt: false,
  });
});

test.describe("App.exit", () => {
  test.use({ told: [/App\.exit\(3\): the code does not reach the process yet/] });

  test("with a code other than 0 says the code does not reach the process", async ({ page }) => {
    const warnings = [];
    page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
    await open(page, "ljoshomes");
    await page.evaluate(() => window.objects.core.App.exit(3));
    expect(warnings).toEqual([expect.stringMatching(/App\.exit\(3\): the code does not reach the process yet/)]);
  });
});

test("the application's own names read and write through App", async ({ page }) => {
  await open(page, "ljoshomes");
  expect(
    await page.evaluate(() => {
      const { App } = window.objects.core;
      App.name = "Almanac";
      return [App.name, typeof App.quit, Array.isArray(App.arguments), typeof App.platform.os];
    }),
  ).toEqual(["Almanac", "function", true, "string"]);
});

// ljos-web#406: what a page is started with is its address, and its query
// as options, as `ljos run app.ljos -- --doc=a` gives a program its own.
test("App.arguments are the page's address and its query as options", async ({ page }) => {
  await page.goto("/?scene=ljoshomes&doc=a%20letter&draft&q=1+2&bad=%E0");
  await page.waitForFunction(() => window.ready);
  const [address, ...options] = await page.evaluate(() => window.objects.core.App.arguments);
  expect(address).toBe(page.url());
  expect(new URL(address).host).toBe(new URL(page.url()).host);
  expect(options).toEqual(["--scene=ljoshomes", "--doc=a letter", "--draft", "--q=1 2", "--bad=%E0"]);
  // What a program was started with stays put when the page then moves to
  // another address without loading again, as a program's own do.
  const later = await page.evaluate(() => {
    history.pushState(null, "", "/?scene=ljoshomes&doc=b");
    window.flush();
    return window.objects.core.App.arguments;
  });
  expect(later).toEqual([address, ...options]);
});

// What reads them is brought only by a program that reads them: a page whose
// program never does, as most do not, fetches none of it (ljos-web#431).
test("a program that reads App.arguments brings their reading, and one that does not goes without", async ({ page }) => {
  const asked = [];
  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  await page.goto("/?scene=ljosnet&doc=a");
  await page.waitForFunction(() => window.ready);
  expect(asked.filter((path) => path.endsWith("/QtQml/started.ts"))).toEqual([]);
  await page.goto("/?scene=startedwith&doc=a");
  await page.waitForFunction(() => window.ready);
  expect(await page.evaluate(() => window.objects.startedWith.slice(1))).toEqual(["--scene=startedwith", "--doc=a"]);
});

// A program that loads after the page moved with `history.pushState` is
// still given the address the page started at (ljos-web#431).
test("App.arguments read first after the page moved are the ones it started with", async ({ page }) => {
  await page.goto("/?scene=ljosnet&doc=a");
  await page.waitForFunction(() => window.ready);
  const first = page.url();
  const read = await page.evaluate(async () => {
    history.pushState(null, "", "/?scene=ljosnet&doc=b");
    const failed = await window.reload("startedwith");
    window.flush();
    return failed ?? window.objects.startedWith;
  });
  expect(read).toEqual([first, "--scene=ljosnet", "--doc=a"]);
});

// What reads them by destructuring, in a helper the program imports, brings
// their reading as `.arguments` does (ljos-web#431).
test("a TypeScript helper that destructures App's arguments brings their reading", async ({ page }) => {
  await page.goto("/?scene=startedfrom&doc=a");
  await page.waitForFunction(() => window.ready);
  expect(await page.evaluate(() => window.objects.startedWith.slice(1))).toEqual(["--scene=startedfrom", "--doc=a"]);
});

test("Locale has its formats and enums beside current and named", async ({ page }) => {
  await open(page, "ljoshomes");
  expect(
    await page.evaluate(() => {
      const { App, Locale } = window.objects.core;
      App.language = "de_DE";
      return [Locale.Format.Short, Locale.ShortFormat, Locale.current.name, typeof Locale.current.formatTime];
    }),
  ).toEqual([1, 1, "de_DE", "function"]);
});

test("a file of Ljós's API, compiled, reaches each name in its module and no Qt", async ({ page }) => {
  await open(page, "ljoshomesfile");
  await expect.poll(() => page.evaluate(() => window.scene.called)).toBe("later");
  const read = await page.evaluate(() => {
    const { dark, same, px, corner, button, across, german, named, twice } = window.scene;
    window.scene.base = 5;
    window.flush();
    return { dark, same, px, corner, button, across, german, named, twice, again: window.scene.twice };
  });
  expect(read).toEqual({
    dark: "#66331a",
    same: true,
    px: 20,
    corner: 33,
    button: 1,
    across: 9,
    german: "de_DE",
    named: true,
    twice: 6,
    again: 10,
  });
});
