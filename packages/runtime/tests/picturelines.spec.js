// How tall a line of rich text is that has pictures on it. One that has
// nothing else is as tall as they are, and they stand on its baseline: the
// font of the text has no part in it. A line with text on it, a space between
// two pictures too, has the font's height at least, as an empty one has. The
// numbers are what Qt 6.11.2 says of the same scene: the height and the first
// baseline, with pictures of 6 and of 40, in a font of 16 that ascends 13.
import { expect, open, test } from "./open.js";

const ALONE = "6@6 40@40";
const BESIDE = "16@13 43@40";
const QT = {
  alone: {
    I: ALONE,
    II: ALONE,
    "<b></b>I": ALONE,
    "<b>I</b>": ALONE,
    '<a href="x">I</a>': ALONE,
    '<font size="6">I</font>': ALONE,
    "<p>I</p>": ALONE,
    // The space after it is on the line.
    "<p>\n  I\n</p>": BESIDE,
    "<center>I</center>": ALONE,
    "<h1>I</h1>": ALONE,
    "<div>I</div>": ALONE,
    "<blockquote>I</blockquote>": ALONE,
    "<pre>I</pre>": ALONE,
    "<ul><li>I</li></ul>": ALONE,
    '<span style="font-size: 40px">I</span>': ALONE,
  },
  beside: {
    "I I": BESIDE,
    "I&nbsp;": BESIDE,
    "&nbsp;I": BESIDE,
    abI: BESIDE,
    Iab: BESIDE,
    "I<b>ab</b>": BESIDE,
  },
  lines: {
    "<br>I": "22@13 56@13",
    "ab<br>I": "22@13 56@13",
    "I<br>ab": "32@13 58@40",
    "I<br>I": "22@13 82@40",
    "I<br>I<br>I": "38@13 124@40",
    "ab<br>I<br>ab": "48@13 74@13",
    "I<p>ab</p>": "34@6 68@40",
    "<p>ab</p><p>I</p>": "34@13 68@13",
    "<p>I</p><p>ab</p>": "34@6 68@40",
    "<p>I</p><p>I</p>": "24@6 92@40",
    "<ul><li>I</li><li>ab</li></ul>": "22@6 56@40",
  },
};
// Where a browser has a pixel more: Qt rounds a line with a picture that a
// break ends down, and has nothing of the font of a span with no text in it.
const HERE = {
  '<span style="font-size: 40px">I</span>': "7@7 40@40",
  "I<br>ab": "32@13 59@40",
  "I<br>I": "22@13 83@40",
  "I<br>I<br>I": "38@13 126@40",
  "ab<br>I<br>ab": "48@13 75@13",
};
const WHAT = {
  alone: "pictures alone on a line are all its height",
  beside: "a line with text beside its pictures is as tall as the font at least",
  lines: "each line has the height of what is on it",
};

for (const [cases, said] of Object.entries(QT)) {
  test(WHAT[cases], async ({ page }) => {
    await open(page, "picturelines");
    await page.waitForFunction(() => window.objects.boxes.status === 1);
    const expected = Object.entries({ ...said, ...HERE }).filter(([text]) => text in said);
    await expect.poll(() => page.evaluate((cases) => window.scene.say(window.scene[cases]), cases)).toEqual(expected.map(([text, size]) => `${text}: ${size}`));
  });
}

// One given no size makes its line as it arrives.
test("a picture that says no size is all the height of its line once it is there", async ({ page }) => {
  await open(page, "picturelines");
  await page.evaluate(() => {
    const [text] = window.scene.made;
    text.text = `<img src="${window.scene.file}">`;
    window.flush();
  });
  await expect.poll(() => page.evaluate(() => [window.scene.made[0].implicitWidth, window.scene.made[0].implicitHeight])).toEqual([40, 20]);
});

// A site shows its marks so, on each of its pages: what reads a style is not
// loaded for one, and it is as it would be with that loaded. Rich, it is as Qt
// has it. Qt's styled text is 6 wider and, where the picture is the shorter
// one, a line of 26; `picture` is the web's.
test("a picture that is all of the markup is as tall as in any other, and loads nothing more", async ({ page }) => {
  await page.route("**/assets/flag.png", (route) => route.fulfill({ path: new URL("assets/flag.png", import.meta.url).pathname }));
  const loaded = [];
  page.on("request", (request) => /\/rich(edit|style)\.js/.test(request.url()) && loaded.push(request.url()));
  await open(page, "picturealone");
  await page.waitForFunction(() => window.objects.boxes.status === 1);
  const say = (markup) => page.evaluate((markup) => window.scene.say(markup), markup);
  const alone = ["I", "<picture>I</picture>", '<picture><source type="image/none" srcset="/none.webp">I</picture>'];
  const sizes = async () => {
    for (const markup of alone) await expect.poll(() => say(markup), markup).toBe("30x6@6 30x40@40, 30x16@13 30x40@37");
  };
  await sizes();
  await page.waitForLoadState("networkidle");
  expect(loaded).toEqual([]);
  await expect.poll(() => say("abI")).toBe("46x16@13 46x43@40, 46x16@13 46x40@37");
  expect(loaded).not.toEqual([]);
  await sizes();
});
