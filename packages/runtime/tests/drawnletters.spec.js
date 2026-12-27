// A drawing may be compressed and in any letters its file says, which a browser
// shows none of: it reads a drawing in UTF-8. Each way to show one has it as Qt
// 6.11.2 has it, and what is in no letters anybody knows is no picture there.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { expect, open, test } from "./open.js";
import { pixels } from "./pixels.js";

const BLUE = "0 0 255";

// A drawing of 40 by 10 with an é in it, that says its `size` and what it is
// written in.
const SAID = 'width="40" height="10"';
const SHAPED = 'viewBox="0 0 40 10"';
const text = (size, encoding) =>
  `${encoding ? `<?xml version="1.0" encoding="${encoding}"?>` : ""}<svg xmlns="http://www.w3.org/2000/svg" ${size}><title>\u00e9</title><rect width="40" height="10" fill="#0000ff"/></svg>`;
const wide = (text) => Buffer.from(`\ufeff${text}`, "utf16le");
const LETTERS = {
  "UTF-8": (size) => Buffer.from(text(size, "UTF-8")),
  "ISO-8859-1": (size) => Buffer.from(text(size, "ISO-8859-1"), "latin1"),
  "UTF-16, the low byte first": (size) => wide(text(size, "UTF-16")),
  "UTF-16, the high byte first": (size) => wide(text(size, "UTF-16")).swap16(),
  "UTF-16 that only its mark says": (size) => wide(text(size)),
};
const NONE = {
  // Though a browser shows it, which reads it in UTF-8 all the same.
  "letters nobody knows": (size) => Buffer.from(text(size, "none-such")),
  "other letters than it says": (size) => Buffer.from(text(size, "UTF-8"), "latin1"),
};

// What the server has, by name, and what was asked of it.
async function served(page, files) {
  const asked = [];
  await page.route("**/letters/**", (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop();
    asked.push(`${route.request().resourceType()} ${name}`);
    return files[name] ? route.fulfill({ contentType: "image/svg+xml", body: files[name] }) : route.fulfill({ status: 404 });
  });
  return asked;
}
const show = (page, name) =>
  page.evaluate((name) => {
    window.scene.file = `/letters/${name}`;
    window.flush();
  }, name);
const say = (page) => page.evaluate(() => window.scene.say());
const packed = (letters) => Object.fromEntries(Object.entries(letters).flatMap(([name, bytes]) => [[`${name}`, [".svg", bytes]], [`${name}, compressed`, [".svgz", (size) => gzipSync(bytes(size))]]]));

for (const [name, [end, bytes]] of Object.entries(packed(LETTERS))) {
  test(`a drawing in ${name} is shown`, async ({ page }) => {
    await served(page, { [`said${end}`]: bytes(SAID), [`shaped${end}`]: bytes(SHAPED) });
    await open(page, "drawnletters");
    for (const each of ["said", "shaped"]) {
      await show(page, `${each}${end}`);
      await expect.poll(() => say(page)).toBe("Image 1 40x10, VectorImage 40x10, Text 40x10, TextEdit 40x10");
      const points = [0, 50, 100, 150].flatMap((y) => [[2, y + 5], [38, y + 5]]);
      await expect.poll(() => pixels(page, points)).toEqual(points.map(() => BLUE));
    }
  });
}

test.describe("one that is none", () => {
  test.use({ told: [/^(Image|QML|Qt Quick|ljos-web)?.*(encod|Encoding|not drawn|letters)/i] });

  const none = Object.entries(packed(NONE)).map(([name, file]) => [`in ${name}`, file]);
  none.push(["that is another kind of picture, compressed,", [".svgz", () => gzipSync(readFileSync(new URL("assets/flag.png", import.meta.url)))]]);
  for (const [name, [end, bytes]] of none) {
    test(`${name} is no picture`, async ({ page }) => {
      await served(page, { [`shaped${end}`]: bytes(SHAPED) });
      await open(page, "drawnletters");
      await show(page, `shaped${end}`);
      await expect.poll(() => say(page)).toMatch(/^Image 3 0x0, VectorImage 0x0, Text 0x/);
      await page.waitForLoadState("networkidle");
      expect(await say(page)).toMatch(/^Image 3 0x0, VectorImage 0x0, Text 0x\d+, TextEdit 0x\d+$/);
    });
  }
});

test.describe("one a text names that is not to be had", () => {
  test.use({ told: [/status of 404/] });

  // Shown over and over, each time in other markup, which is measured anew.
  const shownOver = async (page, name) => {
    for (let count = 0; count < 5; count++) {
      await page.evaluate(
        ({ name, count }) => {
          window.objects.rich.text = `${"<b></b>".repeat(count)}<img src="/letters/${name}">`;
          window.flush();
        },
        { name, count },
      );
      await page.waitForTimeout(100);
    }
    await page.waitForLoadState("networkidle");
  };

  test("is not read as well once the server said it has none", async ({ page }) => {
    const asked = await served(page, {});
    await open(page, "drawnletters");
    await shownOver(page, "gone.svg");
    expect(asked.filter((each) => each.startsWith("image"))).not.toEqual([]);
    expect(asked.filter((each) => each.startsWith("fetch"))).toEqual([]);
  });

  test("is read once where it is no drawing", async ({ page }) => {
    const asked = await served(page, { "other.svg": "<p>Not here.</p>" });
    await open(page, "drawnletters");
    await shownOver(page, "other.svg");
    expect(asked.filter((each) => each.startsWith("fetch"))).toEqual(["fetch other.svg"]);
  });
});
