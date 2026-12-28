// The files of a project that has none but those it was given come in
// versions (`ljos-web/enclosed`): one is tried while the one before it still
// runs, and is taken or refused. What the page made of a file is that
// version's, goes with it, and is never taken for another's.
// `examplefiles.spec.js` has the same of a live code block; here the versions
// are settled one by one, in orders a block seldom gets them in.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, open, test } from "./open.js";

const ROOT = "ljos-example://versions/";
const at = (file) => fileURLToPath(new URL(file, import.meta.url));
const bytes = (file) => [...readFileSync(at(file))];

// `window.enclose(files, told)` tries a version of the project at ROOT and
// answers its settle; `window.compiled(files, more)` does as a compile of a
// project that has other files too (`open`). A file's bytes come as numbers.
async function begin(page, scene) {
  await open(page, `${scene}&files`);
  await page.evaluate(
    async ([enclosed, root]) => {
      const { enclose, giveFiles, release } = await import(enclosed);
      const given = (files) => Object.entries(files).map(([name, text]) => [name, typeof text === "string" ? text : Uint8Array.from(text)]);
      window.enclose = (files, told = {}) => enclose(root, given(files), told);
      window.compiled = (files, more = {}) => giveFiles({ files: new Map(given(files)), ...more }, new URL(more.root ?? root), () => {});
      window.release = (missing) => release(root, missing);
      window.reads = (name, from = root) => window.files.read(from + name).catch((error) => `not read: ${error.message}`);
      window.versions = () => {
        const all = [];
        for (let one = globalThis[Symbol.for("ljos-web/enclosed")].get(root); one; one = one.before) all.push([...one.files.keys()].join(" "));
        return all;
      };
    },
    [`/@fs${at("../enclosed.js")}`, ROOT],
  );
}

test.describe("the text of a file", () => {
  // Another root than the closed project's, which has other files beside it.
  const OPEN = "http://versions.test/";

  test("one given to a compile with other files too does not stand in for a project's own", async ({ page }) => {
    await begin(page, "fileversions");
    const read = await page.evaluate(async () => {
      window.compiled({ "rows.json": "open", "gone.json": "open" })(true);
      const missing = [];
      window.enclose({ "rows.json": "closed" }, { missing: (name) => missing.push(name) })(true);
      return [await window.reads("rows.json"), await window.reads("gone.json"), missing];
    });
    expect(read).toEqual(["closed", "not read: gone.json: No such file or directory", ["gone.json"]]);
  });

  // Each row: the versions tried, one after another on the first, which was
  // taken; how each was settled, in order; what the file reads as then, and
  // how often who reads it was told that it changed: only when it did.
  for (const [what, texts, settled, expected, times] of [
    ["the one before, once both after it were refused, the older first", ["one", "two", "three"], [[1, false], [2, false]], "one", 1],
    ["the one before, once both after it were refused, the newer first", ["one", "two", "three"], [[2, false], [1, false]], "one", 2],
    ["the one taken, though an older one that says the same is refused after it", ["one", "two", "two"], [[2, true], [1, false]], "two", 0],
    ["the one taken, though an older one that says the same was refused before it", ["one", "two", "two"], [[1, false], [2, true]], "two", 0],
    ["the newer one, though the older is taken late", ["one", "two", "three"], [[2, true], [1, true]], "three", 0],
    ["the older one, taken, once the newer is refused", ["one", "two", "three"], [[1, true], [2, false]], "two", 1],
    ["the older one, taken after the newer was refused", ["one", "two", "three"], [[2, false], [1, true]], "two", 1],
  ])
    test(`reads as ${what}`, async ({ page }) => {
      await begin(page, "fileversions");
      const read = await page.evaluate(
        async ([root, texts, settled]) => {
          const versions = texts.map((text, index) => {
            const settle = window.compiled({ "rows.json": text }, { root });
            if (index === 0) settle(true);
            return settle;
          });
          const said = [];
          window.files.watch(`${root}rows.json`, () => said.push(1));
          for (const [version, taken] of settled) versions[version](taken);
          return [await window.reads("rows.json", root), said.length];
        },
        [OPEN, texts, settled],
      );
      expect(read).toEqual([expected, times]);
    });

  test("a host's own text is not taken back by a version tried before it", async ({ page }) => {
    await begin(page, "fileversions");
    const read = await page.evaluate(async (root) => {
      const settle = window.compiled({ "rows.json": "tried" }, { root });
      window.files.provide(`${root}rows.json`, "the host's");
      settle(false);
      return window.reads("rows.json", root);
    }, OPEN);
    expect(read).toBe("the host's");
  });
});

test.describe("a callback of the host's that throws", () => {
  test.use({ told: [/^the host's own$/] });

  test("is said, and leaves the project's files as they are to be", async ({ page }) => {
    await begin(page, "fileversions");
    const heard = [];
    page.on("pageerror", (error) => heard.push(error.message));
    const read = await page.evaluate(async () => {
      const fails = () => {
        throw new Error("the host's own");
      };
      const read = [];
      window.enclose({ "rows.json": "one" }, { enclosed: fails, missing: fails })(true);
      // Asked for, and not there: said of the file, whatever the host makes of it.
      read.push(await window.reads("gone.json"));
      const refused = window.enclose({ "rows.json": "two" }, { enclosed: fails });
      window.files.watch("ljos-example://versions/rows.json", fails);
      const told = [];
      window.files.watch("ljos-example://versions/rows.json", () => told.push("told"));
      refused(false);
      read.push(await window.reads("rows.json"), window.versions(), told);
      return read;
    });
    expect(read).toEqual(["not read: gone.json: No such file or directory", "one", ["rows.json"], ["told"]]);
    // The first version's `enclosed` and its missing file, the second's
    // `enclosed`, the two again of the first given back, and the watcher.
    await expect.poll(() => heard.length).toBe(6);
  });
});

test("a first version that was refused is none a later one is given back to", async ({ page }) => {
  await begin(page, "fileversions");
  const said = await page.evaluate(async () => {
    const said = [];
    window.enclose({ "a.json": "refused" }, { enclosed: () => said.push("first"), missing: (name) => said.push(`first lacks ${name}`) })(false);
    await window.reads("gone.json");
    window.enclose({ "b.json": "refused too" }, { enclosed: () => said.push("second") })(false);
    window.enclose({ "c.json": "taken" }, { enclosed: () => said.push("third") })(true);
    return [said, window.versions()];
  });
  expect(said).toEqual([["first", "first lacks gone.json", "second", "third"], ["c.json"]]);
});

test("who watches a file is told of a first version as it is tried, once, and of the one that follows a refused first", async ({ page }) => {
  await begin(page, "fileversions");
  const said = await page.evaluate(async () => {
    const said = [];
    const watch = (name) => window.files.watch(`ljos-example://versions/${name}`, () => window.reads(name).then((text) => said.push(`${name}: ${text}`)));
    for (const name of ["rows.json", "gone.json"]) watch(name);
    const turn = () => new Promise((done) => setTimeout(done, 20));
    const first = window.enclose({ "rows.json": "one", "gone.json": "there" });
    await turn();
    first(false);
    await turn();
    // Nothing runs that the refused files are kept for.
    const second = window.enclose({ "rows.json": "two" });
    await turn();
    second(true);
    await turn();
    return said;
  });
  expect(said).toEqual(["rows.json: one", "gone.json: there", "gone.json: not read: gone.json: No such file or directory", "rows.json: two"]);
});

// What is watched is an address, and what it reads as changes with more than
// the texts of the names a version has.
test.describe("who watches an address is told when what it reads as changes", () => {
  // `window.watching(...names)` reads each again as it is told, and notes what
  // it read; `window.said()` answers what was noted since it was last asked.
  const watching = async (page) => {
    await begin(page, "fileversions");
    await page.evaluate(() => {
      let said = [];
      window.watching = (...names) => {
        for (const name of names) window.files.watch(`ljos-example://versions/${name}`, () => said.push(window.reads(name).then((text) => `${name}: ${text}`)));
      };
      window.said = () => Promise.all(said.splice(0));
    });
  };

  test("as the first version of two on trial is refused, and the second is the first", async ({ page }) => {
    await watching(page);
    const said = await page.evaluate(async () => {
      window.watching("rows.json", "only.json");
      const first = window.enclose({ "rows.json": "one", "only.json": "one's" });
      const said = [await window.said()];
      const second = window.enclose({ "rows.json": "two" });
      said.push(await window.said());
      first(false);
      said.push(await window.said());
      second(true);
      said.push(await window.said());
      return said;
    });
    expect(said).toEqual([
      ["rows.json: one", "only.json: one's"],
      [],
      ["rows.json: two", "only.json: not read: only.json: No such file or directory"],
      [],
    ]);
  });

  test("as the project's files go", async ({ page }) => {
    await begin(page, "fileversions");
    const told = await page.evaluate(() => {
      const missing = () => {};
      window.enclose({ "rows.json": "one" }, { missing })(true);
      const told = [];
      for (const url of ["ljos-example://versions/rows.json", "ljos-example://versions/gone.json", "ljos-example://another/rows.json"]) window.files.watch(url, () => told.push(url));
      // Another block's project now: its files stay.
      window.release(() => {});
      const before = [...told];
      window.release(missing);
      return [before, told];
    });
    // What was not there may be, once it is looked for where it is.
    expect(told).toEqual([[], ["ljos-example://versions/rows.json", "ljos-example://versions/gone.json"]]);
  });

  test("as a project comes that does not have the file a host gave", async ({ page }) => {
    await watching(page);
    const said = await page.evaluate(async () => {
      window.files.provide("ljos-example://versions/rows.json", "the host's");
      window.watching("rows.json");
      window.compiled({ "Main.qml": "Item {}" }, { closed: true })(true);
      return window.said();
    });
    expect(said).toEqual(["rows.json: not read: rows.json: No such file or directory"]);
  });

  // One file is asked for by more than one address, and none of these is the
  // one `new URL(name, root)` makes of its name.
  for (const [name, ...asked] of [
    ["rows.json", "rows.json?v=1", "rows.json?v=2", "%72ows.json"],
    ["my 100%.json", "my%20100%25.json", "my 100%.json?v=1"],
    ["a#b.json", "a%23b.json"],
    ["a?b.json", "a%3Fb.json", "a%3fb.json?v=1"],
  ])
    test(`whatever address of ${name} that is`, async ({ page }) => {
      await watching(page);
      const said = await page.evaluate(
        async ([name, asked]) => {
          window.watching(...asked);
          window.enclose({ [name]: "one", "other.json": "a" })(true);
          const said = [await window.said()];
          const refused = window.enclose({ [name]: "two" });
          refused(false);
          said.push(await window.said());
          // The same, but for a file nobody watches.
          window.enclose({ [name]: "one", "other.json": "b" })(true);
          said.push(await window.said());
          window.enclose({ [name]: "three" })(true);
          said.push(await window.said());
          return said;
        },
        [name, asked],
      );
      const each = (text) => asked.map((address) => `${address}: ${text}`);
      expect(said).toEqual([each("one"), each("one"), [], each("three")]);
    });

  test("but not of a text a host gives another address of the file, which a server may answer otherwise", async ({ page }) => {
    await begin(page, "fileversions");
    const told = await page.evaluate(() => {
      const told = [];
      for (const url of ["http://versions.test/rows.json", "http://versions.test/rows.json?v=1"]) window.files.watch(url, () => told.push(url));
      window.files.provide("http://versions.test/rows.json", "the host's");
      return told;
    });
    expect(told).toEqual(["http://versions.test/rows.json"]);
  });
});

test("a part still compiling as its project goes gives the page none of its files", async ({ page }) => {
  await page.goto("/compiler.html");
  await page.waitForFunction(() => window.ready);
  const left = await page.evaluate(
    async ([enclosed, root]) => {
      const { release } = await import(enclosed);
      const missing = () => {};
      const files = { "Main.qml": "import QtQuick\nItem {}\n", "Part.qml": "import QtQuick\nItem {}\n", "rows.json": "[]" };
      await window.compiler.compile({ files, entry: "Main.qml", base: root, closed: true, missing });
      // As a ShellLoader's `source` is made, by address.
      const part = globalThis[Symbol.for("ljos-web/enclosed")].get(root).compile("Part.qml");
      release(root, missing);
      return [(await part).diagnostics ?? [], [...globalThis[Symbol.for("ljos-web/files")].given.keys()]];
    },
    [`/@fs${at("../enclosed.js")}`, ROOT],
  );
  expect(left).toEqual([[], []]);
});

test.describe("a model at an address its project comes to after it", () => {
  // The browser's own of an address no server answers, and the model's.
  test.use({ told: [[/ljos-example/, /JsonListModel/], { option: true }] });

  for (const [how, trial] of [
    ["a compile", undefined],
    ["a compile tried", true],
  ])
    test(`has the rows ${how} gives it`, async ({ page }) => {
      await page.goto("/compiler.html");
      await page.waitForFunction(() => window.ready);
      const model = (source) => `import QtQml\nimport Ljos.Models\nQtObject {\n    property alias rows: model\n    property JsonListModel own: JsonListModel { id: model; source: "${source}" }\n}\n`;
      const shown = () => page.evaluate(() => [window.scene.rows.status, window.scene.rows.count]);
      await page.evaluate((text) => window.show({ files: { "Main.qml": text }, entry: "Main.qml" }), model("ljos-example://later/rows.json"));
      await expect.poll(shown, "nothing is there yet").toEqual([3, 0]);
      const made = await page.evaluate(
        async ([text, trial]) => {
          const made = await window.compiler.compile({ files: { "Main.qml": text, "rows.json": '[{"n":1},{"n":2}]' }, entry: "Main.qml", base: "ljos-example://later/", closed: true, trial });
          return [made.diagnostics ?? [], typeof made.settle];
        },
        [model("rows.json"), trial],
      );
      expect(made).toEqual([[], trial ? "function" : "undefined"]);
      await expect.poll(shown, "it is read again").toEqual([1, 2]);
    });
});

const FONT = bytes("assets/boxes.ttf");
const BOLD = bytes("assets/boxes-bold.ttf");

// `font` with each `from` in it written as `to`, which is as long, in the two
// bytes a letter a font's names are in and in the one.
function rewritten(font, from, to) {
  const file = Buffer.from(font);
  for (const wide of [true, false]) {
    const written = (text) => Buffer.from(wide ? text.replace(/./g, "\0$&") : text, "latin1");
    for (let at = file.indexOf(written(from)); at >= 0; at = file.indexOf(written(from), at)) written(to).copy(file, at);
  }
  return [...file];
}

test.describe("a file nothing can be made of", () => {
  test.use({ told: [[/FontLoader: Cannot load font/, /qt\.svg:/, /OTS parsing error/], { option: true }] });

  test("keeps nothing of the tries at it", async ({ page }) => {
    await begin(page, "fileversions");
    // One that is no font, and one the browser turns down once it has read
    // whose it is: its table of tables calls `glyf` something else.
    await page.evaluate((torn) => window.enclose({ "bad.ttf": "bad", "torn.ttf": torn, "bad.svg": "<svg" })(true), rewritten(FONT, "glyf", "gone"));
    // Each try that fails says so, beside what the browser says of a font.
    let failed = 0;
    page.on("console", (message) => /^(?:FontLoader|qt\.svg):/.test(message.text()) && failed++);
    let tried = 0;
    for (const [item, name] of [["one", "bad.ttf"], ["one", "torn.ttf"], ["drawing", "bad.svg"]])
      for (const query of ["", "?a", ""]) {
        await page.evaluate(([item, name]) => {
          window.scene[item].source = name;
          window.flush();
        }, [item, `ljos-example://versions/${name}${query}`]);
        await expect.poll(() => failed, `${name}${query} has failed`).toBe(++tried);
        await page.evaluate((item) => {
          window.scene[item].source = "";
          window.flush();
        }, item);
      }
    const kept = await page.evaluate(() => {
      const { files } = globalThis[Symbol.for("ljos-web/enclosed")].get("ljos-example://versions/");
      return [[...files].map(([name, { ends }]) => [name, [...ends].length]), document.fonts.size];
    });
    expect(kept).toEqual([[["bad.ttf", 0], ["torn.ttf", 0], ["bad.svg", 0]], 0]);
  });
});

test("a font two loaders name otherwise leaves the page with its file, for both", async ({ page }) => {
  await begin(page, "fileversions");
  await page.evaluate((font) => {
    window.enclose({ "own.ttf": font })(true);
    window.scene.one.source = "ljos-example://versions/own.ttf?a";
    window.scene.two.source = "ljos-example://versions/own.ttf?b";
    window.flush();
  }, FONT);
  await expect.poll(() => page.evaluate(() => [window.scene.one.status, window.scene.two.status, document.fonts.size])).toEqual([1, 1, 2]);
  const left = await page.evaluate(() => {
    window.scene.one.source = window.scene.two.source = "";
    window.flush();
    window.enclose({ "other.json": "{}" })(true);
    return document.fonts.size;
  });
  expect(left).toBe(0);
});

test("a picture of text is drawn in the font that is there now, not the one it took the place of", async ({ page }) => {
  await begin(page, "fileversions");
  await page.evaluate(
    async ([font, picture]) => {
      window.enclose({ "own.ttf": font })(true);
      window.scene.one.source = "ljos-example://versions/own.ttf";
      window.flush();
      window.followed = (await import(picture)).follow(window.scene.label, { scale: 1 });
    },
    [FONT, `/@fs${at("../picture.js")}`],
  );
  // How many dots the letter covers: a box 24 wide in the first font, and 32
  // in the second, 44 high.
  const dots = () =>
    page.evaluate(() => {
      const canvas = window.followed.read();
      if (window.scene.one.status !== 1 || !canvas) return null;
      // Read from a copy: one read again and again is to say so when it is made.
      const paper = new OffscreenCanvas(canvas.width, canvas.height).getContext("2d", { willReadFrequently: true });
      paper.drawImage(canvas, 0, 0);
      const { data } = paper.getImageData(0, 0, canvas.width, canvas.height);
      let count = 0;
      for (let at = 3; at < data.length; at += 4) if (data[at] > 127) count++;
      return count;
    });
  await expect.poll(dots).toBe(24 * 44);
  // One tried in its place has a font of another name there: the picture,
  // made anew with it, is still of the text of the one that runs.
  await page.evaluate(async (font) => {
    window.tried = window.enclose({ "own.ttf": font });
    window.scene.two.source = "ljos-example://versions/own.ttf?tried";
    window.flush();
    while (window.scene.two.status !== 1) await new Promise((done) => setTimeout(done, 5));
    window.scene.label.color = "#010101";
    window.flush();
    await new Promise((done) => setTimeout(done, 500));
  }, rewritten(BOLD, "Qml Solid Test", "Qml Solid Othr"));
  expect(await dots()).toBe(24 * 44);
  await page.evaluate(() => {
    window.scene.two.source = "";
    window.tried(false);
    window.flush();
  });
  await page.evaluate((font) => {
    const taken = window.enclose({ "own.ttf": font });
    window.scene.one.source = "";
    window.flush();
    taken(true);
    window.scene.one.source = "ljos-example://versions/own.ttf";
    window.flush();
  }, BOLD);
  await expect.poll(dots).toBe(32 * 44);
});

test("the address a drawing was made for goes with the file it was made of", async ({ page }) => {
  await page.addInitScript(() => {
    window.live = new Set();
    const { createObjectURL, revokeObjectURL } = URL;
    URL.createObjectURL = (of) => {
      const url = createObjectURL.call(URL, of);
      if (of.type === "image/svg+xml") window.live.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => (window.live.delete(url), revokeObjectURL.call(URL, url));
  });
  await begin(page, "fileversions");
  const svg = (colour) => `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="${colour}"/></svg>`;
  const shown = () => page.evaluate(() => [window.scene.drawing.implicitWidth, window.live.size]);
  await page.evaluate((svg) => {
    window.enclose({ "own.svg": svg })(true);
    window.scene.drawing.source = "ljos-example://versions/own.svg";
    window.flush();
  }, svg("red"));
  await expect.poll(shown).toEqual([10, 1]);
  // Taken, and refused, while the drawing of it is on its way.
  await page.evaluate(
    ([taken, refused]) => {
      window.enclose({ "own.svg": taken })(true);
      window.scene.drawing.source = "ljos-example://versions/own.svg?again";
      window.flush();
      const settle = window.enclose({ "own.svg": refused });
      window.scene.drawing.source = "ljos-example://versions/own.svg?tried";
      window.flush();
      settle(false);
      window.scene.drawing.source = "ljos-example://versions/own.svg?back";
      window.flush();
    },
    [svg("green"), svg("blue")],
  );
  await page.evaluate(() => new Promise((done) => setTimeout(done, 300)));
  // One for each of the two names the file that is there was asked by.
  await expect.poll(shown).toEqual([10, 2]);
});

test("what a renderer reads again is the file it was made of, whatever is tried in its place", async ({ page }) => {
  await begin(page, "fileversions");
  const read = await page.evaluate(
    async ([scene]) => {
      const { file } = await import(scene);
      const until = async (record) => {
        while (record.state() === null) await new Promise((done) => setTimeout(done, 5));
        return record.state();
      };
      const took = (bytes) => ({ text: new TextDecoder().decode(bytes), spent() {} });
      window.enclose({ "cube.ktx": "one" })(true);
      const record = file("ljos-example://versions/cube.ktx", "cube", took);
      const first = await until(record);
      const settle = window.enclose({ "cube.ktx": "two" });
      const again = () => new Promise((done) => setTimeout(done, 100)).then(() => record.state());
      first.reread();
      const during = await again();
      settle(false);
      if (during === first) first.reread();
      const after = await again();
      return [first.text, during.text, after.text, after !== first];
    },
    [`/@fs${at("../QtQuick3D/scene.js")}`],
  );
  expect(read).toEqual(["one", "one", "one", true]);
});

// The scene's mesh lies 20 above the ground: the same, as high as said.
const tray = (height) => {
  const mesh = readFileSync(at("scenes/physics/tray.mesh"));
  for (let offset = 0; offset + 4 <= mesh.length; offset += 4) if (mesh.readFloatLE(offset) === 20) mesh.writeFloatLE(height, offset);
  return [...mesh];
};

// The scene of two grounds, its files given by `window.version(mesh, bright)`.
// Answers what lets both balls fall and says how high they come to lie.
async function grounds(page) {
  await open(page, "physicsversions&still&files");
  const enclosed = `/@fs${at("../enclosed.js")}`;
  await page.evaluate(async (enclosed) => {
    const { enclose } = await import(enclosed);
    // Ground as bright all over, four dots by four.
    const heights = async (bright) => {
      const paper = new OffscreenCanvas(4, 4);
      const context = paper.getContext("2d");
      context.fillStyle = `rgb(${bright} ${bright} ${bright})`;
      context.fillRect(0, 0, 4, 4);
      return new Uint8Array(await (await paper.convertToBlob()).arrayBuffer());
    };
    window.version = async (mesh, bright) => enclose("ljos-example://versions/", [["ground.mesh", Uint8Array.from(mesh)], ["ground.png", await heights(bright)]]);
  }, enclosed);
  const falls = async () => {
    await page.evaluate(() => {
      window.scene.lift();
      window.until = window.scene.frames + 200;
    });
    await page.waitForFunction(() => {
      window.clock.advance(16);
      return window.scene.frames >= window.until;
    });
    const { onMesh, onField } = await page.evaluate(() => window.scene.read());
    return [onMesh, onField];
  };
  return falls;
}

test("a body is of the mesh and the heights its files have now", async ({ page }) => {
  const falls = await grounds(page);
  await page.evaluate(async (mesh) => {
    (await window.version(mesh, 0))(true);
    window.scene.mesh.source = "ljos-example://versions/ground.mesh";
    window.scene.heights.source = "ljos-example://versions/ground.png";
    window.flush();
  }, tray(20));
  // The ball's radius is 10; the darkest ground is 50 below its middle.
  expect(await falls()).toEqual([30, -40]);
  await page.evaluate(async (mesh) => (await window.version(mesh, 255))(true), tray(40));
  expect(await falls()).toEqual([50, 60]);
  // And one refused leaves the ground as it was.
  await page.evaluate(async (mesh) => (await window.version(mesh, 0))(false), tray(0));
  expect(await falls()).toEqual([50, 60]);
});

// What the engine made of files, and still holds: the test holds each once
// itself, so none is freed under it and its count can be asked.
async function counted(page) {
  await page.evaluate(async (url) => {
    const { load, top } = await import(url);
    await load();
    const functions = top();
    const cooked = [];
    for (const name of ["CreateConvexMesh", "CreateTriangleMesh", "CreateHeightField"]) {
      const make = functions[name];
      functions[name] = function (...given) {
        const made = make.apply(this, given);
        made.acquireReference();
        cooked.push(made);
        return made;
      };
    }
    window.cooked = () => ({ made: cooked.length, held: cooked.filter((one) => one.getReferenceCount() > 1).length });
  }, `/@fs${at("../QtQuick3D/Physics/engine.js")}`);
}

test("what the engine made of a file goes once no version has it and no body is of it", async ({ page }) => {
  const falls = await grounds(page);
  await counted(page);
  const cooked = () => page.evaluate(() => window.cooked());
  const edit = (height, bright) =>
    page.evaluate(async ([mesh, bright]) => void (window.settle = await window.version(mesh, bright)), [tray(height), bright]);
  const settle = (taken) => page.evaluate((taken) => window.settle(taken), taken);
  await edit(20, 0);
  await settle(true);
  await page.evaluate(() => {
    window.scene.mesh.source = window.scene.hull.source = "ljos-example://versions/ground.mesh";
    window.scene.heights.source = "ljos-example://versions/ground.png";
    window.flush();
  });
  expect(await falls()).toEqual([30, -40]);
  // The triangles, the hull and the heights.
  expect(await cooked()).toEqual({ made: 3, held: 3 });
  for (const step of [1, 2, 3, 4]) {
    await edit(20 + step * 10, step * 51);
    await settle(true);
    expect(await falls(), "each ball lies on the ground of the edit").toEqual([30 + step * 10, step * 20 - 40]);
    expect(await cooked(), "only what the bodies are of is held").toEqual({ made: 3 + step * 3, held: 3 });
  }
  // One that is refused once the bodies were of it leaves nothing either.
  await edit(0, 0);
  expect(await falls()).toEqual([10, -40]);
  await settle(false);
  expect(await falls()).toEqual([70, 40]);
  expect((await cooked()).held).toBe(3);
});

test("what the engine made of a file of the page's own is made once, and stays", async ({ page }) => {
  const falls = await grounds(page);
  await counted(page);
  const cooked = () => page.evaluate(() => window.cooked());
  const give = (...sources) =>
    page.evaluate(([mesh, heights]) => {
      window.scene.mesh.source = mesh;
      window.scene.heights.source = heights;
      window.flush();
    }, sources);
  const own = [`/@fs${at("scenes/physics/tray.mesh")}`, `/@fs${at("scenes/physics/heights.png")}`];
  await give(...own);
  await falls();
  expect(await cooked()).toEqual({ made: 2, held: 2 });
  await give("", "");
  await falls();
  await give(...own);
  await falls();
  expect(await cooked()).toEqual({ made: 2, held: 2 });
});
