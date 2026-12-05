// A demo lays itself out for the frame it is given: at a phone's width
// as at a desk's, everything it draws stands inside its frame, so a
// demo never draws over the page around it, and no two of its words
// are drawn over each other (a hint over a badge).
import { expect, test } from "@playwright/test";
import { leaves, took } from "./keys.js";

const SIZES = [
  ["phone", { width: 390, height: 844 }],
  // A frame narrower than its picture is tall enough for the stacked
  // field guide, with the demos still side by side: the floors hold here.
  ["tablet", { width: 768, height: 1024 }],
  ["desktop", { width: 1280, height: 800 }],
];

// The framed demos on the demos page, by what their Run says.
const DEMOS = ["the 3D demo", "the shader demo", "the field guide", "the motion demo"];

// A demo's Run pressed, as a reader presses it: once it runs, Run is
// gone and the toolbar offers Pause.
async function runDemo(page, what) {
  const button = page.getByRole("button", { name: `Run ${what}` });
  await expect(button, `"Run ${what}" is on the page`).toBeAttached();
  await button.scrollIntoViewIfNeeded();
  await button.click();
  await expect(button, `"Run ${what}" goes once the demo runs`).toBeHidden({ timeout: 30_000 });
  return page.getByRole("button", { name: `Pause ${what}` });
}

// What a running demo draws outside its frame, and which of its words
// are drawn over others, read from its frame's toolbar button. The
// frame is the button's first ancestor taller than the toolbar.
//
// A part is what is shown of an element or a run of words: what an
// ancestor inside the demo clips away (a list's rows past its end) is
// not shown, but a clip as wide as the frame is the edge of the demo's
// own area: a part that edge cuts is a part that does not fit, though
// it stays inside the frame by running under the toolbar. Each finding
// is said with the words or the element it is, so a failure says what
// did not fit and by how much.
function misfits(button) {
  let frame = button;
  while (frame && frame.getBoundingClientRect().height <= 100) frame = frame.parentElement;
  const edge = frame.getBoundingClientRect();
  const slack = 1;
  const round = (n) => Math.round(n);
  const say = (box) => `${round(box.left)},${round(box.top)} ${round(box.right - box.left)}x${round(box.bottom - box.top)}`;
  const named = (node) => {
    const words = (node.nodeType === Node.TEXT_NODE ? node.textContent : node.getAttribute("aria-label") ?? "").trim();
    return words ? JSON.stringify(words.slice(0, 48)) : `<${node.tagName.toLowerCase()}>`;
  };

  // What of the element up to the frame shows: null where an ancestor
  // hides it, else the box its clipping ancestors leave, and the edge it
  // must fit inside: the innermost frame-wide clip's, else the frame's.
  const shownWithin = (element, includeSelf) => {
    let clip = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
    let bound = null;
    for (let at = element; at && at !== frame; at = at.parentElement) {
      const style = getComputedStyle(at);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return null;
      if ((at !== element || includeSelf) && style.overflow !== "visible") {
        const box = at.getBoundingClientRect();
        const framesEdge = box.left <= edge.left + slack && box.right >= edge.right - slack;
        if (framesEdge) bound ??= box;
        else
          clip = {
            left: Math.max(clip.left, box.left),
            top: Math.max(clip.top, box.top),
            right: Math.min(clip.right, box.right),
            bottom: Math.min(clip.bottom, box.bottom),
          };
      }
    }
    return { clip, bound: bound ?? edge };
  };
  const cut = (box, clip) => {
    const part = {
      left: Math.max(box.left, clip.left),
      top: Math.max(box.top, clip.top),
      right: Math.min(box.right, clip.right),
      bottom: Math.min(box.bottom, clip.bottom),
    };
    return part.right - part.left > 0.5 && part.bottom - part.top > 0.5 ? part : null;
  };

  // The demo's own area: the frame's child as wide as the frame that
  // clips, above the toolbar. It fades in once the demo has drawn, and
  // until it is wholly shown, what is in it is not measured as it is.
  const area = [...frame.children].find((child) => {
    const box = child.getBoundingClientRect();
    return getComputedStyle(child).overflow !== "visible" && box.left <= edge.left + slack && box.right >= edge.right - slack && box.height < edge.height - slack;
  });
  const shown = area ? Number(getComputedStyle(area).opacity) : null;

  const outside = [];
  const words = [];
  const walker = document.createTreeWalker(frame, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeType === Node.TEXT_NODE;
    if (text && node.textContent.trim() === "") continue;
    const element = text ? node.parentElement : node;
    const shown = shownWithin(element, text);
    if (!shown) continue;
    const { clip, bound } = shown;
    let boxes;
    if (text) {
      const range = document.createRange();
      range.selectNodeContents(node);
      boxes = [...range.getClientRects()];
    } else boxes = [element.getBoundingClientRect()];
    for (const box of boxes) {
      const part = cut(box, clip);
      if (!part) continue;
      if (part.left < bound.left - slack || part.top < bound.top - slack || part.right > bound.right + slack || part.bottom > bound.bottom + slack)
        outside.push(`${named(node)} at ${say(part)}${bound === edge ? "" : ` (its area ${say(bound)})`}`);
      if (text) words.push({ node, part });
    }
  }
  const over = [];
  for (let i = 0; i < words.length; i++)
    for (let j = i + 1; j < words.length; j++) {
      const a = words[i].part;
      const b = words[j].part;
      if (words[i].node === words[j].node) continue;
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > slack && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack)
        over.push(`${named(words[i].node)} at ${say(a)} over ${named(words[j].node)} at ${say(b)}`);
    }
  return { frame: say(edge), shown, outside: [...new Set(outside)], over };
}

// Every demo is measured, and each one's misfits said, though one fails.
const softly = expect.configure({ soft: true });

async function fits(button) {
  const found = await button.evaluate(misfits);
  if (found.shown === null) return [`the frame ${found.frame} has no area of its own that clips the demo`];
  if (found.shown !== 1) return [`the demo is not wholly shown yet: its area's opacity is ${found.shown}`];
  return [...found.outside.map((part) => `outside the frame ${found.frame}: ${part}`), ...found.over.map((pair) => `drawn over: ${pair}`)];
}

// Where Motion's ring and balls are drawn past its stage's edges, read
// from the stage: the farthest past each edge any of them stands. The
// stage clips them, so past its edge they are cut away, not drawn over
// the page; this is where they rest, not where a swing takes them.
function pastStage(stage) {
  const edge = stage.getBoundingClientRect();
  const round = [...stage.querySelectorAll("*")].filter((element) => {
    const box = element.getBoundingClientRect();
    return box.width > 20 && Math.abs(box.width - box.height) < 1 && parseFloat(getComputedStyle(element).borderTopLeftRadius) >= box.width / 2 - 1;
  });
  const worst = { count: round.length, left: -Infinity, top: -Infinity, right: -Infinity, bottom: -Infinity };
  for (const element of round) {
    const box = element.getBoundingClientRect();
    worst.left = Math.max(worst.left, edge.left - box.left);
    worst.top = Math.max(worst.top, edge.top - box.top);
    worst.right = Math.max(worst.right, box.right - edge.right);
    worst.bottom = Math.max(worst.bottom, box.bottom - edge.bottom);
  }
  return worst;
}

// Motion's stage takes the arrows alone, to lead its ring: a key held
// with Alt, Ctrl or Cmd is the browser's, Alt+Right its Forward and
// Ctrl+Down or Cmd+Down a page's end (#360). The ring hops by itself, so
// the test reads only whom the key went to.
test("Motion's stage leaves a key held with Alt, Ctrl or Cmd to the browser", async ({ page }) => {
  await page.goto("/demos/");
  await page.waitForSelector('#app[data-ljos-hydrated="true"]');
  await runDemo(page, "the motion demo");
  const stage = page.getByRole("group", { name: /^Spring stage/ });
  await stage.scrollIntoViewIfNeeded();
  const box = await stage.boundingBox();
  // A press on the stage gives it the keys.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await leaves(page, ["Alt+ArrowRight", "Meta+ArrowRight", "Control+ArrowLeft", "Control+ArrowDown", "Meta+ArrowUp"], "Motion's stage");
  expect(await took(page, "ArrowRight"), "Right alone leads the ring").toBe(true);
});

// The ring a reader leads into a corner stays in reach of its stage when
// the frame narrows (a turned phone, a narrowed window): it is kept where
// it was as a part of the stage, so once the springs settle the ring and
// the balls round it all rest on the stage.
test.describe("when the frame narrows", () => {
  test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: "no-preference" });

  test("Motion's ring and balls come to rest on the narrowed stage", async ({ page }) => {
    await page.goto("/demos/");
    await page.waitForSelector('#app[data-ljos-hydrated="true"]');
    const pause = await runDemo(page, "the motion demo");
    await expect.poll(() => fits(pause), { message: "the motion demo is shown and fits" }).toEqual([]);
    const stage = page.getByRole("group", { name: /^Spring stage/ });
    await stage.scrollIntoViewIfNeeded();
    const box = await stage.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 2, box.y + box.height - 2, { steps: 4 });
    await page.mouse.up();
    const outside = async () => {
      const past = await stage.evaluate(pastStage);
      if (past.count !== 4) return [`${past.count} round parts found, not the ring and three balls`];
      return Object.entries(past)
        .filter(([side, by]) => side !== "count" && by > 1)
        .map(([side, by]) => `past the stage's ${side} edge by ${Math.round(by)}`);
    };
    await expect.poll(outside, { message: "led into the corner, they rest on the stage", timeout: 10_000 }).toEqual([]);
    for (const width of [1040, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await expect.poll(outside, { message: `narrowed to ${width}, they rest on the stage`, timeout: 10_000 }).toEqual([]);
    }
  });
});

for (const [size, viewport] of SIZES) {
  test.describe(`at ${size} width`, () => {
    test.use({ viewport, reducedMotion: "no-preference" });

    // Each demo is paused once it is measured, as a reader moving on
    // leaves it: one drawing in software takes the page's every frame.
    test("every framed demo on the demos page stays inside its frame", async ({ page }) => {
      await page.goto("/demos/");
      await page.waitForSelector('#app[data-ljos-hydrated="true"]');
      for (const what of DEMOS) {
        const pause = await runDemo(page, what);
        await softly.poll(() => fits(pause), { message: `${what} at ${size} width stands inside its frame` }).toEqual([]);
        await pause.click();
        await expect(page.getByRole("button", { name: `Resume ${what}` })).toBeVisible();
      }
    });

    test("the landing's showcase stays inside its frame", async ({ page }) => {
      await page.goto("/");
      await page.waitForSelector('#app[data-ljos-hydrated="true"]');
      const pause = await runDemo(page, "the watch");
      await expect.poll(() => fits(pause), { message: `the showcase at ${size} width stands inside its frame` }).toEqual([]);
    });
  });
}
