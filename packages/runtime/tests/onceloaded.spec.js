// A picture is painted with what was loaded of it. A browser keeps a picture
// only as long as it likes, and asks for it again when a style names its
// address after that: an item that says its picture is there would be blank
// until the second answer. So the browser is made to forget the pictures
// between their load and their first painting, and each address is answered
// once: any later request waits for as long as the test runs.
import { readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { expect, open, test } from "./open.js";
import { pixels } from "./pixels.js";

const RED = "255 0 0";
const READY = 1;
const LOADING = 2;
const ERROR = 3;
const DRAWING = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#ff0000"/></svg>`;
const flag = () => readFile(new URL("./assets/flag.png", import.meta.url));

// The middle of each one's left half, by its file.
const MIDDLES = {
  "plain.png": [10, 10],
  "tiled.png": [60, 10],
  "named.png": [110, 10],
  "drawing.svg": [160, 10],
  "packed.svgz": [210, 10],
  "border.png": [10, 60],
  "icon.png": [60, 60],
  "tinted.png": [110, 60],
  "patch.png": [160, 60],
  "mask.png": [210, 60],
};

// The scene in the whole of `page`, and in a frame that has the page's text in
// its `srcdoc`: such a page's address is `about:srcdoc`, which is on no server,
// and it reads what the page around it may.
const framed = async (page) => {
  await open(page, "oneload");
  await page.evaluate(async () => {
    const text = await (await fetch("/")).text();
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;left:0;top:0;width:400px;height:300px;border:0";
    frame.srcdoc = text.replace("<meta", '<html data-asked="scene=onceloaded"><meta');
    document.body.append(frame);
  });
  const [frame] = page.mainFrame().childFrames();
  await frame.waitForFunction(() => window.ready);
  return frame;
};
const whole = async (page) => {
  await open(page, "onceloaded");
  return page;
};

for (const [where, opened] of [["", whole], [", in a frame's `srcdoc` too", framed]])
  test(`a picture is painted with what was loaded of it, not with another load${where}`, async ({ page }) => {
    const answers = {
      png: { contentType: "image/png", body: await flag() },
      svg: { contentType: "image/svg+xml", body: DRAWING },
      svgz: { contentType: "application/octet-stream", body: gzipSync(DRAWING) },
    };
    const asked = [];
    await page.route("**/once/*", (route) => {
      const file = new URL(route.request().url()).pathname.split("/").pop();
      const first = !asked.includes(file);
      asked.push(file);
      if (first) return route.fulfill(answers[file.split(".").pop()]);
    });
    const shown = await opened(page);
    await shown.evaluate(() => (window.scene.from = "/once"));
    await expect.configure({ soft: true }).poll(() => shown.evaluate(() => window.scene.statuses()), { timeout: 5000 }).toEqual(Array(10).fill(READY));
    await page.evaluate(() => new Promise((painted) => requestAnimationFrame(() => requestAnimationFrame(painted))));
    await (await page.context().newCDPSession(page)).send("Network.clearBrowserCache");
    await shown.evaluate(() => window.scene.show());
    const names = Object.keys(MIDDLES);
    // A frame may be painted a moment after the page around it. What is asked
    // for again stays blank for as long as this looks.
    const painted = async () => {
      const seen = await pixels(page, Object.values(MIDDLES));
      return Object.fromEntries(names.map((name, at) => [name, seen[at]]));
    };
    await expect.configure({ soft: true }).poll(painted, { timeout: 5000 }).toEqual(Object.fromEntries(names.map((name) => [name, RED])));
    // The unseen `<img>` of a named picture has its address, for what reads
    // the page's HTML: a request of its own where nothing may be kept.
    expect(asked.toSorted()).toEqual([...names, "named.png"].toSorted());
  });

// `scene.from = url`, and how the picture's load ends.
async function shows(page, url) {
  await page.evaluate((url) => (window.scene.from = url), url);
  await expect.poll(() => page.evaluate(() => window.scene.status), { timeout: 5000 }).not.toBe(LOADING);
  return page.evaluate(() => window.scene.status);
}

// What is asked for at `where`, in the order it is, each given `answer`.
async function served(page, where, answer) {
  const asked = [];
  await page.route(where, (route) => {
    asked.push(route.request().url().split("/").pop());
    return route.fulfill(answer);
  });
  return asked;
}

test.describe("a picture that is not there is asked for once", () => {
  test.use({ told: [/status of 404/] });
  for (const file of ["gone.png", "gone.svg", "gone.svgz"])
    test(file, async ({ page }) => {
      const asked = await served(page, "**/once/*", { status: 404, body: "" });
      await open(page, "oneload");
      expect(await shows(page, `/once/${file}`)).toBe(ERROR);
      expect(asked).toEqual([file]);
    });
});

test("a picture from elsewhere, which the page may not read, is asked for once", async ({ page }) => {
  const asked = await served(page, "http://elsewhere.invalid/*", { contentType: "image/png", body: await flag() });
  await open(page, "oneload");
  expect(await shows(page, "http://elsewhere.invalid/flag.png")).toBe(READY);
  expect(await pixels(page, [[10, 10]])).toEqual([RED]);
  expect(asked).toEqual(["flag.png"]);
});

test("a Canvas draws the picture an Image has, not one of its own", async ({ page }) => {
  const asked = await served(page, "**/once/*", { contentType: "image/png", body: await flag() });
  await open(page, "oneload");
  expect(await shows(page, "/once/flag.png")).toBe(READY);
  await page.evaluate(() => window.scene.paint());
  await page.evaluate(() => new Promise((painted) => requestAnimationFrame(() => requestAnimationFrame(painted))));
  // At the first painting, the pattern of it too, and nothing came since.
  expect(await page.evaluate(() => [window.scene.pattern, window.scene.told])).toEqual([true, 0]);
  expect(await pixels(page, [[110, 10], [150, 10]])).toEqual([RED, RED]);
  expect(asked).toEqual(["flag.png"]);
});

test("the `<img>` of a named picture is not the last one's while the next is loaded", async ({ page }) => {
  const body = await flag();
  let answer;
  const held = new Promise((resolve) => (answer = resolve));
  await page.route("**/once/*", async (route) => {
    if (route.request().url().endsWith("two.png")) await held;
    return route.fulfill({ contentType: "image/png", body });
  });
  await open(page, "oneload");
  await page.evaluate(() => (window.scene.name = "A flag"));
  expect(await shows(page, "/once/one.png")).toBe(READY);
  const said = () => page.evaluate(() => document.querySelector("img.qq-picture").getAttribute("src"));
  expect(await said()).toMatch(/\/once\/one\.png$/);
  await page.evaluate(() => (window.scene.from = "/once/two.png"));
  expect(await said()).toBe(null);
  answer();
  await expect.poll(said).toMatch(/\/once\/two\.png$/);
});

// The page's policy is `policy` too, from now on.
const under = (page, policy) =>
  page.evaluate((policy) => {
    const said = document.createElement("meta");
    said.httpEquiv = "Content-Security-Policy";
    said.content = policy;
    document.head.append(said);
  }, policy);

// Each way a page can say so: what it may show, and what it may read.
for (const policy of ["img-src 'self' data:", "connect-src 'none'"])
  test.describe(`a page whose policy is ${policy}`, () => {
    test.use({ told: [/Content Security Policy/] });
    test("shows its pictures by their addresses", async ({ page }) => {
      await served(page, "**/once/*.png", { contentType: "image/png", body: await flag() });
      await served(page, "**/once/*.svg", { contentType: "image/svg+xml", body: DRAWING });
      await open(page, "oneload");
      await under(page, policy);
      for (const file of ["flag.png", "flag.svg"]) {
        expect(await shows(page, `/once/${file}`)).toBe(READY);
        expect(await pixels(page, [[10, 10]])).toEqual([RED]);
      }
    });
  });

// What a page may read and may show, it is shown: that the address itself is
// one no `<img>` may name says nothing of what is made here of the file.
test("a page that may read its pictures and show what it made shows them", async ({ page }) => {
  await served(page, "**/once/*", { contentType: "image/png", body: await flag() });
  await open(page, "oneload");
  await under(page, "img-src data: blob:");
  expect(await shows(page, "/once/flag.png")).toBe(READY);
  expect(await pixels(page, [[10, 10]])).toEqual([RED]);
});

test.describe("the files kept", () => {
  // How many the page holds, by the addresses it made for them.
  const holding = (page) => page.evaluate(() => window.holding.size);

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.holding = new Set();
      const { createObjectURL, revokeObjectURL } = URL;
      URL.createObjectURL = (file) => {
        const url = createObjectURL.call(URL, file);
        window.holding.add(url);
        return url;
      };
      URL.revokeObjectURL = (url) => {
        window.holding.delete(url);
        revokeObjectURL.call(URL, url);
      };
    });
  });

  test("a load of an item's own is let go of once the item shows another", async ({ page }) => {
    await served(page, "**/once/*", { contentType: "image/png", body: await flag() });
    await open(page, "oneload");
    await page.evaluate(() => (window.scene.kept = false));
    const before = await holding(page);
    for (const file of ["one.png", "two.png", "three.png"]) expect(await shows(page, `/once/${file}`)).toBe(READY);
    expect(await holding(page)).toBe(before + 1);
    await page.evaluate(() => (window.scene.from = ""));
    await expect.poll(() => holding(page)).toBe(before);
  });

  test("those no item shows are kept for the next, the last ones up to 32 MB", async ({ page }) => {
    // A picture ends where it says; what follows only makes the file big.
    const big = Buffer.concat([await flag(), Buffer.alloc(12e6)]);
    const asked = await served(page, "**/once/*", { contentType: "image/png", body: big });
    await open(page, "oneload");
    const before = await holding(page);
    for (const file of ["one.png", "two.png", "three.png", "four.png"]) expect(await shows(page, `/once/${file}`)).toBe(READY);
    // The fourth is shown; the third and the second are as many as fit.
    expect(await holding(page)).toBe(before + 3);
    // One that is kept is there at once, and one let go of is loaded again.
    expect(await page.evaluate(() => ((window.scene.from = "/once/two.png"), window.scene.status))).toBe(READY);
    expect(await pixels(page, [[10, 10]])).toEqual([RED]);
    expect(await shows(page, "/once/one.png")).toBe(READY);
    expect(asked).toEqual(["one.png", "two.png", "three.png", "four.png", "one.png"]);
  });

  test("one shown again in the turn that let go of another is still there", async ({ page }) => {
    const big = Buffer.concat([await flag(), Buffer.alloc(12e6)]);
    const asked = await served(page, "**/once/*", { contentType: "image/png", body: big });
    await open(page, "oneload");
    for (const file of ["two.png", "three.png", "four.png"]) expect(await shows(page, `/once/${file}`)).toBe(READY);
    // With the fourth there is no more room for the second: which is wanted.
    const status = await page.evaluate(() => {
      window.scene.from = "";
      window.scene.from = "/once/two.png";
      return window.scene.status;
    });
    expect(status).toBe(READY);
    expect(await pixels(page, [[10, 10]])).toEqual([RED]);
    expect(asked).toEqual(["two.png", "three.png", "four.png"]);
  });

  // A nine-patch keeps its pictures apart from the others'.
  for (const kind of ["Image", "BorderImage", "NinePatchImage", "ColorImage", "IconImage"])
    test(`one that was let go of is loaded again for the next ${kind}`, async ({ page }) => {
      const body = await flag();
      const big = Buffer.concat([body, Buffer.alloc(2 ** 25)]);
      const asked = [];
      await page.route("**/once/*", (route) => {
        const file = route.request().url().split("/").pop();
        asked.push(file);
        return route.fulfill({ contentType: "image/png", body: file === "big.png" ? big : body });
      });
      await open(page, "oneload");
      await page.evaluate((kind) => (window.scene.kind = kind), kind);
      const before = await holding(page);
      const browser = await page.context().newCDPSession(page);
      for (const file of ["small.png", "small.png", "big.png", "big.png", "small.png"]) {
        expect(await shows(page, `/once/${file}`)).toBe(READY);
        expect(await pixels(page, [[10, 10]])).toEqual([RED]);
        await page.evaluate(() => (window.scene.from = ""));
        // The small one stays: the big one, which is more than is kept at
        // all, does not take its place.
        await expect.configure({ soft: true }).poll(() => holding(page)).toBe(before + 1);
        await browser.send("Network.clearBrowserCache");
        await browser.send("Memory.simulatePressureNotification", { level: "critical" });
        await browser.send("HeapProfiler.collectGarbage");
      }
      expect(asked).toEqual(["small.png", "big.png", "big.png"]);
    });
});
