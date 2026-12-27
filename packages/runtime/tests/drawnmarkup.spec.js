// A drawing in a text's markup is of the size QtSvg makes of the file, its
// `viewBox` stretched over it, as an Image's is. The browser lays out one
// that says no more than its `viewBox` with no width at all. The numbers are
// what Qt 6.11.2 says and draws of the same scene.
import { fileURLToPath } from "node:url";
import { expect, open, test } from "./open.js";
import { pixels } from "./pixels.js";

const RED = "255 0 0";
const BLUE = "0 0 255";
const YELLOW = "255 204 0";
const WHITE = "255 255 255";

// What is at each point once it is what it is to be, or after a while.
const shows = (page, points) =>
  expect.poll(async () => {
    const seen = await pixels(page, points.map(([at]) => at));
    return points.map(([at], index) => `${at}: ${seen[index]}`);
  }).toEqual(points.map(([at, colour]) => `${at}: ${colour}`));

// The size each text's picture is laid out at, in the order of the scene's
// `texts`.
const laid = (page) =>
  page.evaluate(() =>
    window.scene.texts.map((text) => {
      const box = text.$node.querySelector("img")?.getBoundingClientRect();
      return box && `${box.width}x${box.height}`;
    }),
  );
const address = (page) => page.evaluate(() => window.scene.texts[0].$node.querySelector("img").getAttribute("src"));
const say = (page, markup) =>
  page.evaluate((markup) => {
    window.scene.texts[0].text = markup;
    window.flush();
  }, markup);

test("a drawing in markup is laid out and drawn at Qt's size", async ({ page }) => {
  await open(page, "drawnmarkup");
  await expect
    .poll(() => laid(page))
    .toEqual(["40x10", "80x20", "80x20", "80x40", "90x45", "40x40", "80x80", "20x20", "80x20", "80x20", "40x40", "40x40"]);
  // The rich texts are as wide as their pictures.
  await expect
    .poll(() => page.evaluate(() => window.scene.texts.slice(0, 9).map((text) => text.implicitWidth)))
    .toEqual([40, 80, 80, 80, 90, 40, 80, 20, 80]);
  await shows(page, [
    [[5, 5], RED],
    [[35, 5], YELLOW],
    [[45, 5], WHITE],
    [[105, 10], RED],
    [[175, 10], YELLOW],
    [[185, 10], WHITE],
    [[275, 10], YELLOW],
    // Both sides given stretch it.
    [[303, 3], RED],
    [[377, 37], YELLOW],
    [[85, 90], BLUE],
    [[95, 90], WHITE],
    // So does its own size.
    [[103, 53], BLUE],
    [[137, 87], BLUE],
    [[145, 70], WHITE],
    [[203, 53], BLUE],
    [[277, 127], BLUE],
    [[303, 53], BLUE],
    [[317, 67], BLUE],
    [[325, 60], WHITE],
    [[5, 160], RED],
    [[75, 160], YELLOW],
    [[103, 160], RED],
    [[178, 160], YELLOW],
    [[203, 153], BLUE],
    [[237, 187], BLUE],
    // A TextEdit's.
    [[303, 153], BLUE],
    [[337, 187], BLUE],
  ]);
});

test("it is read once, and the text around it is measured no more once it is in", async ({ page }) => {
  const read = [];
  page.on("request", (request) => request.resourceType() === "fetch" && request.url().endsWith("strip.svg") && read.push(request.url()));
  await open(page, "drawnmarkup");
  await expect.poll(async () => (await laid(page))[0]).toBe("40x10");
  await page.waitForLoadState("networkidle");
  const measures = () =>
    page.evaluate(async () => {
      const address = performance.getEntriesByType("resource").find((entry) => entry.name.includes("/QtQuick/richtext.js")).name;
      return (await import(address)).remembered().measures;
    });
  await expect(async () => {
    const before = await measures();
    await page.waitForTimeout(300);
    expect(await measures()).toBe(before);
  }).toPass();
  expect(read.length).toBe(1);
});

const drawn = (says) => ({
  contentType: "image/svg+xml",
  body: `<svg xmlns="http://www.w3.org/2000/svg" ${says}><rect width="80" height="20" fill="#0000ff"/></svg>`,
});
const file = (says) => drawn(`width="80" height="20px" ${says}`);
const shaped = drawn('viewBox="0 0 80 20"');

test("one that says its size is stretched over the sides the markup gives", async ({ page }) => {
  await page.route("**/said.svg", (route) => route.fulfill(file('viewBox="0 0 80 20"')));
  await open(page, "drawnmarkup");
  await say(page, '<img src="/said.svg" width="80" height="40">');
  await shows(page, [
    [[40, 3], BLUE],
    [[40, 37], BLUE],
  ]);
});

test("one the browser shows as Qt does keeps its address", async ({ page }) => {
  await page.route("**/said.svg", (route) => route.fulfill(file("")));
  await open(page, "drawnmarkup");
  const read = page.waitForResponse((response) => response.url().endsWith("said.svg") && response.request().resourceType() === "fetch");
  await say(page, '<img src="/said.svg">');
  await read;
  await expect.poll(async () => (await laid(page))[0]).toBe("80x20");
  await page.waitForTimeout(200);
  expect(await address(page)).toBe("/said.svg");
});

test("one given both sides in its own shape, to a pixel, is not even read", async ({ page }) => {
  await page.route("**/shaped.svg", (route) => route.fulfill(shaped));
  const read = [];
  page.on("request", (request) => request.url().endsWith("shaped.svg") && read.push(request.resourceType()));
  await open(page, "drawnmarkup");
  await say(page, '<img src="/shaped.svg" width="90" height="23">');
  await expect.poll(async () => (await laid(page))[0]).toBe("90x23");
  await shows(page, [
    [[3, 11], BLUE],
    [[87, 11], BLUE],
  ]);
  await page.waitForLoadState("networkidle");
  expect(await address(page)).toBe("/shaped.svg");
  expect(new Set(read)).toEqual(new Set(["image"]));
});

// A visitor's shell is shown, told to the page's own instance of the guard.
const shell = (page) =>
  page.evaluate(async () => {
    const address = performance.getEntriesByType("resource").find(({ name }) => /\/guard\.js/.test(name)).name;
    (await import(address)).zoneShows({});
  });
const reads = (page) => {
  const read = [];
  page.on("request", (request) => request.resourceType() === "fetch" && request.url().includes(".svg") && read.push(request.url()));
  return read;
};

// What the site gives its own text is what the browser has begun with; a file
// read for it once a shell is shown would be markup loading one
// (docs/LJOS_WEB.md A9), from the site itself too.
test("none is read once a dropped shell is shown, though the browser has it", async ({ page }) => {
  const read = reads(page);
  let give;
  const given = new Promise((resolve) => (give = resolve));
  let asked = false;
  await page.route("**/QtQuick/drawnmarkup.js*", async (route) => {
    asked = true;
    await given;
    await route.continue();
  });
  await open(page, "drawnmarkup");
  await expect.poll(() => asked).toBe(true);
  await shell(page);
  const came = page.waitForResponse((response) => response.url().includes("/QtQuick/drawnmarkup.js"));
  give();
  await (await came).finished();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
  expect(read).toEqual([]);
});

test("none is read again once a dropped shell is shown, though its file is saved", async ({ page }) => {
  const read = reads(page);
  await page.goto("/?scene=drawnmarkup&files");
  await page.waitForFunction(() => window.ready);
  await expect.poll(async () => (await laid(page))[0]).toBe("40x10");
  await page.waitForLoadState("networkidle");
  const before = read.length;
  await shell(page);
  await page.evaluate(() => window.files.changed(window.scene.served("strip")));
  await page.waitForTimeout(300);
  expect(read.length).toBe(before);
});

// Off the page an element is in no list the document has.
const offPage = async (page) => {
  await page.route("**/shaped.svg", (route) => route.fulfill(shaped));
  await open(page, "drawnmarkup");
  await page.evaluate(() => {
    window.host = document.getElementById("scene");
    window.host.remove();
  });
};
const backOnPage = async (page) => {
  await page.evaluate(() => document.body.prepend(window.host));
  await expect.poll(async () => (await laid(page))[0]).toBe("80x20");
  await shows(page, [
    [[3, 10], BLUE],
    [[77, 10], BLUE],
  ]);
};
const wide = (page, index) => page.evaluate((index) => window.scene.texts[index].implicitWidth, index);

test("one in a text that is off the page is at Qt's size once the text is on it", async ({ page }) => {
  await offPage(page);
  await say(page, '<img src="/shaped.svg">');
  await expect.poll(() => wide(page, 0)).toBe(80);
  await backOnPage(page);
});

test("one that loads only once its text is on the page is at Qt's size, though another was before it", async ({ page }) => {
  await offPage(page);
  await page.evaluate(() => {
    const [first, second] = window.scene.texts;
    first.text = '<img src="/shaped.svg" loading="lazy">';
    second.text = '<img src="/shaped.svg">';
    window.flush();
  });
  await expect.poll(() => wide(page, 1)).toBe(80);
  await backOnPage(page);
});

test("a file saved is drawn as it is now", async ({ page }) => {
  let colour = "0000ff";
  let high = 20;
  await page.route("**/saved.svg", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 ${high}"><rect width="80" height="${high}" fill="#${colour}"/></svg>`,
    }),
  );
  await page.goto("/?scene=drawnmarkup&files");
  await page.waitForFunction(() => window.ready);
  await say(page, '<img src="/saved.svg">');
  await expect.poll(async () => (await laid(page))[0]).toBe("80x20");
  for (const [next, size] of [["ffcc00", 40], ["ff0000", 30]]) {
    colour = next;
    high = size;
    await page.evaluate(() => window.files.changed("/saved.svg"));
    await expect.poll(async () => (await laid(page))[0]).toBe(`80x${size}`);
    await expect.poll(() => page.evaluate(() => window.scene.texts[0].implicitWidth)).toBe(80);
    await shows(page, [[[40, size - 3], next === "ff0000" ? RED : YELLOW]]);
  }
  // And in a text that shows it from now on.
  await page.evaluate(() => {
    window.scene.texts[1].text = '<img src="/saved.svg" width="80">';
    window.flush();
  });
  await expect.poll(async () => (await laid(page))[1]).toBe("80x30");
});

// A file on the server: as tall as `high` says when it is asked for. While it
// is `held`, what the runtime reads of it waits for its turn (`answer`), and
// what the browser loads of it does not.
const onServer = async (page, name) => {
  const file = { high: 20, held: false, waiting: [] };
  await page.route(`**/${name}.svg`, async (route) => {
    const answer = drawn(file.high ? `viewBox="0 0 80 ${file.high}"` : "");
    if (file.held && route.request().resourceType() === "fetch") await new Promise((go) => file.waiting.push(go));
    await route.fulfill(answer);
  });
  file.save = (high) => {
    file.high = high;
    return page.evaluate((name) => window.files.changed(`/${name}.svg`), name);
  };
  // The `index`th read that waits is answered, and the page has done with it.
  file.answer = async (index) => {
    await expect.poll(() => file.waiting.length).toBeGreaterThan(index);
    const came = page.waitForResponse((response) => response.url().endsWith(`/${name}.svg`));
    file.waiting[index]();
    await (await came).finished();
    await page.waitForTimeout(100);
  };
  return file;
};
const withFiles = async (page) => {
  await page.goto("/?scene=drawnmarkup&files");
  await page.waitForFunction(() => window.ready);
};
const tall = async (page, index) => (await laid(page))[index];
const show = (page, index, markup) =>
  page.evaluate(
    ({ index, markup }) => {
      window.scene.texts[index].text = markup;
      window.flush();
    },
    { index, markup },
  );

test("the last of two saves is what is drawn, though the first is read after it", async ({ page }) => {
  const file = await onServer(page, "twice");
  await withFiles(page);
  await show(page, 0, '<img src="/twice.svg">');
  await expect.poll(() => tall(page, 0)).toBe("80x20");
  file.held = true;
  await file.save(40);
  await expect.poll(() => file.waiting.length).toBe(1);
  await file.save(30);
  await file.answer(1);
  await expect.poll(() => tall(page, 0)).toBe("80x30");
  await file.answer(0);
  await show(page, 1, '<img src="/twice.svg" >');
  await expect.poll(() => tall(page, 1)).toBe("80x30");
  expect(await tall(page, 0)).toBe("80x30");
});

test("a file saved changes no picture of another that was the same as it", async ({ page }) => {
  const one = await onServer(page, "one");
  await onServer(page, "other");
  await withFiles(page);
  await show(page, 0, '<img src="/one.svg">');
  await show(page, 1, '<img src="/other.svg">');
  await expect.poll(() => tall(page, 0)).toBe("80x20");
  await expect.poll(() => tall(page, 1)).toBe("80x20");
  await page.waitForLoadState("networkidle");
  await one.save(40);
  await expect.poll(() => tall(page, 0)).toBe("80x40");
  expect(await tall(page, 1)).toBe("80x20");
});

// A file read again may be one whose address the browser is to have back: here
// one that says no size, which is none of Qt's.
test("no picture is given its file's address back once a dropped shell is shown", async ({ page }) => {
  const file = await onServer(page, "back");
  await withFiles(page);
  await show(page, 0, '<img src="/back.svg">');
  await expect.poll(() => tall(page, 0)).toBe("80x20");
  file.held = true;
  await file.save(0);
  await expect.poll(() => file.waiting.length).toBe(1);
  // The text itself is made again then, and shows none.
  const kept = await page.evaluateHandle(() => window.scene.texts[0].$node.querySelector("img"));
  await shell(page);
  await file.answer(0);
  expect(await kept.evaluate((image) => image.getAttribute("src"))).toMatch(/^data:/);
});

test.describe("a file taken off the server", () => {
  test.use({ told: [/status of 404/] });

  // As an Image shows the one it had.
  test("stays as it was drawn, in a text that shows it from then on too", async ({ page }) => {
    const file = await onServer(page, "taken");
    await withFiles(page);
    await show(page, 0, '<img src="/taken.svg">');
    await expect.poll(() => tall(page, 0)).toBe("80x20");
    await page.route("**/taken.svg", (route) => route.fulfill({ status: 404 }));
    const gone = page.waitForResponse((response) => response.url().endsWith("/taken.svg") && response.status() === 404);
    await file.save(40);
    await gone;
    await show(page, 1, '<img src="/taken.svg" >');
    await expect.poll(() => tall(page, 1)).toBe("80x20");
    expect(await tall(page, 0)).toBe("80x20");
  });
});

const collected = async (page) => {
  const session = await page.context().newCDPSession(page);
  await session.send("HeapProfiler.collectGarbage");
  await session.detach();
};

// 150 drawings that are nowhere else, each shown in one text after the other,
// and then none; what is held only by what is gone is collected. One given
// both `sides` in its own shape is left to the browser.
const passBy = async (page, name = "passing", sides = "") => {
  await page.evaluate(
    async ({ name, sides }) => {
      const [text] = window.scene.texts;
      window.passed ??= 0;
      for (const last = window.passed + 150; window.passed < last; window.passed++) {
        text.text = `<img src="/${name}-${window.passed}.svg" ${sides}>`;
        window.flush();
        await new Promise((resolve) => setTimeout(resolve, 8));
      }
    },
    { name, sides },
  );
  await expect.poll(() => address(page)).toMatch(sides ? /\.svg$/ : /^data:/);
  await show(page, 0, "");
  await collected(page);
};

test("a page that shows ever more drawings lets those go that no text shows", async ({ page }) => {
  await page.addInitScript(() => {
    window.made = [];
    const adopt = Document.prototype.adoptNode;
    Document.prototype.adoptNode = function (node) {
      const adopted = adopt.call(this, node);
      for (const image of adopted.querySelectorAll("img")) window.made.push([image.getAttribute("src"), new WeakRef(image)]);
      return adopted;
    };
  });
  await page.route(/\/(passing|sided)-.*\.svg/, (route) => route.fulfill(shaped));
  await withFiles(page);
  await page.waitForLoadState("networkidle");
  const watched = () => page.evaluate(() => globalThis[Symbol.for("ljos-web/files")].readers.size);
  const alive = (name) => page.evaluate((name) => window.made.filter(([src, image]) => src.startsWith(`/${name}-`) && image.deref()).length, name);
  const before = await watched();
  await passBy(page, "sided", 'width="80" height="20"');
  const left = await alive("sided");
  expect(await watched()).toBe(before);
  for (let round = 0; round < 2; round++) await passBy(page);
  // Of 300, as many as are known before those that are gone are looked for,
  // and no more images than of those nothing is made of: some that the
  // measures at hand keep, and what the collector has yet to see to.
  expect((await watched()) - before).toBeLessThanOrEqual(256);
  expect(await alive("passing")).toBeLessThanOrEqual(left + 16);
});

// How many strings of the page's have what was made of the file in them, that
// says `mark`.
const kept = async (page, mark) => {
  const session = await page.context().newCDPSession(page);
  await session.send("HeapProfiler.collectGarbage");
  const parts = [];
  session.on("HeapProfiler.addHeapSnapshotChunk", ({ chunk }) => parts.push(chunk));
  await session.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
  await session.detach();
  const { snapshot, nodes, strings } = JSON.parse(parts.join(""));
  const { node_fields: fields } = snapshot.meta;
  let count = 0;
  for (let index = fields.indexOf("name"); index < nodes.length; index += fields.length) {
    const name = strings[nodes[index]];
    if (/data:image\/svg/.test(name) && name.includes(mark)) count++;
  }
  return count;
};

test("a drawing saved over and over is kept as it is, not as it was each time", async ({ page }) => {
  let high = 20;
  await page.route("**/over.svg", (route) => route.fulfill(drawn(`id="marked" viewBox="0 0 80 ${high}"`)));
  await withFiles(page);
  await show(page, 0, '<img src="/over.svg">');
  // By its `type`: Chromium keeps each source that says a `media`.
  await show(page, 1, '<p><picture><source type="image/none" srcset="/never.svg"><img src="/over.svg"></picture></p>');
  for (; high < 100; ) {
    await expect.poll(() => tall(page, 0), { intervals: [5] }).toBe(`80x${high}`);
    await expect.poll(() => tall(page, 1), { intervals: [5] }).toBe(`80x${high}`);
    high++;
    await page.evaluate(() => window.files.changed("/over.svg"));
  }
  // Of 80 saves.
  expect(await kept(page, "marked")).toBeLessThan(20);
});

// Its sides are the drawing's own, so nothing is asked for it, and only the
// other of the two is what a drawing was known by.
test("one given its sides is drawn as it is saved, though the text that had it read is gone", async ({ page }) => {
  await page.route("**/passing-*.svg", (route) => route.fulfill(shaped));
  const file = await onServer(page, "sides");
  await withFiles(page);
  await show(page, 0, '<img src="/sides.svg">');
  await show(page, 1, '<img src="/sides.svg" width="80" height="20">');
  await expect.poll(() => tall(page, 0)).toBe("80x20");
  await shows(page, [[[140, 15], BLUE]]);
  for (let round = 0; round < 2; round++) await passBy(page);
  await file.save(40);
  // The lower half of it is empty now.
  await shows(page, [
    [[140, 5], BLUE],
    [[140, 15], WHITE],
  ]);
});

test("one that loads only after two saves is drawn as it is now", async ({ page }) => {
  const file = await onServer(page, "late");
  await withFiles(page);
  await show(page, 0, '<img src="/late.svg">');
  await expect.poll(() => tall(page, 0)).toBe("80x20");
  await page.evaluate(() => {
    window.host = document.getElementById("scene");
    window.host.remove();
  });
  await show(page, 1, '<img src="/late.svg" loading="lazy">');
  for (const high of [40, 30]) {
    await file.save(high);
    await expect.poll(() => page.evaluate(() => window.scene.texts[0].$node.querySelector("img").naturalHeight)).toBe(high);
  }
  await page.evaluate(() => document.body.prepend(window.host));
  await expect.poll(() => tall(page, 1)).toBe("80x30");
});

test.describe("where the page could not be given what was made of one", () => {
  test.use({ told: [/no list of them/] });

  test("the console says why, when it is first read and when it is saved", async ({ page }) => {
    const said = [];
    page.on("console", (message) => message.type() === "error" && said.push(message.text()));
    const thrown = [];
    page.on("pageerror", (error) => thrown.push(error.message));
    const file = await onServer(page, "thrown");
    await withFiles(page);
    await expect.poll(async () => (await laid(page))[0]).toBe("40x10");
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => {
      document.querySelectorAll = () => {
        throw new Error("no list of them");
      };
    });
    await show(page, 0, '<img src="/thrown.svg">');
    await expect.poll(() => said.length + thrown.length).toBe(1);
    await file.save(40);
    await expect.poll(() => said.length + thrown.length).toBe(2);
    expect(thrown).toEqual([]);
  });
});

test("one that is let go of while it is read is drawn as it is when it is shown again", async ({ page }) => {
  await page.route("**/passing-*.svg", (route) => route.fulfill(shaped));
  const file = await onServer(page, "left");
  await withFiles(page);
  file.held = true;
  await show(page, 0, '<img src="/left.svg">');
  await expect.poll(() => file.waiting.length).toBe(1);
  for (let round = 0; round < 2; round++) await passBy(page);
  file.held = false;
  file.high = 40;
  await show(page, 1, '<img src="/left.svg" >');
  await expect.poll(() => tall(page, 1)).toBe("80x40");
  await file.answer(0);
  await show(page, 2, '<img  src="/left.svg">');
  await expect.poll(() => tall(page, 2)).toBe("80x40");
  expect(await tall(page, 1)).toBe("80x40");
});

// Those that pass keep their addresses, and are two to a text: nothing but its
// being let go of drops the markup made with the address it was shown from.
const letGo = async (page) => {
  await page.route("**/plain-*.svg", (route) => route.fulfill(file("")));
  await show(page, 0, '<img src="/heard.svg">');
  await expect.poll(() => tall(page, 0)).toBe("80x20");
  await page.waitForLoadState("networkidle");
  await show(page, 0, "");
  await collected(page);
  const passed = await page.evaluate(async () => {
    const { readers } = globalThis[Symbol.for("ljos-web/files")];
    const [text] = window.scene.texts;
    let count = 0;
    for (; count < 200 && readers.has(`${location.origin}/heard.svg`); count++) {
      text.text = `<img src="/plain-${count}.svg"><img src="/plain-${count}-too.svg">`;
      window.flush();
      await new Promise((resolve) => setTimeout(resolve, 8));
    }
    return count;
  });
  expect(passed).toBeLessThan(200);
};

// An address that starts as those this runtime makes do, and that it never made.
test("one is let go of on a page with a picture whose address cannot be read", async ({ page }) => {
  await onServer(page, "heard");
  await withFiles(page);
  await show(page, 1, '<img src="data:image/svg+xml;qq-src=%,x">');
  await letGo(page);
});

test("one that was let go of is heard of once the same markup shows it again", async ({ page }) => {
  const heard = await onServer(page, "heard");
  await withFiles(page);
  await letGo(page);
  await show(page, 0, '<img src="/heard.svg">');
  await expect.poll(() => tall(page, 0)).toBe("80x20");
  await page.waitForLoadState("networkidle");
  await heard.save(40);
  await expect.poll(() => tall(page, 0)).toBe("80x40");
});

// No server has it, and the browser would say so in the console.
test("one of a project that has gone is asked of nobody", async ({ page }) => {
  await open(page, "drawnmarkup");
  await page.evaluate(
    async ([enclosed, drawing]) => {
      const { enclose, release } = await import(enclosed);
      const missing = () => {};
      enclose("ljos-example://gone/", [["drawn.svg", drawing]], { missing });
      window.leave = () => release("ljos-example://gone/", missing);
    },
    [`/@fs${fileURLToPath(new URL("../enclosed.js", import.meta.url))}`, shaped.body],
  );
  await say(page, '<img src="ljos-example://gone/drawn.svg">');
  await expect.poll(async () => (await laid(page))[0]).toBe("80x20");
  await page.evaluate(() => window.leave());
  await page.waitForTimeout(200);
  expect((await laid(page))[0]).toBe("80x20");
});

test("the one a picture falls back on is at Qt's size, and no other of it", async ({ page }) => {
  await open(page, "drawnmarkup");
  const strip = await page.evaluate(() => window.scene.served("strip"));
  const tall = await page.evaluate(() => window.scene.served("tall"));
  await say(page, `<p><picture><source media="(max-width: 1px)" srcset="${tall}"><img src="${strip}"></picture></p>`);
  await expect.poll(async () => (await laid(page))[0]).toBe("40x10");
  await say(page, `<p><picture><source media="(min-width: 1px)" srcset="${tall}"><img src="/never.svg"></picture></p>`);
  await expect.poll(async () => (await laid(page))[0]).toBe("40x40");
  await page.waitForTimeout(200);
  expect(await address(page)).toBe("/never.svg");
});

test.describe("on a page whose policy takes no picture the page has made", () => {
  test.use({ told: [/Content Security Policy/] });

  test("each is drawn as the browser has it", async ({ page }) => {
    await page.goto(`/?scene=drawnmarkup&policy=${encodeURIComponent("img-src 'self'")}`);
    await page.waitForFunction(() => window.ready);
    const read = page.waitForResponse((response) => response.url().endsWith("strip.svg?mine") && response.request().resourceType() === "fetch");
    await say(page, `<img src="${await page.evaluate(() => window.scene.served("strip"))}?mine" width="80">`);
    await read;
    await page.waitForTimeout(200);
    expect((await laid(page))[0]).toBe("80x20");
    expect(await address(page)).toMatch(/strip\.svg\?mine$/);
    expect(await page.evaluate(() => window.scene.texts[0].$node.querySelector("img").naturalWidth)).toBeGreaterThan(0);
  });
});

test.describe("one that could not be read", () => {
  test.use({ told: [/status of 503/] });

  test("is read again for a text that shows it a minute later, and not before", async ({ page }) => {
    let reads = 0;
    await page.route("**/shaped.svg", (route) => {
      if (route.request().resourceType() === "fetch" && reads++ === 0) return route.fulfill({ status: 503 });
      return route.fulfill(shaped);
    });
    await page.clock.install();
    await open(page, "drawnmarkup");
    const show = (markup) =>
      page.evaluate((markup) => {
        for (const text of ["", markup]) {
          window.scene.texts[0].text = text;
          window.flush();
        }
      }, markup);
    await show('<img src="/shaped.svg">');
    await expect.poll(() => reads).toBe(1);
    await show('<p><img src="/shaped.svg"></p>');
    await page.waitForTimeout(300);
    expect(reads).toBe(1);
    await page.clock.fastForward(61_000);
    await show('<b><img src="/shaped.svg"></b>');
    await expect.poll(async () => (await laid(page))[0]).toBe("80x20");
    expect(reads).toBe(2);
  });
});

test.describe("where what makes them could not be loaded", () => {
  test.use({ told: [[/net::ERR_FAILED/, /dynamically imported module/], { option: true }] });

  test("each is drawn as the browser has it, and the console says why", async ({ page }) => {
    const said = [];
    page.on("console", (message) => message.type() === "error" && said.push(message.text()));
    const thrown = [];
    page.on("pageerror", (error) => thrown.push(error.message));
    await page.route("**/QtQuick/drawnmarkup.js*", (route) => route.abort());
    await open(page, "drawnmarkup");
    await expect.poll(async () => (await laid(page)).slice(1, 3)).toEqual(["80x20", "80x20"]);
    await expect.poll(() => said.join("\n")).toMatch(/Failed to fetch dynamically imported module.*drawnmarkup\.js/);
    expect(thrown).toEqual([]);
  });
});

test.describe("one no page may read", () => {
  test.use({ told: [/net::ERR_FAILED/] });

  test("is drawn as the browser has it", async ({ page }) => {
    await page.route("**/strip.svg", (route) => (route.request().resourceType() === "fetch" ? route.abort() : route.continue()));
    await open(page, "drawnmarkup");
    await expect.poll(async () => (await laid(page)).slice(1, 3)).toEqual(["80x20", "80x20"]);
    await shows(page, [[[105, 10], RED]]);
  });
});
