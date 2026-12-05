// Whether a picture's text is drawn only in the fonts the site ships.
//
// The site's faces (bundle/assets/fonts) are Latin subsets. A glyph none
// of them has falls back to a font of the machine that draws the page,
// and each machine has its own: CI's runner and a desktop draw that
// glyph differently, so a picture drawn on one never matches a drawing
// on the other, and the difference reads as drift in a demo that has not
// changed (D5, #350: the watch's "Crown ▲" keys).
//
// Chromium says which font drew each run of text: DevTools'
// CSS.getPlatformFontsForNode lists, for an element's own text, every
// font that drew a glyph of it, and whether that font came from the page
// (an @font-face: isCustomFont) or from the machine. A page drawn
// offline from the built site has no web font but its own. So text whose
// style asks for one of the site's faces and is drawn in part in a
// machine's font has a glyph the site does not ship. Each character of
// such a text is then asked about alone, in a span that inherits the
// text's style, so the refusal names the glyph and not only the text.
//
// A demo's own text in the runtime's default family ("Sans Serif", CSS
// sans-serif) asks for the machine's face, not the site's: that is the
// face Chromium's dependencies install (fonts-liberation, on CI through
// `playwright install-deps`, as here), the same on both. What is refused
// there is the same slip: a glyph that face lacks, drawn in another.
// The face is the one that draws a Latin letter in that style.
//
// Only text drawn in the picture counts: inside the clip, laid out, and
// not hidden or transparent. Text a canvas draws (the 3D view's screen)
// is pixels, not text, and is not seen here.

const MARK = "data-picture-font";
const GLYPH = "data-picture-font-glyph";

// The text drawn inside `clip` ({ x, y, width, height }, in the page's
// CSS pixels, as a screenshot's clip) in a font the site does not ship:
// [{ text, glyphs: [{ glyph, codepoint, fonts }] }], empty when every
// glyph is the site's.
export async function textInOtherFonts(page, clip) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const texts = await page.evaluate(markDrawnText, { clip, mark: MARK });
    const strays = [];
    const fontsOfGlyph = async (at, glyph) => {
      await page.evaluate(addGlyph, { at, glyph, mark: MARK, as: GLYPH });
      try {
        return await fontsOf(cdp, await nodeOf(cdp, `[${GLYPH}]`));
      } finally {
        await page.evaluate((as) => document.querySelector(`[${as}]`)?.remove(), GLYPH);
      }
    };
    for (let i = 0; i < texts.length; i++) {
      const { text, sitesFace } = texts[i];
      const fonts = await fontsOf(cdp, await nodeOf(cdp, `[${MARK}="${i}"]`));
      // The machine's face the style asks for, when it asks for no face
      // of the site's: the one its Latin letters are drawn in.
      const asked = sitesFace ? null : (await fontsOfGlyph(i, "x")).find(({ isCustomFont }) => !isCustomFont)?.familyName;
      const other = ({ isCustomFont, familyName }) => !isCustomFont && familyName !== asked;
      if (!fonts.some(other)) continue;
      const glyphs = [];
      for (const glyph of new Set([...text].filter((char) => char.trim()))) {
        const machine = (await fontsOfGlyph(i, glyph)).filter(other);
        if (machine.length) glyphs.push({ glyph, codepoint: codepointOf(glyph), fonts: machine.map(({ familyName }) => familyName) });
      }
      // Alone, every glyph is in the face asked for, but together they
      // are not (a sequence one face shapes and another does not): the
      // text is named with the fonts that drew it.
      if (!glyphs.length) glyphs.push({ glyph: text, codepoint: null, fonts: fonts.filter(other).map(({ familyName }) => familyName) });
      strays.push({ text, glyphs });
    }
    return strays;
  } finally {
    await page.evaluate((mark) => document.querySelectorAll(`[${mark}]`).forEach((node) => node.removeAttribute(mark)), MARK).catch(() => {});
    await cdp.detach().catch(() => {});
  }
}

// What to say when a picture's text is in another font: each text, each
// glyph and the machine's font that drew it.
export function refusal(strays) {
  const lines = strays.flatMap(({ text, glyphs }) =>
    glyphs.map(({ glyph, codepoint, fonts }) =>
      codepoint
        ? `"${text}" draws "${glyph}" (${codepoint}) in ${fonts.join(", ")}`
        : `"${text}" is drawn in part in ${fonts.join(", ")}`,
    ),
  );
  return (
    `its text is drawn in a font the site does not ship, so another machine draws it otherwise:\n  ${lines.join("\n  ")}\n` +
    "The site's fonts (bundle/assets/fonts) are Latin subsets; use a character they have (scripts/build.mjs lists their range), or draw the mark."
  );
}

const codepointOf = (glyph) => `U+${glyph.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`;

async function nodeOf(cdp, selector) {
  // The document is asked for again each time: the page has changed it.
  const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
  if (!nodeId) throw new Error(`picture-fonts: ${selector} is not in the page`);
  return nodeId;
}

const fontsOf = async (cdp, nodeId) => (await cdp.send("CSS.getPlatformFontsForNode", { nodeId })).fonts;

// In the page: marks each element whose own text is drawn inside the
// clip, numbered in document order, and returns their texts, each with
// whether its style asks first for one of the page's own faces.
function markDrawnText({ clip, mark }) {
  const unquote = (family) => family.trim().replace(/^(["'])(.*)\1$/, "$2").toLowerCase();
  const sitesFaces = new Set([...document.fonts].map(({ family }) => unquote(family)));
  const inside = (box) => box.width > 1 && box.height > 1 && box.right > clip.x && box.left < clip.x + clip.width && box.bottom > clip.y && box.top < clip.y + clip.height;
  const own = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    const element = text.parentElement;
    if (!element || !text.data.trim()) continue;
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const range = document.createRange();
    range.selectNodeContents(text);
    if (![...range.getClientRects()].some(inside)) continue;
    own.set(element, `${own.get(element) ?? ""}${text.data}`);
  }
  return [...own].map(([element, text], i) => {
    element.setAttribute(mark, String(i));
    const [first] = getComputedStyle(element).fontFamily.split(",");
    return { text: text.trim(), sitesFace: sitesFaces.has(unquote(first)) };
  });
}

// In the page: one glyph in a span of the marked element, so it takes
// that element's style, laid out before Chromium is asked about it.
function addGlyph({ at, glyph, mark, as }) {
  const span = document.createElement("span");
  span.setAttribute(as, "");
  span.textContent = glyph;
  document.querySelector(`[${mark}="${at}"]`).append(span);
  span.getBoundingClientRect();
}
