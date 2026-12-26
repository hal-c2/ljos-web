// Ljos.Blocks on the web: ljos-ui's features/blocks/slots.feature and
// shell-loader.feature (at 0cd3287c), scenario for scenario, in their words.
// Where the web cannot do what the native step does, the scenario says what
// it does in its place.
import { expect, open, test } from "./open.js";

// What the page comes to, however long it takes the machine: it compiles a
// shell in between, which on a busy one is longer than a poll waits by
// itself. What never comes fails with the test's own time.
const until = (read) => expect.poll(read, { timeout: 0 });

// `a/b`: the item named `b` somewhere inside the item named `a`, from the
// scene's root; null when there is none.
async function named(page, path) {
  return page.evaluate((path) => window.named(path) !== null, path);
}

async function read(page, path, property) {
  return page.evaluate(
    ([path, property]) => {
      let value = window.named(path);
      for (const step of property.split(".")) value = value?.[step];
      return value;
    },
    [path, property],
  );
}

async function opened(page, scene) {
  await open(page, scene);
  await page.evaluate(() => {
    const kids = (object) => [...(object.children ?? []), ...(object.item?.$node && !object.children?.includes(object.item) ? [object.item] : [])];
    const search = (from, name) => {
      const queue = [...kids(from)];
      while (queue.length) {
        const at = queue.shift();
        if (at.objectName === name) return at;
        queue.push(...kids(at));
      }
      return null;
    };
    window.named = (path) => {
      let at = window.scene;
      for (const name of path.split("/")) {
        if (name === "root" && at === window.scene) continue;
        at = search(at, name);
        if (!at) return null;
      }
      return at;
    };
  });
}

test.describe("A Slot shows what the application contributes to it", () => {
  test.describe("Contributions show in order", () => {
    test("Appended contributions follow their order, then the order they were made", async ({ page }) => {
      await opened(page, "slotsorder");
      expect(await read(page, "a", "x")).toBe(0);
      expect(await read(page, "b", "x")).toBe(10);
      expect(await read(page, "c", "x")).toBe(20);
      expect(await read(page, "slot", "count")).toBe(3);
    });

    test("The Slot's own delegate stays with appended contributions", async ({ page }) => {
      await opened(page, "slotsown");
      expect(await read(page, "own", "x")).toBe(0);
      expect(await read(page, "added", "x")).toBe(10);
    });

    test("Prepended contributions come before the Slot's own delegate, in their order", async ({ page }) => {
      await opened(page, "slotsprepend");
      expect(await read(page, "first", "x")).toBe(0);
      expect(await read(page, "second", "x")).toBe(10);
      expect(await read(page, "own", "x")).toBe(20);
      expect(await read(page, "added", "x")).toBe(30);
    });

    test("A replacing contribution takes the place of the delegate and of those before it", async ({ page }) => {
      await opened(page, "slotsreplace");
      expect(await named(page, "own")).toBe(false);
      expect(await named(page, "early")).toBe(false);
      expect(await read(page, "instead", "x")).toBe(0);
      expect(await read(page, "late", "x")).toBe(10);
    });
  });

  test.describe("With nothing contributed the Slot shows its own delegate", () => {
    test("A Slot nobody contributes to shows its delegate", async ({ page }) => {
      await opened(page, "slotsempty");
      expect(await read(page, "placeholder", "text")).toBe("Nothing here");
      expect(await named(page, "other")).toBe(false);
      expect(await read(page, "slot", "count")).toBe(1);
    });

    test("A Slot with no delegate and no contribution shows nothing", async ({ page }) => {
      // The scenes' `test` fails on any warning: "the log has no warnings".
      await opened(page, "slotsnone");
      expect(await read(page, "slot", "count")).toBe(0);
    });
  });

  test.describe("Contributions come and go while the application runs", () => {
    const plug = (page, on) =>
      page.evaluate(async (on) => {
        window.named("root").plugin = on;
        window.flush();
        // The Loader imports the plugin's module, which comes later.
        await new Promise((resolve) => setTimeout(resolve, 50));
        window.flush();
      }, on);

    test("A contribution made later shows", async ({ page }) => {
      await opened(page, "slotsplugin");
      await plug(page, true);
      await until(() => named(page, "plugged")).toBe(true);
      expect(await named(page, "own")).toBe(false);
    });

    test("A contribution destroyed goes, and the Slot's delegate comes back", async ({ page }) => {
      await opened(page, "slotsplugin");
      await plug(page, true);
      await until(() => named(page, "plugged")).toBe(true);
      await plug(page, false);
      expect(await named(page, "plugged")).toBe(false);
      expect(await named(page, "own")).toBe(true);
      expect(await read(page, "slot", "count")).toBe(1);
    });

    test.describe(() => {
      // The contribution's fault is warned of, and the page has none.
      test.use({ told: [/broken plugin/] });

      // A handler of it that throws is the web's "a native handler panics".
      test("A contribution whose plugin fails goes with it", async ({ page }) => {
        const thrown = [];
        page.on("pageerror", (error) => thrown.push(error.message));
        await opened(page, "slotsplugin");
        await plug(page, true);
        await until(() => named(page, "plugged")).toBe(true);
        await page.evaluate(() => {
          window.named("plugged").poke();
          window.flush();
        });
        await until(() => named(page, "plugged")).toBe(false);
        expect(await named(page, "own")).toBe(true);
        expect(thrown).toEqual([]);
      });
    });
  });

  test.describe("A contribution that does not work takes nothing with it", () => {
    test.use({ told: [/^Contribution: /] });

    // Thrown by a binding as the delegate is made, which natively is a plugin's panic.
    test("A contribution whose binding throws as it is made goes, and the page runs", async ({ page }) => {
      const thrown = [];
      page.on("pageerror", (error) => thrown.push(error.message));
      await opened(page, "slotsbad");
      await until(() => named(page, "made-badly")).toBe(false);
      expect(await named(page, "good")).toBe(true);
      expect(await named(page, "later")).toBe(true);
      expect(await read(page, "slot", "count")).toBe(2);
      expect(thrown).toEqual([]);
    });

    test("A contribution whose binding throws later goes, and the page runs", async ({ page }) => {
      const thrown = [];
      page.on("pageerror", (error) => thrown.push(error.message));
      await opened(page, "slotsbad");
      await until(() => named(page, "made-badly")).toBe(false);
      await page.evaluate(() => {
        window.named("root").broken = true;
        window.flush();
      });
      await until(() => named(page, "later")).toBe(false);
      expect(await named(page, "good")).toBe(true);
      expect(await read(page, "slot", "count")).toBe(1);
      expect(thrown).toEqual([]);
    });

    // Not a binding, which its object's boundary takes: the delegate itself,
    // as a plugin's component that throws before it has an object.
    test("A contribution whose delegate itself throws goes, and the page runs", async ({ page }) => {
      const thrown = [];
      page.on("pageerror", (error) => thrown.push(error.message));
      await opened(page, "slotsbad");
      await until(() => named(page, "made-badly")).toBe(false);
      await page.evaluate(() => {
        const contribution = window.named("root").spare;
        contribution.delegate = () => {
          throw new Error("delegate threw");
        };
        contribution.slot = "tools";
        window.flush();
      });
      await until(() => page.evaluate(() => window.named("root").spare.$out[0]())).toBe(true);
      expect(await named(page, "good")).toBe(true);
      expect(await read(page, "slot", "count")).toBe(2);
      expect(thrown).toEqual([]);
    });

    // What throws is what was shown before, and says nothing of what is.
    test("A contribution whose last delegate throws as it goes shows its next one", async ({ page }) => {
      const warnings = [];
      page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
      await opened(page, "slotschanging");
      expect(await read(page, "left", "children.0.text")).toBe("one");
      await page.evaluate(async () => {
        window.named("root").second = true;
        window.flush();
        // A withdrawal comes after what is running.
        await new Promise((resolve) => setTimeout(resolve));
        window.flush();
      });
      for (const side of ["left", "right"]) {
        expect(await read(page, `${side}-slot`, "count"), side).toBe(1);
        expect(await read(page, side, "children.0.text"), side).toBe("other");
      }
      expect(warnings).toEqual(["Contribution: Error: one at its end", "Contribution: Error: one at its end"]);
    });

    // What goes takes a Slot along: a fault in what that one showed is no
    // fault of the contribution, which the others still show.
    test("A contribution that throws as a page with a Slot of it goes stays in the others", async ({ page }) => {
      const warnings = [];
      page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
      await opened(page, "slotsending");
      expect(await named(page, "right/shown")).toBe(true);
      await page.evaluate(async () => {
        window.named("root").page.active = false;
        window.flush();
        await new Promise((resolve) => setTimeout(resolve));
        window.flush();
      });
      expect(await named(page, "right")).toBe(false);
      expect(await named(page, "left/shown")).toBe(true);
      expect(await read(page, "left-slot", "count")).toBe(1);
      expect(warnings).toEqual(["Contribution: Error: the part at its end", "Contribution: Error: the whole at its end"]);
    });
  });

  test.describe("Every Slot of a name shows its contributions", () => {
    test("Two Slots of one name both show a contribution", async ({ page }) => {
      await opened(page, "slotstwo");
      expect(await read(page, "left", "children.0.text")).toBe("12:00");
      expect(await read(page, "right", "children.0.text")).toBe("12:00");
    });

    test("A contribution that names another slot moves there", async ({ page }) => {
      await opened(page, "slotsmoving");
      await page.evaluate(() => {
        window.objects.moving.slot = "right";
        window.flush();
      });
      expect(await read(page, "right", "children.0.objectName")).toBe("thing");
      expect(await read(page, "right-slot", "count")).toBe(1);
      expect(await read(page, "left-slot", "count")).toBe(0);
    });
  });

  test.describe("A block's slot is a list of contributions it hands to a Slot", () => {
    test("Contributions given to a block's slot show in its Slot", async ({ page }) => {
      await opened(page, "slotsblock");
      expect(await read(page, "bar/open", "x")).toBe(0);
      expect(await read(page, "bar/save", "x")).toBe(10);
    });
  });
});

// The files a test serves as the user's: not part of the build, so the page
// fetches and compiles them (`ljos-web/compiler`). `files` maps a path under
// `/user/` to its text; a later call serves what it says from then on.
async function serve(page, files) {
  const served = (page.$served ??= {});
  Object.assign(served, files);
  if (page.$routed) return;
  page.$routed = true;
  await page.route("**/user/*.{qml,ljos}", (route) => {
    const name = new URL(route.request().url()).pathname.replace(/^.*\/user\//, "");
    const text = served[name];
    return text === undefined ? route.fulfill({ status: 404, body: "" }) : route.fulfill({ body: text, contentType: "text/plain" });
  });
}

// Until the loader has done what it was asked: its source fetched and
// compiled, or the fallback shown.
const settled = (page) => page.waitForFunction(() => window.named("loader")?.status > 0);

test.describe("A ShellLoader shows a user's shell, or the application's own when the user's does not work", () => {
  test.describe("A shell that works is shown", () => {
    test("The user's shell is shown", async ({ page }) => {
      await opened(page, "shellsshown");
      expect(await named(page, "loader/user-shell")).toBe(true);
      expect(await named(page, "default-shell")).toBe(false);
      expect(await read(page, "loader", "error")).toBe("");
      expect(await read(page, "loader", "status")).toBe(1);
      expect(await read(page, "loader", "width")).toBe(50);
    });

    test("A user's shell that is not part of the build is compiled in the page and shown", async ({ page }) => {
      await serve(page, { "Shell.qml": 'import QtQuick\nRectangle { objectName: "user-shell"; width: 50; height: 20 }\n' });
      await opened(page, "shellsfetched");
      await settled(page);
      expect(await named(page, "loader/user-shell")).toBe(true);
      expect(await named(page, "default-shell")).toBe(false);
      expect(await read(page, "loader", "error")).toBe("");
      expect(await read(page, "loader", "status")).toBe(1);
      expect(await read(page, "loader", "width")).toBe(50);
    });

    // A tool of the shell's without the schemas of its types is offered all
    // the same: who wrote the shell is told.
    test.describe(() => {
      test.use({ told: [[/^ShellLoader: the tools in Shell\.ljos have no schemas/, /^Failed to load resource: net::ERR_FAILED/], { option: true }] });

      test("What the compile of a user's shell warned of is said when the shell is shown", async ({ page }) => {
        const said = [];
        page.on("console", (message) => message.type() === "warning" && said.push(message.text()));
        await page.route(/ljos_web_compiler_schemas\.wasm/, (route) => route.abort());
        await serve(page, {
          "Shell.qml": "import QtQuick\nItem { }\n",
          "Shell.ljos": 'import Ljos.Mcp\nimport Ljos.Ui\nItem {\n    objectName: "tooled"\n    McpTool { name: "row"; call: (args: { row: number }): number => args.row }\n}\n',
        });
        await opened(page, "shellsfetched");
        await settled(page);
        expect(said).toEqual([]);
        await page.evaluate(() => {
          window.named("loader").source = "user/Shell.ljos";
          window.flush();
        });
        await until(() => named(page, "loader/tooled")).toBe(true);
        expect(await read(page, "loader", "error")).toBe("");
        expect(said).toEqual([
          expect.stringMatching(/^ShellLoader: the tools in Shell\.ljos have no schemas from their types, only those written by hand: the compiler that writes them did not load: ./),
        ]);
      });
    });

    // Natively the loader resolves a part's imports against the
    // application's import paths: on the web, the page offers what it was
    // built with, and the part gets the very modules the page runs (#452).
    test("A part the page fetches imports the page's own modules, as the page has them", async ({ page }) => {
      await serve(page, {
        "Part.ljos": 'import Ljos.Ui\nimport Ljos.Controls\nimport App\n\nPlugin {\n    objectName: "part"\n    color: Theme.accent\n}\n',
      });
      await opened(page, "pagemodules");
      await settled(page);
      expect(await read(page, "loader", "error")).toBe("");
      expect(await read(page, "loader", "status")).toBe(1);
      expect(await named(page, "loader/part")).toBe(true);
      // The page's Registry, which the page wrote to, and not one of the part's.
      expect(await read(page, "loader/part", "said")).toBe("the page's");
      // The page's Theme, whose accent the page set.
      expect(await page.evaluate(() => [String(window.named("loader/part").color), String(window.scene.accent)])).toEqual(["#123456", "#123456"]);
    });

    // Named through a namespace (`import Ljos.Blocks as Blocks`), the
    // ShellLoader offers the page's modules all the same; and of a module,
    // what is under its directory too: a type its qmldir names in `impl/`,
    // and the script that type imports from `js/`, which runs once, as the
    // page's. A singleton its qmldir names as `./Registry.ljos`, or as
    // `Tally.qml` beside a `Tally.ljos`, is the page's too.
    test("A page that names its ShellLoader through a namespace offers its modules, with what is under them", async ({ page }) => {
      await serve(page, {
        "Nested.ljos": 'import Ljos.Ui\nimport App\n\nItem {\n    objectName: "part"\n    property string said: Registry.said\n    property int count: Tally.count\n    Badge { objectName: "badge" }\n}\n',
      });
      await opened(page, "pagemodulesas");
      await settled(page);
      expect(await read(page, "loader", "error")).toBe("");
      expect(await read(page, "loader", "status")).toBe(1);
      expect(await read(page, "loader/part", "said")).toBe("the page's, named");
      expect(await read(page, "loader/part/badge", "word")).toBe("from the page's script");
      // The page's Tally, its `.ljos` file the one its qmldir names as `.qml`.
      expect(await read(page, "loader/part", "count")).toBe(3);
      // The script only the page's Badge imports ran once, as the page's:
      // the part did not run it again.
      expect(await page.evaluate(() => globalThis.ljosWordsRuns)).toBe(1);
    });

    // Two files of one project may look for one module in roots of their
    // own: each one's part imports the module its own file was compiled
    // against, as each file's import paths are its own natively (#454).
    test("Each file's ShellLoader offers its part the modules that file was compiled against", async ({ page }) => {
      await serve(page, { "Part.ljos": 'import Ljos.Ui\nimport Alt\n\nItem {\n    objectName: "part"\n    property string said: Said.word\n}\n' });
      await opened(page, "pageroots");
      await page.waitForFunction(() => window.named("one/loader")?.status > 0 && window.named("two/loader")?.status > 0);
      expect(await page.evaluate(() => ["one", "two"].map((side) => [window.named(side).said, window.named(`${side}/loader`).error, window.named(`${side}/loader/part`)?.said]))).toEqual([
        ["one", "", "one"],
        ["two", "", "two"],
      ]);
    });

    // The stage is never empty while the user's shell is fetched and
    // compiled, nor a page prerendered meanwhile: the application's own
    // stands in, and the loader is not done (status Null) until the
    // user's has come, which takes over with the state of what is in
    // both.
    test("While a user's shell is on its way, the application's own stands in", async ({ page }) => {
      let release;
      const held = new Promise((done) => (release = done));
      await page.route("**/user/Shell.qml", async (route) => {
        await held;
        await route.fulfill({ body: 'import QtQuick\nRectangle { objectName: "user-shell"; width: 50; height: 20 }\n', contentType: "text/plain" });
      });
      await opened(page, "shellsfetched");
      await until(() => named(page, "loader/default-shell")).toBe(true);
      expect(await read(page, "loader", "status")).toBe(0);
      expect(await read(page, "loader", "error")).toBe("");
      // What the reader did with the shell that stood in, the user's
      // takes over with, as a reload does.
      await page.evaluate(() => {
        window.named("loader/default-shell").opacity = 0.5;
      });
      release();
      await settled(page);
      expect(await named(page, "loader/user-shell")).toBe(true);
      expect(await named(page, "loader/default-shell")).toBe(false);
      expect(await read(page, "loader", "status")).toBe(1);
      expect(await read(page, "loader/user-shell", "opacity")).toBe(0.5);
    });

    // The two shells are of two builds: the application's, whose files a
    // minifier named, and the user's, compiled in the page. A block of
    // both is found by where it is and what it is built on, not by what
    // its file is called in either.
    test("The user's shell takes over the blocks of the one that stood in, whichever build made them", async ({ page }) => {
      let release;
      const held = new Promise((done) => (release = done));
      await page.route("**/user/Shell.qml", async (route) => {
        await held;
        await route.fulfill({
          body: 'import QtQuick\nRectangle {\n  objectName: "user-shell"; width: 50; height: 20\n  component Counted: Item { property int n: 0 }\n  Counted { id: tally; objectName: "tally" }\n}\n',
          contentType: "text/plain",
        });
      });
      await opened(page, "shellsheld");
      await until(() => named(page, "loader/default-shell/tally")).toBe(true);
      await page.evaluate(() => {
        window.named("loader/default-shell/tally").n = 3;
        window.flush();
      });
      release();
      await settled(page);
      expect(await named(page, "loader/user-shell")).toBe(true);
      expect(await read(page, "loader/user-shell/tally", "n")).toBe(3);
    });

    // A shell given later (a visitor's first edit) to a loader that
    // showed the application's own for want of one takes over with
    // what the reader did meanwhile, as one that came while it stood
    // in does.
    test("A user's shell given after the application's own has run takes over its state", async ({ page }) => {
      await serve(page, {
        "Shell.qml": 'import QtQuick\nRectangle {\n  objectName: "user-shell"; width: 50; height: 20\n  component Counted: Item { property int n: 0 }\n  Counted { id: tally; objectName: "tally" }\n}\n',
      });
      await opened(page, "shellslater");
      await until(() => named(page, "loader/default-shell/tally")).toBe(true);
      expect(await read(page, "loader", "error")).toBe("");
      await page.evaluate(() => {
        window.named("loader/default-shell/tally").n = 3;
        window.flush();
      });
      await page.evaluate(() => {
        window.named("loader").source = "user/Shell.qml";
        window.flush();
      });
      // The fallback's status is already settled: wait for what replaces it.
      await until(() => read(page, "loader", "status")).toBe(1);
      expect(await named(page, "loader/user-shell")).toBe(true);
      expect(await named(page, "loader/default-shell")).toBe(false);
      expect(await read(page, "loader/user-shell/tally", "n")).toBe(3);
    });

    // A reload asked for while that shell is still on its way takes the
    // turn from the first load, and carries from the same fallback.
    test("A user's shell reloaded before it first came still takes over the fallback's state", async ({ page }) => {
      let release;
      const held = new Promise((done) => (release = done));
      await page.route("**/user/Shell.qml", async (route) => {
        await held;
        await route.fulfill({
          body: 'import QtQuick\nRectangle {\n  objectName: "user-shell"; width: 50; height: 20\n  component Counted: Item { property int n: 0 }\n  Counted { id: tally; objectName: "tally" }\n}\n',
          contentType: "text/plain",
        });
      });
      await opened(page, "shellslater");
      await until(() => named(page, "loader/default-shell/tally")).toBe(true);
      await page.evaluate(() => {
        window.named("loader/default-shell/tally").n = 3;
        window.named("loader").source = "user/Shell.qml";
        window.flush();
        window.reloading = window.named("loader").reload();
      });
      release();
      expect(await page.evaluate(() => window.reloading)).toBe("");
      await until(() => read(page, "loader", "status")).toBe(1);
      expect(await named(page, "loader/user-shell")).toBe(true);
      expect(await named(page, "loader/default-shell")).toBe(false);
      expect(await read(page, "loader/user-shell/tally", "n")).toBe(3);
    });

    // A shell is what the loader shows, wherever the loader stands: one
    // whose root is a Window or an ApplicationWindow is held there, of
    // the loader's size, and never floats over the page as a window of
    // its own (a docs block's example, a user's ApplicationWindow shell).
    // An ApplicationWindow is a Window and is held the same way; it needs
    // Qt Quick Controls, which this page is built without, so the site's
    // e2e holds it (site-ljos/e2e/windows.spec.js).
    test("A user's shell whose root is a Window is held in the loader's place", async ({ page }) => {
      await serve(page, {
        "Shell.qml": 'import QtQuick\nWindow { objectName: "user-shell"; width: 120; height: 40; color: "teal"; Text { text: "held" } }\n',
      });
      await opened(page, "shellsfetched");
      await settled(page);
      expect(await read(page, "loader", "status")).toBe(1);
      expect(await read(page, "loader", "item.objectName")).toBe("user-shell");
      const where = await page.evaluate(() => {
        const loader = window.named("loader");
        const element = loader.item.$element;
        const box = (at) => at.getBoundingClientRect().toJSON();
        return {
          inside: loader.$node.contains(element),
          layers: document.querySelectorAll(".qq-layer").length,
          loader: box(loader.$node),
          window: box(element),
          visible: getComputedStyle(element).visibility,
        };
      });
      expect(where.inside, "the window's element is in the loader's").toBe(true);
      expect(where.layers, "no window floats over the page").toBe(0);
      expect(where.visible).toBe("visible");
      // The loader is as large as the window asks to be, and the
      // window as large as the loader.
      expect(await read(page, "loader", "width")).toBe(120);
      expect(await read(page, "loader", "height")).toBe(40);
      for (const side of ["x", "y", "width", "height"]) expect(where.window[side], side).toBeCloseTo(where.loader[side], 0);
      await expect(page.getByText("held")).toBeVisible();
    });

    // What stands in is there for the wait, not part of it: the user's
    // shell that comes first is shown, and the fallback after it is not.
    test("A fallback slower to come than the user's shell does not hold it back", async ({ page }) => {
      await serve(page, { "Shell.qml": 'import QtQuick\nRectangle { objectName: "user-shell"; width: 50; height: 20 }\n' });
      // The fallback is fetched too, and never comes.
      await page.route("**/user/Default.qml", () => {});
      await opened(page, "shellsboth");
      await settled(page);
      expect(await named(page, "loader/user-shell")).toBe(true);
      expect(await read(page, "loader", "status")).toBe(1);
      expect(await named(page, "default-shell")).toBe(false);
    });
  });

  test.describe("A shell that does not work gives way to the fallback", () => {
    // What gave way is warned of, as natively: the scenes' `test` is told so.
    test.use({ told: [/^ShellLoader: /] });

    test("A shell that does not compile falls back and says where the mistake is", async ({ page }) => {
      const warnings = [];
      page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
      await serve(page, { "Shell.qml": "import QtQuick\nRectangle {\n  NoSuchThing { }\n}\n" });
      await opened(page, "shellsfetched");
      await settled(page);
      expect(await named(page, "loader/default-shell")).toBe(true);
      expect(await read(page, "loader", "error")).toMatch(/Shell\.qml:3:\d+: .*NoSuchThing/);
      expect(await read(page, "loader", "status")).toBe(2);
      expect(warnings.some((warning) => /Shell\.qml:3/.test(warning))).toBe(true);
    });

    // DECISION: where a shell threw is the line of the object whose handler
    // threw (2), not of the `throw` (4): compiled QML has no map back to its
    // lines, and the compiler places objects, not statements.
    test("A shell that throws while it is made falls back and says where it threw", async ({ page }) => {
      await serve(page, {
        "Shell.qml": 'import QtQuick\nRectangle {\n  objectName: "user-shell"\n  Component.onCompleted: { throw new Error("no shell today") }\n}\n',
      });
      await opened(page, "shellsfetched");
      await settled(page);
      expect(await named(page, "loader/default-shell")).toBe(true);
      expect(await named(page, "user-shell")).toBe(false);
      expect(await read(page, "loader", "error")).toMatch(/Shell\.qml:2: .*no shell today/);
    });

    // A handler of it that throws is the web's "a native handler panics".
    test("A shell that fails after it was made falls back", async ({ page }) => {
      const thrown = [];
      page.on("pageerror", (error) => thrown.push(error.message));
      await serve(page, {
        "Shell.qml":
          'import QtQuick\nRectangle { objectName: "user-shell"; Item { objectName: "part"; signal poke(); onPoke: { throw new Error("shell broke") } } }\n',
      });
      await opened(page, "shellsfetched");
      await settled(page);
      expect(await named(page, "loader/user-shell")).toBe(true);
      await page.evaluate(() => {
        window.named("part").poke();
        window.flush();
      });
      await until(() => named(page, "loader/default-shell")).toBe(true);
      expect(await named(page, "user-shell")).toBe(false);
      expect(await read(page, "loader", "status")).toBe(2);
      expect(thrown).toEqual([]);
    });

    // The shell shown fails while the next source is on its way, and
    // that source comes before the fallback does: it is what is shown.
    test("A fallback for a shell that a newer one has replaced is not shown over it", async ({ page }) => {
      const thrown = [];
      page.on("pageerror", (error) => thrown.push(error.message));
      let fallbackComes;
      const fallbackHeld = new Promise((done) => (fallbackComes = done));
      await serve(page, {
        "Shell.qml":
          'import QtQuick\nRectangle { objectName: "user-shell"; Item { objectName: "part"; signal poke(); onPoke: { throw new Error("shell broke") } } }\n',
        "Default.qml": 'import QtQuick\nRectangle { objectName: "default-shell" }\n',
      });
      // What stands in at first comes as it is asked for; the fallback
      // asked for when the shell fails is held.
      let asked = 0;
      await page.route("**/user/Default.qml", async (route) => {
        if (++asked > 1) await fallbackHeld;
        await route.fallback();
      });
      await opened(page, "shellsboth");
      await settled(page);
      expect(await named(page, "loader/user-shell")).toBe(true);
      let nextComes;
      const nextHeld = new Promise((done) => (nextComes = done));
      await page.route("**/user/Next.qml", async (route) => {
        await nextHeld;
        await route.fulfill({ body: 'import QtQuick\nRectangle { objectName: "next-shell" }\n', contentType: "text/plain" });
      });
      await page.evaluate(() => {
        window.named("loader").source = "user/Next.qml";
        window.flush();
        window.named("part").poke();
        window.flush();
      });
      nextComes();
      await until(() => named(page, "loader/next-shell")).toBe(true);
      fallbackComes();
      // Once the fallback asked for is had (fetched and compiled), what it
      // was asked for has run: the newer shell is still the one shown.
      await page.evaluate(() => window.named("loader").$shell.falling.resolving);
      expect(await named(page, "default-shell")).toBe(false);
      expect(await read(page, "loader", "status")).toBe(1);
      expect(await page.evaluate(() => window.named("loader").$node.children.length)).toBe(1);
      expect(thrown).toEqual([]);
    });

    // What throws is the shell before: it is said, and the next one stays.
    test("A shell that throws as it is replaced takes nothing from the next one", async ({ page }) => {
      const warnings = [];
      page.on("console", (message) => message.type() === "warning" && warnings.push(message.text()));
      await serve(page, {
        "Shell.qml": 'import QtQuick\nRectangle {\n  objectName: "user-shell"\n  Component.onDestruction: { throw new Error("shell at its end") }\n}\n',
        "Next.qml": 'import QtQuick\nRectangle { objectName: "next-shell" }\n',
      });
      await opened(page, "shellsfetched");
      await settled(page);
      await page.evaluate(() => {
        window.named("loader").source = "user/Next.qml";
        window.flush();
      });
      await until(() => named(page, "loader/next-shell")).toBe(true);
      await until(() => warnings).toEqual([expect.stringMatching(/^ShellLoader: .*Shell\.qml:2: .*shell at its end/)]);
      expect(await named(page, "loader/next-shell")).toBe(true);
      expect(await read(page, "loader", "status")).toBe(1);
    });

    // A binding, which unlike a handler is left in the middle of being
    // evaluated when the shell gives way.
    test("A shell whose binding throws while it is made falls back", async ({ page }) => {
      const thrown = [];
      page.on("pageerror", (error) => thrown.push(error.message));
      await serve(page, {
        "Shell.qml": 'import QtQuick\nRectangle {\n  objectName: "user-shell"\n  width: { throw new Error("no width today") }\n}\n',
      });
      await opened(page, "shellsfetched");
      await settled(page);
      expect(await named(page, "loader/default-shell")).toBe(true);
      expect(await named(page, "user-shell")).toBe(false);
      expect(await read(page, "loader", "status")).toBe(2);
      expect(await read(page, "loader", "error")).toMatch(/Shell\.qml:2: .*no width today/);
      expect(thrown).toEqual([]);
    });

    // A page may want nothing to stand in while its first shell comes
    // (one the reader will see, not one to lay out and throw away), and
    // the fallback back once that shell is in: the shell shown stays.
    test("A new fallback leaves the source's own shell where it stands", async ({ page }) => {
      await serve(page, { "Shell.qml": 'import QtQuick\nRectangle { objectName: "user-shell"; width: 50; height: 20 }\n' });
      await opened(page, "shellsfetched");
      await settled(page);
      expect(await named(page, "loader/user-shell")).toBe(true);
      // A load is a turn of the loader's (`$shell.turn`), counted as it
      // starts: none started is none still to come.
      const loads = await page.evaluate(() => {
        const loader = window.named("loader");
        window.before = loader.item;
        const turns = loader.$shell.turn;
        const fallback = loader.fallback;
        loader.fallback = null;
        window.flush();
        loader.fallback = fallback;
        window.flush();
        return loader.$shell.turn - turns;
      });
      expect(loads, "loads the new fallbacks started").toBe(0);
      expect(await page.evaluate(() => window.named("loader").item === window.before), "the same shell, not made again").toBe(true);
      expect(await read(page, "loader", "status")).toBe(1);
    });

    test("A shell whose binding throws later falls back, and the page runs", async ({ page }) => {
      const thrown = [];
      page.on("pageerror", (error) => thrown.push(error.message));
      await serve(page, {
        "Shell.qml":
          'import QtQuick\nRectangle {\n  objectName: "user-shell"\n  property bool broken: false\n  width: { if (broken) throw new Error("broke later"); return 10 }\n}\n',
      });
      await opened(page, "shellsfetched");
      await settled(page);
      expect(await named(page, "loader/user-shell")).toBe(true);
      await page.evaluate(() => {
        window.named("user-shell").broken = true;
        window.flush();
      });
      await until(() => named(page, "loader/default-shell")).toBe(true);
      expect(await named(page, "user-shell")).toBe(false);
      expect(await read(page, "loader", "status")).toBe(2);
      expect(await read(page, "loader", "error")).toMatch(/broke later/);
      expect(await page.evaluate(() => window.named("loader").$node.children.length)).toBe(1);
      expect(thrown).toEqual([]);
    });

    test("A fallback that fails too leaves nothing shown and says both", async ({ page }) => {
      await serve(page, {
        "Shell.qml": "import QtQuick\nRectangle { NoSuchThing { } }\n",
        "Default.qml": "import QtQuick\nRectangle { AlsoMissing { } }\n",
      });
      await opened(page, "shellsboth");
      await settled(page);
      expect(await read(page, "loader", "error")).toMatch(/Shell\.qml:2.*NoSuchThing[^]*Default\.qml:2.*AlsoMissing/);
      expect(await read(page, "loader", "status")).toBe(3);
      expect(await read(page, "loader", "item")).toBe(null);
    });

    test("A source whose module does not load falls back and says why", async ({ page }) => {
      const thrown = [];
      page.on("pageerror", (error) => thrown.push(error.message));
      await opened(page, "shellsshown");
      await page.evaluate(() => {
        window.named("loader").source = () => Promise.reject(new Error("module failed"));
        window.flush();
      });
      await until(() => named(page, "loader/default-shell")).toBe(true);
      expect(await read(page, "loader", "error")).toMatch(/module failed/);
      expect(await read(page, "loader", "status")).toBe(2);
      expect(thrown).toEqual([]);
    });

    test("A module that gives no component falls back and says so", async ({ page }) => {
      await opened(page, "shellsshown");
      await page.evaluate(() => {
        window.named("loader").source = () => Promise.resolve({});
        window.flush();
      });
      await until(() => named(page, "loader/default-shell")).toBe(true);
      expect(await read(page, "loader", "error")).toMatch(/no component/);
    });

    test("A fallback whose module does not load leaves nothing shown and says why", async ({ page }) => {
      await opened(page, "shellsshown");
      await page.evaluate(() => {
        const loader = window.named("loader");
        loader.fallback = () => Promise.reject(new Error("fallback failed"));
        window.flush();
      });
      await page.waitForFunction(() => window.named("loader")?.item !== null);
      await page.evaluate(() => {
        window.named("loader").source = () => Promise.reject(new Error("module failed"));
        window.flush();
      });
      await until(() => read(page, "loader", "status")).toBe(3);
      expect(await read(page, "loader", "error")).toMatch(/module failed[^]*fallback failed/);
    });

    test.describe(() => {
      test.use({ told: [[/^ShellLoader: /, /Failed to load resource/, /net::ERR_FAILED/], { option: true }] });

      test("A shell whose compiler does not load falls back and says why", async ({ page }) => {
        const thrown = [];
        page.on("pageerror", (error) => thrown.push(error.message));
        await serve(page, { "Shell.qml": "import QtQuick\nRectangle { }\n" });
        await page.route(/compiler\/index\.js/, (route) => route.abort());
        await opened(page, "shellsshown");
        await page.evaluate(() => {
          window.named("loader").source = "user/Shell.qml";
          window.flush();
        });
        await until(() => read(page, "loader", "error")).toMatch(/^Shell\.qml: cannot compile/);
        await until(() => named(page, "loader/default-shell")).toBe(true);
        expect(await read(page, "loader", "status")).toBe(2);
        expect(thrown).toEqual([]);
      });
    });

    test("A new source is tried and clears the error when it works", async ({ page }) => {
      await serve(page, {
        "Shell.qml": "import QtQuick\nRectangle { NoSuchThing { } }\n",
        "Other.qml": 'import QtQuick\nRectangle { objectName: "other-shell" }\n',
      });
      await opened(page, "shellsfetched");
      await settled(page);
      await page.evaluate(() => {
        window.named("loader").source = "user/Other.qml";
        window.flush();
      });
      await until(() => named(page, "loader/other-shell")).toBe(true);
      expect(await named(page, "default-shell")).toBe(false);
      expect(await read(page, "loader", "error")).toBe("");
      expect(await read(page, "loader", "status")).toBe(1);
    });

    // The web's own: a source resolves over time here, where natively it
    // is read at once. What is shown stays shown until the new shell is
    // made, so the loader never stands empty between the two.
    test("A new source still loading leaves the shell shown in place", async ({ page }) => {
      await opened(page, "shellsshown");
      await page.evaluate(() => {
        const loader = window.named("loader");
        window.shownBefore = loader.item;
        loader.source = () => new Promise((done) => (window.finish = done));
        window.flush();
      });
      await page.waitForFunction(() => typeof window.finish === "function");
      expect(await page.evaluate(() => window.named("loader").item === window.shownBefore)).toBe(true);
      expect(await named(page, "loader/user-shell")).toBe(true);
      await page.evaluate(() => {
        window.finish({});
        window.flush();
      });
      await until(() => named(page, "loader/default-shell")).toBe(true);
      expect(await named(page, "loader/user-shell")).toBe(false);
      expect(await read(page, "loader", "status")).toBe(2);
    });

    test("While a shell the page fetches is compiled, the fallback stands in for it", async ({ page }) => {
      let release;
      const held = new Promise((done) => (release = done));
      await page.route("**/user/Shell.qml", async (route) => {
        await held;
        await route.fulfill({ body: 'import QtQuick\nRectangle { objectName: "user-shell"; width: 50; height: 20 }\n', contentType: "text/plain" });
      });
      await opened(page, "shellsfetched");
      await until(() => named(page, "loader/default-shell")).toBe(true);
      // The source has not answered: the loader says so.
      expect(await read(page, "loader", "status")).toBe(0);
      expect(await read(page, "loader", "error")).toBe("");
      release();
      await until(() => named(page, "loader/user-shell")).toBe(true);
      expect(await named(page, "loader/default-shell")).toBe(false);
      expect(await read(page, "loader", "status")).toBe(1);
    });

    // The application's shell runs while it stands in: what a reader did
    // there is theirs, and the shell that takes its place keeps it where
    // it has the same objects, as a reload keeps a shell's.
    const NOTED = 'import QtQuick\nColumn {\n  objectName: "user-shell"\n  Rectangle { width: 5; height: 5 }\n  Text { id: note; objectName: "note"; text: "first" }\n}\n';

    test("The shell that takes the stand-in's place keeps what a reader did there", async ({ page }) => {
      let release;
      const held = new Promise((done) => (release = done));
      await page.route("**/user/Shell.qml", async (route) => {
        await held;
        await route.fulfill({ body: NOTED, contentType: "text/plain" });
      });
      await opened(page, "shellsstandin");
      await until(() => named(page, "loader/default-shell")).toBe(true);
      await page.evaluate(() => {
        window.named("note").text = "typed";
        window.flush();
      });
      release();
      await until(() => named(page, "loader/user-shell")).toBe(true);
      expect(await named(page, "default-shell")).toBe(false);
      expect(await read(page, "note", "text")).toBe("typed");
      expect(await read(page, "note", "y")).toBe(5);
      expect(await read(page, "loader", "status")).toBe(1);
    });

    test("A source given where the fallback runs keeps what a reader did in it", async ({ page }) => {
      await serve(page, { "Shell.qml": NOTED });
      await opened(page, "shellsnosource");
      await until(() => named(page, "loader/default-shell")).toBe(true);
      await page.evaluate(() => {
        window.named("note").text = "typed";
        window.named("loader").source = "user/Shell.qml";
        window.flush();
      });
      await until(() => named(page, "loader/user-shell")).toBe(true);
      expect(await read(page, "note", "text")).toBe("typed");
      expect(await read(page, "loader", "status")).toBe(1);
    });

    test("A fallback shown stays the same fallback when another source fails", async ({ page }) => {
      await opened(page, "shellsshown");
      await page.evaluate(() => {
        window.named("loader").source = () => Promise.reject(new Error("module failed"));
        window.flush();
      });
      await until(() => named(page, "loader/default-shell")).toBe(true);
      await page.evaluate(() => {
        const loader = window.named("loader");
        window.fallbackBefore = loader.item;
        loader.source = () => Promise.reject(new Error("still failing"));
        window.flush();
      });
      await until(() => read(page, "loader", "error")).toMatch(/still failing/);
      expect(await page.evaluate(() => window.named("loader").item === window.fallbackBefore)).toBe(true);
      expect(await read(page, "loader", "status")).toBe(2);
    });
  });

  // The web's "a reload happens": `reload()` fetches and compiles the
  // source again (A13), and answers the reload's error, or "".
  test.describe("Editing the shell while the application runs", () => {
    test.use({ told: [/^ShellLoader: /] });
    const reload = (page) => page.evaluate(() => window.named("loader").reload());

    // A reload that overtakes the first load takes on what that load would have
    // finished: no one else is left to show the fallback.
    for (const [what, source] of [
      ["cannot be had", "() => Promise.reject(new Error('gone'))"],
      ["cannot be made", "() => Promise.resolve({ default: () => { throw new Error('broken'); } })"],
    ]) {
      test(`A reload before the first load is done shows the fallback when the source ${what}`, async ({ page }) => {
        await opened(page, "shellsfetched");
        await settled(page);
        const said = await page.evaluate(async (source) => {
          const loader = window.named("loader");
          loader.source = eval(source);
          window.flush();
          await loader.reload();
          window.flush();
          return loader.status;
        }, source);
        const FALLBACK = 2;
        expect(said).toBe(FALLBACK);
        expect(await named(page, "default-shell")).toBe(true);
        expect(await read(page, "loader", "error")).not.toBe("");
      });
    }

    // An edit while the first source is still on its way: what the reader
    // did with the shell that stood in, the edited one takes over with.
    test("A reload while the application's own stands in keeps what it holds", async ({ page }) => {
      let asked = 0;
      await page.route("**/user/Shell.qml", async (route) => {
        // The first load's fetch never comes; the reload's does.
        if (++asked === 1) return;
        await route.fulfill({ body: 'import QtQuick\nRectangle { objectName: "user-shell"; width: 50; height: 20 }\n', contentType: "text/plain" });
      });
      await opened(page, "shellsfetched");
      await until(() => named(page, "loader/default-shell")).toBe(true);
      await page.evaluate(() => {
        window.named("loader/default-shell").opacity = 0.5;
      });
      expect(await reload(page)).toBe("");
      expect(await named(page, "loader/user-shell")).toBe(true);
      expect(await named(page, "loader/default-shell")).toBe(false);
      expect(await read(page, "loader", "status")).toBe(1);
      expect(await read(page, "loader/user-shell", "opacity")).toBe(0.5);
    });

    test("Mending the shell's file replaces the fallback", async ({ page }) => {
      await serve(page, { "Shell.qml": "import QtQuick\nRectangle { NoSuchThing { } }\n" });
      await opened(page, "shellsfetched");
      await settled(page);
      await serve(page, { "Shell.qml": 'import QtQuick\nRectangle { objectName: "user-shell" }\n' });
      expect(await reload(page)).toBe("");
      expect(await named(page, "loader/user-shell")).toBe(true);
      expect(await named(page, "default-shell")).toBe(false);
      expect(await read(page, "loader", "error")).toBe("");
    });

    test.describe(() => {
      test.use({ told: [/^ShellLoader: .*the shell at its end/] });

      // There is no loader left to fall back in.
      test("A shell that throws as what it is in goes has no fallback made for it", async ({ page }) => {
        const said = [];
        page.on("console", (message) => /^(standby|ended)/.test(message.text()) && said.push(message.text()));
        await opened(page, "shellsending");
        await until(() => named(page, "ending-shell")).toBe(true);
        said.length = 0;
        await page.evaluate(async () => {
          window.named("root").page.active = false;
          window.flush();
          await new Promise((resolve) => setTimeout(resolve, 50));
          window.flush();
        });
        await until(() => said.length).toBeGreaterThan(0);
        expect(said).toEqual(["ended"]);
      });

      test("A shell that comes when what it was for has gone is not made", async ({ page }) => {
        const said = [];
        page.on("console", (message) => /^(standby|end)/.test(message.text()) && said.push(message.text()));
        await opened(page, "shellsending");
        await until(() => named(page, "ending-shell")).toBe(true);
        await page.evaluate(async () => {
          const { page } = window.named("root");
          page.active = false;
          window.flush();
          await new Promise((resolve) => setTimeout(resolve, 50));
          console.log("end of the first");
          page.active = true;
          window.flush();
          page.active = false;
          window.flush();
          await new Promise((resolve) => setTimeout(resolve, 50));
        });
        await until(() => said.length).toBeGreaterThan(2);
        expect(said).toEqual(["ending made", "ended", "end of the first"]);
      });
    });

    // The reload that made it is no longer wanted when it comes to take the
    // old one's place: what it made goes, and is not left in the loader.
    test("A shell a later reload overtook is ended", async ({ page }) => {
      const ended = [];
      page.on("console", (message) => message.text() === "ended" && ended.push(message.text()));
      await opened(page, "shellsended");
      await settled(page);
      // A source that asks for a reload as it is made: between what the first
      // reload made and its putting it in place.
      const said = await page.evaluate(async () => {
        const loader = window.named("loader");
        const source = loader.source;
        const Shell = source.$component ? source : (await source()).default;
        let armed = false;
        let inner;
        loader.source = () =>
          Promise.resolve({
            default: (data) => {
              if (armed && !inner) inner = loader.reload();
              return Shell(data);
            },
          });
        window.flush();
        await new Promise((done) => setTimeout(done, 50));
        armed = true;
        const outer = await loader.reload();
        return [outer, await inner];
      });
      expect(said).toEqual(["", ""]);
      // The first shell, the one the second reload replaced, the one overtaken.
      await until(() => ended.length).toBe(3);
      expect(await page.evaluate(() => window.named("loader").$node.children.length)).toBe(1);
      expect(await page.evaluate(() => window.named("loader").children.length)).toBe(1);
      expect(await read(page, "loader", "status")).toBe(1);
    });

    // As in reload.spec.js's reloadbadcarry, which is a root's and not a loader's.
    test("A shell whose state cannot be carried is ended, and the old one stays", async ({ page }) => {
      const thrown = [];
      page.on("pageerror", (error) => thrown.push(error.message));
      const ended = [];
      page.on("console", (message) => message.text() === "ended" && ended.push(message.text()));
      await opened(page, "shellsended");
      await settled(page);
      const said = await page.evaluate(async () => {
        const loader = window.named("loader");
        const old = loader.item;
        const source = loader.source;
        const Shell = source.$component ? source : (await source()).default;
        loader.source = () =>
          Promise.resolve({
            default: (data) => {
              const object = Shell(data);
              // Only once it is made: the carrying is what is to fail.
              let armed = false;
              queueMicrotask(() => (armed = true));
              const born = object.$born;
              Object.defineProperty(object, "$born", {
                configurable: true,
                get() {
                  if (armed) throw new Error("carried badly");
                  return born;
                },
              });
              return object;
            },
          });
        window.flush();
        await new Promise((done) => setTimeout(done, 50));
        const kept = loader.item;
        const message = await loader.reload();
        return { message, same: loader.item === kept, old: old !== kept };
      });
      expect(said.message).toMatch(/carried badly/);
      expect(said.same).toBe(true);
      await until(() => ended.length).toBeGreaterThan(0);
      expect(await page.evaluate(() => window.named("loader").$node.children.length)).toBe(1);
      expect(await page.evaluate(() => window.named("loader").children.length)).toBe(1);
      expect(await read(page, "loader", "status")).toBe(1);
      expect(thrown).toEqual([]);
    });

    test("A shell that an edit breaks stays as it was, and the reload says why", async ({ page }) => {
      await serve(page, { "Shell.qml": 'import QtQuick\nRectangle { objectName: "user-shell" }\n' });
      await opened(page, "shellsfetched");
      await settled(page);
      await serve(page, { "Shell.qml": 'import QtQuick\nRectangle { objectName: "user-shell"; NoSuchThing { } }\n' });
      expect(await reload(page)).toMatch(/^Shell\.qml:2:/);
      expect(await named(page, "loader/user-shell")).toBe(true);
      expect(await named(page, "default-shell")).toBe(false);
      expect(await read(page, "loader", "error")).toBe("");
    });

    // Blocks are the site's: the shell only places them, so another shell
    // shows the same blocks with what they hold, and the shell's own items
    // keep what they were given where the new shell has them (A13).
    test("A reloaded shell keeps the blocks' state and its own items'", async ({ page }) => {
      await serve(page, {
        "Shell.qml": 'import QtQuick\nimport Ljos.Blocks\nColumn {\n  Text { id: note; objectName: "note"; text: "first" }\n  Slot { name: "main" }\n}\n',
      });
      await opened(page, "shellsblocks");
      await settled(page);
      await page.evaluate(() => {
        window.objects.counter.add();
        window.objects.counter.add();
        window.named("note").text = "typed";
        window.flush();
      });
      expect(await read(page, "counter-view", "shown")).toBe(2);
      await serve(page, {
        "Shell.qml": 'import QtQuick\nimport Ljos.Blocks\nColumn {\n  Slot { name: "main" }\n  Text { id: note; objectName: "note"; text: "first" }\n}\n',
      });
      expect(await reload(page)).toBe("");
      expect(await read(page, "counter-view", "shown")).toBe(2);
      expect(await read(page, "counter-view", "y")).toBe(0);
      expect(await read(page, "note", "text")).toBe("typed");
      expect(await read(page, "note", "y")).toBe(10);
    });
  });
});
