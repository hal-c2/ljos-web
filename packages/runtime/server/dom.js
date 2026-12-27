// The DOM a prerender runs over in Node: enough of a document for the
// runtime's own types to make their elements, lay themselves out with
// the measurements a canvas would give (near enough that the first
// paint is the page's shape; hydration's effects settle the exact
// numbers in the browser), and be written out as HTML.
//
// It is not a browser and does not pretend to be one: there is no
// painting (a canvas's 2d context records nothing and measures text by
// its font), no GPU, no loading of pictures, and no event ever fires.
// What a page needs of those it gets when it hydrates, in a browser,
// over the HTML this wrote (docs/LJOS_WEB.md, the prerender section).
//
// Every element this document makes is numbered as it is made, with
// the type whose making made it (held where the runtime says it, as
// below). The two are its hydration key: the client, making the same
// page again in the same order, takes the element of that number and
// type out of the prerendered HTML instead of making another
// (`hydrate` in `../object.ts`) — the type because most elements are
// <div>s, and a count alone cannot tell a shifted one from its own.

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
// The elements rich text keeps that a browser sets as blocks: each
// starts on a line of its own.
const BLOCKS = new Set(["address", "blockquote", "caption", "dd", "div", "dl", "dt", "h1", "h2", "h3", "h4", "h5", "h6", "li", "ol", "p", "pre", "table", "tr", "ul"]);
const XHTML = "http://www.w3.org/1999/xhtml";
// An HTML element of an HTML document: its name is in any case, kept
// lower, and it is written as HTML writes it. Any other element's name
// is the one it was made with, an XML document's XHTML element's too.
const htmlElement = (node) => node.namespaceURI === XHTML && (node.ownerDocument?.contentType ?? "text/html") === "text/html";
// Where the runtime says what type it is making, while it makes it
// (`object.ts`): read here as an element is made.
const MAKING_KIND = Symbol.for("ljos-web.making-kind");
const kindNow = () => globalThis[MAKING_KIND] ?? "";
// What is no making in hydration's count, as `unnumbered` in object.js
// has it (this module imports nothing of the runtime's): a canvas; a
// picture, film or sound, loaded through an element made per load, as
// often here as a load fails; and what belongs in a document's head,
// which the bundler makes in a reader's browser as it preloads a chunk,
// and nothing makes here. So is what the runtime makes while it says so
// (`outsideTheCount`), and what is made outside any type's setup, which
// no type asked for.
const UNNUMBERED = new Set(["canvas", "img", "video", "audio", "link", "script", "style", "meta"]);
const OUTSIDE_THE_COUNT = Symbol.for("ljos-web.outside-the-count");
const unnumbered = (tag) => UNNUMBERED.has(String(tag).toLowerCase()) || globalThis[OUTSIDE_THE_COUNT] === true || kindNow() === "";

// The numbering starts again: a render's elements are numbered from
// its making, as the client's are from its hydration. The count is
// the document's, so that whoever installed it and whoever renders
// over it — the build has both — count the same makings.
export function renumber(document) {
  if (document) document._sequence = 0;
}

const escapeText = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const escapeAttribute = (text) => escapeText(text).replaceAll('"', "&quot;");
const unescape = (text) =>
  text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&apos;", "'")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&");

const hyphen = (name) => (name.startsWith("--") ? name : name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`).replace(/^webkit-/, "-webkit-"));

// The part of a style declaration a render writes: what was set on it,
// by property or as a whole, in the words HTML takes.
class Style {
  constructor() {
    this.values = new Map();
    return new Proxy(this, {
      get: (style, name) => {
        if (name in style) return style[name];
        if (typeof name !== "string") return undefined;
        return style.values.get(hyphen(name)) ?? "";
      },
      set: (style, name, value) => {
        if (name === "cssText") {
          style.cssText = value;
          return true;
        }
        if (name in style && !(name in Style.prototype)) {
          style[name] = value;
          return true;
        }
        const key = hyphen(String(name));
        if (value === "" || value === null || value === undefined) style.values.delete(key);
        else style.values.set(key, String(value));
        return true;
      },
    });
  }
  get cssText() {
    return [...this.values].map(([name, value]) => `${name}: ${value};`).join(" ");
  }
  set cssText(text) {
    this.values.clear();
    for (const part of String(text).split(";")) {
      const at = part.indexOf(":");
      if (at > 0) this.values.set(part.slice(0, at).trim(), part.slice(at + 1).trim());
    }
  }
  setProperty(name, value) {
    if (value === "" || value === null || value === undefined) this.values.delete(name);
    else this.values.set(name, String(value));
  }
  getPropertyValue(name) {
    return this.values.get(name) ?? "";
  }
  removeProperty(name) {
    const was = this.getPropertyValue(name);
    this.values.delete(name);
    return was;
  }
}

// How wide a run of text is taken to be at `size`, when nothing better
// is known: a canvas on the server there is none, so a glyph is a little
// over half its size, as most are. The browser measures again as it
// hydrates.
const guess = (text, size) => [...text].length * size * 0.55;

// What a browser measured for the build, so that the text of a render is
// set as the reader's browser will set it, in the fonts the page shows:
// each question asked of it (a key, below), and its answer. A question
// it has no answer for is answered by the guess and kept in `missed`,
// for the build to have a browser answer and to render again with it.
//   c NUL font NUL kerning NUL caps NUL text — a 2d canvas's
//     measureText: [width, actualBoundingBoxLeft, actualBoundingBoxRight,
//     actualBoundingBoxAscent, actualBoundingBoxDescent,
//     fontBoundingBoxAscent, fontBoundingBoxDescent]
//   s NUL font NUL kerning NUL features NUL variations NUL text — a span
//     set in the font, its white space kept: [width]
//   u NUL font — the font's units: [1ex, 1cap] in pixels
let measures = new Map();
const missed = new Set();
// What the router of the page loaded, for the page to be written with
// (`prerenderLoaded`); null until a site's router commits.
let routeLoaded = null;
const SEP = "\u0000";

function measured(key) {
  const known = measures.get(key);
  if (known === undefined) missed.add(key);
  return known;
}

// The questions this render asked that the build had no answer for.
export function prerenderMisses() {
  return [...missed];
}

// What the router of a site's page loaded where it was made, as
// `{ location, waited, data }` (Ljos/router.js), or null.
export function prerenderLoaded() {
  return routeLoaded;
}

// How wide `text` is in the CSS font `font` (a canvas's, kerned), else
// the guess at `size`.
function advance(text, size, font) {
  if (text === "") return 0;
  if (font) {
    const known = measured(["c", font, "auto", "normal", text].join(SEP));
    if (known) return known[0];
  }
  return guess(text, size);
}

// The font an element's text is set in, as a CSS `font`: the nearest one
// said, from the element up, made bold or italic where markup between
// says so, and at the size an element between says (rich text's
// `<font size>` under its root's font), as that is the size it is drawn
// at. None where none is said.
function fontOf(element) {
  let bold = false;
  let italic = false;
  let size = null;
  for (let at = element; at; at = at.parentElement) {
    const font = at.style?.getPropertyValue?.("font");
    if (font) {
      if (!bold && !italic && size === null) return font;
      // What stands before the size (style, variant, weight), and the rest.
      const sized = /^(.*?)(\S*\d(?:\.\d+)?px\b.*)$/.exec(font);
      if (!sized) return font;
      let lead = sized[1].trim().split(/\s+/).filter(Boolean);
      if (bold) lead = [...lead.filter((word) => !/^(\d{3}|bold|bolder|lighter|normal)$/.test(word)), "bold"];
      if (italic && !lead.includes("italic")) lead = ["italic", ...lead];
      const rest = size === null ? sized[2] : sized[2].replace(/^\d+(?:\.\d+)?px/, `${size}px`);
      return [...lead, rest].join(" ");
    }
    size ??= ownSizeOf(at);
    // An item that is a heading is not bold for being one (`style.ts`):
    // rich text's headings are.
    if (at.localName === "b" || at.localName === "strong" || (/^h[1-6]$/.test(at.localName ?? "") && !at.classList?.contains("qq"))) bold = true;
    if (at.localName === "i" || at.localName === "em") italic = true;
  }
  return null;
}

// How many lines `text` takes in `width`, broken between words as a
// browser breaks them: a word that is wider than the line is a line of
// its own, or more. Spaces collapse to one between words, unless the
// white space is kept (`pre-wrap`, `break-spaces`): then each is as wide
// as a space, hanging past a line's end in `pre-wrap` and wrapping like
// a letter in `break-spaces`.
function linesIn(text, width, size, font, whiteSpace = "normal") {
  if (!(width > 0)) return 1;
  if (!font) return Math.max(1, Math.ceil(guess(text, size) / width));
  return flow(tokensOf([{ text, size, font, before: 0, after: 0 }], whiteSpace), width, whiteSpace);
}

// The words and spaces of a line set in runs (`piecesOf`), each part in
// its run's font: a word that runs on from one run into the next (`<b>a</b>b`)
// is one word, and a run's padding (inline code's) is part of the word
// it starts or ends.
function tokensOf(pieces, whiteSpace) {
  const kept = whiteSpace === "pre-wrap" || whiteSpace === "break-spaces";
  const tokens = [];
  let word = null;
  const into = () => {
    if (!word) tokens.push((word = { wide: 0, after: 0 }));
    return word;
  };
  for (const piece of pieces) {
    const space = advance(" ", piece.size, piece.font);
    if (piece.before) into().wide += piece.before;
    for (const part of piece.text.split(/( +)/)) {
      if (part === "") continue;
      if (part[0] === " ") {
        if (word) word.after = space;
        word = null;
        if (kept) tokens.push({ spaces: part.length, each: space });
        continue;
      }
      const at = into();
      at.wide += advance(part, piece.size, piece.font);
      at.after = space;
    }
    if (piece.after) into().wide += piece.after;
  }
  return tokens;
}

// How many lines the tokens take in `width` (`linesIn`).
function flow(tokens, width, whiteSpace) {
  const kept = whiteSpace === "pre-wrap" || whiteSpace === "break-spaces";
  let lines = 1;
  let at = 0;
  for (const token of tokens) {
    if (token.spaces) {
      if (whiteSpace === "pre-wrap") at += token.spaces * token.each;
      else
        for (let left = token.spaces; left > 0; left--) {
          if (at > 0 && at + token.each > width + 0.01) {
            lines++;
            at = 0;
          }
          at += token.each;
        }
      continue;
    }
    const wide = token.wide;
    if (at > 0 && at + wide > width + 0.01) {
      lines++;
      at = 0;
    }
    if (wide > width + 0.01) {
      lines += Math.ceil(wide / width) - 1;
      // A word that fills its last line exactly leaves that line full.
      at = wide % width || width;
    } else at += wide;
    if (!kept) at += token.after;
  }
  return lines;
}

// How rich text's inline code (`<code>`, `<tt>`, `<kbd>`, `<samp>` outside
// a `<pre>`) is set: the runtime's own sheet sets it in `monospace` at the
// text's size (richtext.js). A site whose sheet sets `<code>` otherwise
// (its own face, a part of the size, padding at its ends) says so to the
// prerender (`installPrerenderGlobals`' `inlineCode`), so that its lines
// break where the page's do; the other three stay as the runtime sets
// them, as a site's `code` rule leaves them.
const INLINE_CODE = { family: "monospace", scale: 1, padding: 0 };
let inlineCode = INLINE_CODE;
const CODE = new Set(["code", "tt", "kbd", "samp"]);

// How `element` is set as inline code, or null where it is none (another
// element, or code in a `<pre>`).
function codeStyleOf(element) {
  if (!CODE.has(element.localName)) return null;
  for (let at = element.parentElement; at; at = at.parentElement) if (at.localName === "pre") return null;
  return element.localName === "code" ? inlineCode : INLINE_CODE;
}

// The inline code elements `element`'s text is in, the innermost first,
// or none in a `<pre>`.
function inlineCodesOf(element) {
  const codes = [];
  for (let at = element; at; at = at.parentElement) {
    if (at.localName === "pre") return [];
    if (CODE.has(at.localName)) codes.push(at);
  }
  return codes;
}

// The text nodes at either end of an element.
function endText(element, last) {
  const children = [...(element.childNodes ?? [])];
  for (const child of last ? children.reverse() : children) {
    if (child.nodeType === 3 && child.data !== "") return child;
    const inner = child.nodeType === 1 ? endText(child, last) : null;
    if (inner) return inner;
  }
  return null;
}

// A hard line's runs (`_runs`) as they are set: each in its own font and
// size (a `<b>`, a `<font size>`, inline code), inline code with its
// padding at its ends. Runs in one font that nothing pads between are
// one piece, measured whole as a browser shapes them.
function piecesOf(runs) {
  const pieces = [];
  for (const [text, parent, node] of runs) {
    const codes = inlineCodesOf(parent);
    let font = fontOf(parent);
    // As a browser sizes it: inline code at its part of the text's size
    // (`ownSizeOf`), and what is inside it in its own size where it says
    // one, in pixels or in the code's ems.
    const size = fontSizeOf(parent);
    let before = 0;
    let after = 0;
    if (codes.length) {
      const said = font && /^(.*?)(\d+(?:\.\d+)?)px(\/\S+)?\s+(.*)$/.exec(font);
      if (said) font = `${said[1]}${said[2]}px${said[3] ?? ""} ${codeStyleOf(codes[0]).family}`;
      // Each code element pads its own ends, in its own ems, not in
      // those of a run inside it that says a size of its own.
      for (const code of codes) {
        const pad = codeStyleOf(code).padding * fontSizeOf(code);
        if (pad && endText(code, false) === node) before += pad;
        if (pad && endText(code, true) === node) after += pad;
      }
    }
    const last = pieces.at(-1);
    if (last && last.font === font && last.size === size && !last.after && !before) {
      last.text += text;
      last.after = after;
    } else pieces.push({ text, size, font, before, after });
  }
  return pieces;
}

// Whether an element holds markup (rich text's runs), not only text.
const holdsMarkup = (element) => [...(element.childNodes ?? [])].some((child) => child.nodeType === 1);

// A length an element's style says, in pixels: its font's `ex` and `cap`
// too, as a browser has them.
function lengthOf(element, value) {
  const unit = /^(-?[\d.]+)(ex|cap)$/.exec(value ?? "");
  if (!unit) return parseFloat(value);
  const font = fontOf(element);
  const known = font && measured(["u", font].join(SEP));
  const size = fontSizeOf(element);
  return parseFloat(unit[1]) * (known ? known[unit[2] === "ex" ? 0 : 1] : size * (unit[2] === "ex" ? 0.5 : 0.7));
}

function fontSizeOf(element) {
  for (let at = element; at; at = at.parentElement) {
    const own = ownSizeOf(at);
    if (own) return own;
    const font = at.style?.getPropertyValue?.("font");
    const said = font && /(\d+(?:\.\d+)?)px/.exec(font)?.[1];
    if (said) return parseFloat(said);
  }
  return 16;
}

// The size an element itself sets its font at, in pixels, or null: in
// pixels, or in its parent's (`em`, `%`), or markup's (rich text's
// `<font size>`, a part of the text's font size, `--qq-size`).
function ownSizeOf(at) {
  const said = at.style?.getPropertyValue?.("font-size") ?? "";
  const parent = () => (at.parentElement ? fontSizeOf(at.parentElement) : 16);
  let part;
  if ((part = /^(\d+(?:\.\d+)?)px$/.exec(said))) return Number(part[1]);
  if ((part = /^(\d+(?:\.\d+)?)em$/.exec(said))) return Number(part[1]) * parent();
  if ((part = /^(\d+(?:\.\d+)?)%$/.exec(said))) return (Number(part[1]) / 100) * parent();
  if ((part = /^calc\(var\(--qq-size\)\s*\*\s*(\d+(?:\.\d+)?)\)$/.exec(said))) return Number(part[1]) * markupSizeOf(at);
  // Inline code a site's sheet sets at a part of the text's size
  // (`inlineCode`), which what is inside it inherits.
  const scale = codeStyleOf(at)?.scale ?? 1;
  if (scale !== 1) return scale * parent();
  const markup = parseFloat(at.style?.getPropertyValue?.("--qq-size"));
  return markup > 0 ? markup : null;
}

function markupSizeOf(element) {
  for (let at = element; at; at = at.parentElement) {
    const size = parseFloat(at.style?.getPropertyValue?.("--qq-size"));
    if (size > 0) return size;
  }
  return 16;
}

// How far apart its lines are: its line height, or markup's
// (`--qq-line`: a fixed height, or a rounding up of a part of the
// font's size, the part the font's metrics say, which the browser may
// find otherwise), or the font's size.
function pitchOf(element, size) {
  const said = parseFloat(element.style?.getPropertyValue?.("line-height"));
  if (said) return said;
  const line = element.style?.getPropertyValue?.("--qq-line") ?? "";
  const fixed = /^([\d.]+)px$/.exec(line);
  if (fixed) return parseFloat(fixed[1]);
  const markup = /round\(up,\s*([\d.]+)em,\s*1px\)/.exec(line);
  return markup ? Math.ceil(parseFloat(markup[1]) * size) : size;
}

function rect(element) {
  const width = element._width ?? lengthOf(element, element.style?.getPropertyValue?.("width")) ?? 0;
  const height = element._height ?? lengthOf(element, element.style?.getPropertyValue?.("height")) ?? 0;
  const w = Number.isFinite(width) && width > 0 ? width : element._textWidth?.() ?? 0;
  // An element that holds text and says no height is as tall as its
  // lines: on the server that is said by the text it holds over the
  // width there is for it, a browser's line-breaking near enough. A
  // `<br>` or a block ends a line, wrapping or not (rich text's lines,
  // highlighted code's), and text that does not wrap is a line per break.
  let h = Number.isFinite(height) && height > 0 ? height : 0;
  if (h === 0 && element.textContent) {
    const size = fontSizeOf(element);
    const pitch = pitchOf(element, size);
    const whiteSpace = element.style?.getPropertyValue?.("white-space") || "normal";
    const wraps = !/^(nowrap|pre)$/.test(whiteSpace);
    const font = fontOf(element);
    let lines = 0;
    // Rich text's runs are each set in their own font (a bold word, a
    // piece of inline code): measured in the text's alone, a paragraph
    // that wraps to one more line in the browser would not here, and all
    // below it would move as the page goes live.
    if (wraps && w > 0 && font && element._runs && holdsMarkup(element)) {
      for (const line of element._runs()) lines += flow(tokensOf(piecesOf(line), whiteSpace), w, whiteSpace);
    } else {
      const set = element._lines?.() ?? [element.textContent];
      for (const line of set) lines += wraps && w > 0 ? linesIn(line, w, size, font, whiteSpace) : 1;
    }
    h = lines * pitch;
  }
  return { x: 0, y: 0, left: 0, top: 0, right: w, bottom: h, width: w, height: h, toJSON: () => ({}) };
}

// A 2d canvas that measures and does not paint: every call a type
// makes on it is answered, and only `measureText` has an answer with
// anything in it.
function context2d() {
  const held = { font: "16px sans-serif" };
  return new Proxy(held, {
    get: (heldValues, name) => {
      if (name in heldValues) return heldValues[name];
      if (name === "measureText") {
        return (text) => {
          const said = String(text);
          const known = measured(["c", heldValues.font, heldValues.fontKerning ?? "auto", heldValues.fontVariantCaps ?? "normal", said].join(SEP));
          if (known) {
            const [width, actualBoundingBoxLeft, actualBoundingBoxRight, actualBoundingBoxAscent, actualBoundingBoxDescent, fontBoundingBoxAscent, fontBoundingBoxDescent] = known;
            return { width, actualBoundingBoxLeft, actualBoundingBoxRight, actualBoundingBoxAscent, actualBoundingBoxDescent, fontBoundingBoxAscent, fontBoundingBoxDescent };
          }
          const size = parseFloat(/(\d+(?:\.\d+)?)px/.exec(heldValues.font)?.[1]) || 16;
          const width = guess(said, size);
          const each = guess("x", size);
          return {
            width,
            actualBoundingBoxLeft: 0,
            actualBoundingBoxRight: Math.min(width, each),
            actualBoundingBoxAscent: size * 0.8,
            actualBoundingBoxDescent: size * 0.2,
            fontBoundingBoxAscent: size * 0.8,
            fontBoundingBoxDescent: size * 0.2,
          };
        };
      }
      if (name === "getImageData") return () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
      if (name === "createLinearGradient" || name === "createRadialGradient" || name === "createConicGradient") return () => ({ addColorStop() {} });
      if (name === "createPattern") return () => null;
      if (typeof name === "string") return () => undefined;
      return undefined;
    },
    set: (heldValues, name, value) => ((heldValues[name] = value), true),
  });
}

class TextNode {
  constructor(data) {
    this.nodeType = 3;
    this.data = String(data);
    this.parentNode = null;
    this.ownerDocument = null;
  }
  get textContent() {
    return this.data;
  }
  set textContent(value) {
    this.data = String(value ?? "");
  }
  get parentElement() {
    return this.parentNode?.nodeType === 1 ? this.parentNode : null;
  }
  remove() {
    this.parentNode?.removeChild(this);
  }
  before(...nodes) {
    for (const node of nodes) this.parentNode?.insertBefore(node, this);
  }
  after(...nodes) {
    const parent = this.parentNode;
    if (!parent) return;
    const at = parent.childNodes[parent.childNodes.indexOf(this) + 1] ?? null;
    for (const node of nodes) parent.insertBefore(node, at);
  }
  cloneNode() {
    return new TextNode(this.data);
  }
}

function matches(element, selector) {
  // The selectors the runtime asks for: a tag, a class, an attribute,
  // and the combinations of them one element is asked by.
  const parts = selector.match(/(\*|[a-zA-Z][\w-]*)|(\.[\w-]+)|(#[\w-]+)|\[([\w-]+)(?:\s*=\s*["']?([^"'\]]*)["']?)?\]/g) ?? [];
  if (parts.join("") !== selector.replace(/\s+/g, "")) return false;
  for (const part of parts) {
    if (part === "*") continue;
    if (part.startsWith(".")) {
      if (!element.classList.contains(part.slice(1))) return false;
    } else if (part.startsWith("#")) {
      if (element.id !== part.slice(1)) return false;
    } else if (part.startsWith("[")) {
      const [, name, value] = /^\[([\w-]+)(?:\s*=\s*["']?([^"'\]]*)["']?)?\]$/.exec(part);
      if (!element.hasAttribute(name)) return false;
      if (value !== undefined && element.getAttribute(name) !== value) return false;
    } else if (element.localName !== (htmlElement(element) ? part.toLowerCase() : part)) return false;
  }
  return true;
}

// What `getElementsByTagName(name)` finds under `root`, in document
// order: an HTML element by its name in any case, any other by its name
// as written, and every element for "*".
function byTagName(root, name) {
  const lower = String(name).toLowerCase();
  const found = [];
  const walk = (node) => {
    for (const child of node.childNodes ?? []) {
      if (child.nodeType !== 1) continue;
      if (name === "*" || (htmlElement(child) ? child.localName === lower : child.tagName === name)) found.push(child);
      walk(child);
    }
  };
  walk(root);
  return found;
}

function selectAll(root, selector) {
  const steps = selector.split(/\s+/).filter(Boolean);
  let current = [root];
  for (const step of steps) {
    const found = [];
    const walk = (node) => {
      for (const child of node.childNodes ?? []) {
        if (child.nodeType !== 1) continue;
        if (matches(child, step)) found.push(child);
        walk(child);
      }
    };
    for (const node of current) walk(node);
    current = found;
  }
  return steps.length ? current : [];
}

class Element {
  constructor(tag = "", namespace = XHTML) {
    this.nodeType = 1;
    // An HTML element's name is in any case; any other keeps the name it
    // is made with, as `createElementNS(SVG, "linearGradient")` makes a
    // linearGradient, and a prefix is no part of its local name.
    const name = String(tag);
    this.localName = namespace === XHTML ? name.toLowerCase() : name.slice(name.indexOf(":") + 1);
    this.tagName = namespace === XHTML ? this.localName.toUpperCase() : name;
    this.namespaceURI = namespace;
    this.childNodes = [];
    this.parentNode = null;
    this.ownerDocument = null;
    this.attributes = new Map();
    this.style = new Style();
    this.scrollLeft = 0;
    this.scrollTop = 0;
    this._listeners = new Map();
    // No number until a document makes this element: a copy, a
    // fragment and what a parser makes are none of the makings a
    // client counts as it hydrates.
  }
  get children() {
    return this.childNodes.filter((node) => node.nodeType === 1);
  }
  get childElementCount() {
    return this.children.length;
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get lastChild() {
    return this.childNodes.at(-1) ?? null;
  }
  get firstElementChild() {
    return this.children[0] ?? null;
  }
  get lastElementChild() {
    return this.children.at(-1) ?? null;
  }
  get nextElementSibling() {
    const siblings = this.parentNode?.childNodes ?? [];
    return siblings.slice(siblings.indexOf(this) + 1).find((node) => node.nodeType === 1) ?? null;
  }
  get previousElementSibling() {
    const siblings = this.parentNode?.childNodes ?? [];
    return siblings.slice(0, Math.max(0, siblings.indexOf(this))).findLast((node) => node.nodeType === 1) ?? null;
  }
  get parentElement() {
    return this.parentNode?.nodeType === 1 ? this.parentNode : null;
  }
  get nextSibling() {
    if (!this.parentNode) return null;
    return this.parentNode.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null;
  }
  get previousSibling() {
    if (!this.parentNode) return null;
    return this.parentNode.childNodes[this.parentNode.childNodes.indexOf(this) - 1] ?? null;
  }
  get id() {
    return this.getAttribute("id") ?? "";
  }
  set id(value) {
    this.setAttribute("id", value);
  }
  get className() {
    return this.getAttribute("class") ?? "";
  }
  set className(value) {
    this.setAttribute("class", value);
  }
  get classList() {
    const element = this;
    const list = () => element.className.split(/\s+/).filter(Boolean);
    const put = (names) => (element.className = names.join(" "));
    return {
      add: (...names) => put([...new Set([...list(), ...names])]),
      remove: (...names) => put(list().filter((name) => !names.includes(name))),
      toggle: (name, force) => {
        const has = list().includes(name);
        if (force ?? !has) put([...new Set([...list(), name])]);
        else put(list().filter((each) => each !== name));
        return force ?? !has;
      },
      contains: (name) => list().includes(name),
    };
  }
  get dataset() {
    const element = this;
    const toAttribute = (name) => `data-${hyphen(name)}`;
    return new Proxy(
      {},
      {
        get: (_, name) => (typeof name === "string" ? (element.getAttribute(toAttribute(name)) ?? undefined) : undefined),
        set: (_, name, value) => (element.setAttribute(toAttribute(String(name)), value), true),
        deleteProperty: (_, name) => (element.removeAttribute(toAttribute(String(name))), true),
      },
    );
  }
  get textContent() {
    return this.childNodes.map((node) => node.textContent ?? "").join("");
  }
  set textContent(value) {
    const text = String(value ?? "");
    this.replaceChildren(...(text === "" ? [] : [new TextNode(text)]));
  }
  get innerHTML() {
    return this.childNodes.map(serialize).join("");
  }
  set innerHTML(markup) {
    this.replaceChildren(...parse(markup, this.ownerDocument).childNodes);
  }
  get outerHTML() {
    return serialize(this);
  }
  setAttribute(name, value) {
    if (name === "style") {
      this.style.cssText = String(value);
      return;
    }
    this.attributes.set(name, String(value));
  }
  setAttributeNS(_namespace, name, value) {
    this.setAttribute(name, value);
  }
  getAttribute(name) {
    if (name === "style") return this.style.cssText || null;
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }
  getAttributeNS(_namespace, name) {
    return this.getAttribute(name);
  }
  hasAttribute(name) {
    return name === "style" ? this.style.cssText !== "" : this.attributes.has(name);
  }
  getAttributeNames() {
    return [...this.attributes.keys(), ...(this.style.cssText ? ["style"] : [])];
  }
  removeAttribute(name) {
    if (name === "style") this.style.cssText = "";
    else this.attributes.delete(name);
  }
  appendChild(node) {
    return this.insertBefore(node, null);
  }
  append(...nodes) {
    for (const node of nodes) this.appendChild(typeof node === "string" ? new TextNode(node) : node);
  }
  prepend(...nodes) {
    for (const node of [...nodes].reverse()) this.insertBefore(typeof node === "string" ? new TextNode(node) : node, this.firstChild);
  }
  insertBefore(node, before) {
    if (node.nodeType === 11) {
      for (const child of [...node.childNodes]) this.insertBefore(child, before);
      return node;
    }
    node.parentNode?.removeChild(node);
    node.parentNode = this;
    const at = before ? this.childNodes.indexOf(before) : -1;
    if (at < 0) this.childNodes.push(node);
    else this.childNodes.splice(at, 0, node);
    return node;
  }
  removeChild(node) {
    const at = this.childNodes.indexOf(node);
    if (at >= 0) this.childNodes.splice(at, 1);
    if (node.parentNode === this) node.parentNode = null;
    return node;
  }
  replaceChildren(...nodes) {
    for (const child of [...this.childNodes]) this.removeChild(child);
    this.append(...nodes);
  }
  replaceWith(...nodes) {
    const parent = this.parentNode;
    if (!parent) return;
    for (const node of nodes) parent.insertBefore(node, this);
    parent.removeChild(this);
  }
  before(...nodes) {
    for (const node of nodes) this.parentNode?.insertBefore(node, this);
  }
  after(...nodes) {
    const parent = this.parentNode;
    if (!parent) return;
    const at = parent.childNodes[parent.childNodes.indexOf(this) + 1] ?? null;
    for (const node of nodes) parent.insertBefore(node, at);
  }
  remove() {
    this.parentNode?.removeChild(this);
  }
  contains(node) {
    for (let at = node; at; at = at.parentNode) if (at === this) return true;
    return false;
  }
  cloneNode(deep = false) {
    // Named as this is, a prefix and its case kept: made again from its
    // local name, an XML element would lose both.
    const made = this.nodeType === 11 ? new Fragment() : Object.assign(new Element("", this.namespaceURI), { localName: this.localName, tagName: this.tagName });
    // A copy is not what was made where this was: it has no number of
    // its own to be taken over by, and the making of it is not a
    // making the client counts either.
    made.attributes = new Map(this.attributes);
    made.style.cssText = this.style.cssText;
    made.ownerDocument = this.ownerDocument;
    if (deep) for (const child of this.childNodes) made.appendChild(child.cloneNode(true));
    return made;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  querySelectorAll(selector) {
    return selectAll(this, selector);
  }
  getElementsByTagName(name) {
    return byTagName(this, name);
  }
  closest(selector) {
    for (let at = this; at; at = at.parentElement) if (matches(at, selector)) return at;
    return null;
  }
  matches(selector) {
    return matches(this, selector);
  }
  addEventListener(type, listener) {
    const held = this._listeners.get(type) ?? [];
    held.push(listener);
    this._listeners.set(type, held);
  }
  removeEventListener(type, listener) {
    const held = this._listeners.get(type) ?? [];
    this._listeners.set(
      type,
      held.filter((each) => each !== listener),
    );
  }
  dispatchEvent() {
    return true;
  }
  focus() {}
  blur() {}
  // A text field's selection, for an editor made in a prerender: no
  // reader selects in it there, but an editor that is made at all
  // puts its cursor somewhere and reads it back, and the text it
  // holds is the page's to write. The browser's own field takes
  // over as the page hydrates.
  get selectionStart() {
    return this._selection?.start ?? 0;
  }
  set selectionStart(at) {
    this.setSelectionRange(at, Math.max(at, this.selectionEnd));
  }
  get selectionEnd() {
    return this._selection?.end ?? 0;
  }
  set selectionEnd(at) {
    this.setSelectionRange(Math.min(at, this.selectionStart), at);
  }
  get selectionDirection() {
    return this._selection?.direction ?? "forward";
  }
  set selectionDirection(direction) {
    (this._selection ??= { start: 0, end: 0, direction: "forward" }).direction = direction;
  }
  setSelectionRange(start, end, direction = "forward") {
    const length = String(this.value ?? "").length;
    const clamp = (at) => Math.max(0, Math.min(length, Math.floor(Number(at) || 0)));
    this._selection = { start: clamp(start), end: clamp(end), direction: direction === "backward" ? "backward" : "forward" };
  }
  setRangeText(text, start, end, mode = "preserve") {
    const value = String(this.value ?? "");
    const from = start === undefined ? this.selectionStart : Math.max(0, Math.min(value.length, start));
    const to = end === undefined ? this.selectionEnd : Math.max(0, Math.min(value.length, end));
    this.value = value.slice(0, from) + String(text) + value.slice(to);
    if (mode === "start") this.setSelectionRange(from, from);
    else if (mode === "select") this.setSelectionRange(from, from + String(text).length);
    else if (mode !== "preserve") this.setSelectionRange(from + String(text).length, from + String(text).length);
  }
  select() {
    this.setSelectionRange(0, String(this.value ?? "").length);
  }
  click() {}
  scrollTo(given = {}) {
    if (typeof given === "object") {
      if (given.left !== undefined) this.scrollLeft = given.left;
      if (given.top !== undefined) this.scrollTop = given.top;
    }
  }
  scrollBy() {}
  getBoundingClientRect() {
    return rect(this);
  }
  getClientRects() {
    const box = rect(this);
    return box.width > 0 || box.height > 0 ? [box] : [];
  }
  get clientWidth() {
    return this._width ?? rect(this).width;
  }
  get clientHeight() {
    return this._height ?? rect(this).height;
  }
  get offsetWidth() {
    return this.clientWidth;
  }
  get offsetHeight() {
    return this.clientHeight;
  }
  get scrollWidth() {
    return this.clientWidth;
  }
  get scrollHeight() {
    return this.clientHeight;
  }
  get offsetParent() {
    return this.parentElement;
  }
  getContext(kind) {
    if (this.localName !== "canvas") return null;
    // Only the measuring canvas: no GPU is in Node, and a 3D or WebGL
    // view prerenders as the element it will paint into.
    return kind === "2d" ? (this._context ??= context2d()) : null;
  }
  toDataURL() {
    return "data:,";
  }
  // As wide as its widest line.
  _textWidth() {
    if (this.textContent === "") return 0;
    const size = fontSizeOf(this);
    // Set with features or axes, or keeping its spaces, it is measured as
    // a span is; else as a canvas measures it.
    const font = fontOf(this);
    const style = this.style;
    const spanned = font && (style?.getPropertyValue?.("font-feature-settings") || style?.getPropertyValue?.("font-variation-settings"));
    if (spanned) {
      const kerning = style.getPropertyValue("font-kerning") || "auto";
      const asked = (line) => measured(["s", font, kerning, style.getPropertyValue("font-feature-settings"), style.getPropertyValue("font-variation-settings"), line].join(SEP))?.[0] ?? guess(line, size);
      return Math.max(...this._lines().map(asked));
    }
    if (font && holdsMarkup(this)) {
      const wide = (pieces) => pieces.reduce((sum, piece) => sum + piece.before + advance(piece.text, piece.size, piece.font) + piece.after, 0);
      return Math.max(...this._runs().map((line) => wide(piecesOf(line))));
    }
    return Math.max(...this._lines().map((line) => advance(line, size, font)));
  }
  // The text it holds as the lines a `<br>` breaks it into, and a
  // block (rich text's `<div>`, `<p>`, `<li>`) starts and ends. These
  // are hard lines: text that does not wrap still has them. A last
  // break ends a line and starts none, as in a browser. Spaces that
  // start a line (between two blocks, say) collapse and make none,
  // unless white space is kept there (`<pre>`, `white-space: pre`).
  _lines() {
    return this._runs().map((line) => line.map(([text]) => text).join(""));
  }
  // The same lines as runs: each line's text as its text nodes hold it,
  // `[text, the element it is in, the node]`, so that each run is set in
  // its own font.
  _runs() {
    const lines = [[]];
    // Whether the last line has any text yet.
    let written = false;
    const end = () => {
      if (written) {
        lines.push([]);
        written = false;
      }
    };
    const kept = (node) => node.localName === "pre" || /^(pre|pre-wrap|break-spaces)$/.test(node.style?.getPropertyValue?.("white-space") ?? "");
    const walk = (node, keep) => {
      for (const child of node.childNodes ?? []) {
        if (child.nodeType === 3) {
          if (keep || written || child.data.trim() !== "") {
            lines.at(-1).push([child.data, node, child]);
            if (child.data !== "") written = true;
          }
        } else if (child.localName === "br") {
          lines.push([]);
          written = false;
        } else if (child.nodeType === 1 && BLOCKS.has(child.localName)) {
          end();
          walk(child, keep || kept(child));
          end();
        } else if (child.nodeType === 1) walk(child, keep || kept(child));
      }
    };
    walk(this, kept(this));
    if (lines.length > 1 && !written) lines.pop();
    return lines;
  }
}

// Some elements carry what was set on them as an attribute by the
// property of the same name (`img.src`, `a.href`, a field's `value`):
// in the HTML, as a browser would write them if asked.
for (const name of ["src", "href", "alt", "title", "type", "value", "name", "rel", "target"]) {
  Object.defineProperty(Element.prototype, name, {
    get() {
      return this.getAttribute(name) ?? "";
    },
    set(value) {
      this.setAttribute(name, value);
    },
    configurable: true,
  });
}

class Fragment extends Element {
  constructor() {
    super("#document-fragment");
    this.nodeType = 11;
  }
}

export function serialize(node) {
  if (node.nodeType === 3) return escapeText(node.data);
  if (node.nodeType === 11 || node.nodeType === 9) return node.childNodes.map(serialize).join("");
  // A textarea's value is its content, as a browser reads it: the
  // reflected `value` attribute (above) is an input's spelling, and
  // a browser given it on a textarea reads an empty field. An HTML
  // parser drops one newline after the opening tag, so the first
  // written is the renderer's and the field's own leading blank
  // line survives it.
  const html = htmlElement(node);
  if (html && node.localName === "textarea") {
    const attributes = [...node.attributes].filter(([name]) => name !== "value").map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`).join("");
    const style = node.style.cssText ? ` style="${escapeAttribute(node.style.cssText)}"` : "";
    return `<textarea${attributes}${style}>\n${escapeText(node.getAttribute("value") ?? node.textContent)}</textarea>`;
  }
  const attributes = [...node.attributes].map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`).join("");
  const style = node.style.cssText ? ` style="${escapeAttribute(node.style.cssText)}"` : "";
  // Any other element is written by the name it was made with, and none
  // is void.
  const name = html ? node.localName : node.tagName;
  if (html && VOID.has(name)) return `<${name}${attributes}${style}>`;
  return `<${name}${attributes}${style}>${node.childNodes.map(serialize).join("")}</${name}>`;
}

// The markup a string of HTML is, for `DOMParser` and `innerHTML`:
// well-formed enough for what QML's rich text writes.
function parse(markup, document) {
  const root = new Fragment();
  const stack = [root];
  const top = () => stack.at(-1);
  const source = String(markup);
  let at = 0;
  while (at < source.length) {
    const open = source.indexOf("<", at);
    if (open !== at) {
      const text = unescape(source.slice(at, open < 0 ? source.length : open));
      if (text) top().appendChild(new TextNode(text));
      if (open < 0) break;
      at = open;
    }
    if (source.startsWith("<!--", at)) {
      const end = source.indexOf("-->", at);
      at = end < 0 ? source.length : end + 3;
      continue;
    }
    const end = source.indexOf(">", at);
    if (end < 0) break;
    const whole = source.slice(at + 1, end);
    at = end + 1;
    if (whole.startsWith("/")) {
      const name = whole.slice(1).trim().toLowerCase();
      for (let index = stack.length - 1; index > 0; index--) {
        if (stack[index].localName === name) {
          stack.length = index;
          break;
        }
      }
      continue;
    }
    const selfClosing = whole.endsWith("/");
    const body = selfClosing ? whole.slice(0, -1) : whole;
    const [, name, rest = ""] = /^([\w-]+)(.*)$/s.exec(body.trim()) ?? [];
    if (!name) continue;
    // What a parser makes is not a making the client counts either:
    // its browser's parser makes these, and the runtime then copies
    // them with `createElement`, which is counted on both sides.
    const element = new Element(name);
    element.ownerDocument = document ?? null;
    for (const [, key, doubleQuoted, singleQuoted, bare] of rest.matchAll(/([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+)))?/g)) {
      element.setAttribute(key, unescape(doubleQuoted ?? singleQuoted ?? bare ?? ""));
    }
    top().appendChild(element);
    if (!selfClosing && !VOID.has(element.localName)) stack.push(element);
  }
  return root;
}

// An XML document as a browser's DOMParser reads one: its element, the
// names as written in the namespaces declared, or, where the markup is
// not well formed, a <parsererror> saying what is wrong and where, as
// the HTML standard has it. Nothing is recovered as HTML recovers it:
// an unclosed element is the error, and XmlListModel says so instead of
// listing rows.
function parseXml(markup, document) {
  const source = String(markup).replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  try {
    return readXml(source, document);
  } catch (error) {
    if (!(error instanceof NotWellFormed)) throw error;
    const before = source.slice(0, error.at);
    const line = before.split("\n").length;
    const column = error.at - before.lastIndexOf("\n");
    const complaint = new Element("parsererror", PARSER_ERROR);
    complaint.ownerDocument = document;
    complaint.appendChild(new TextNode(`error on line ${line} at column ${column}: ${error.message}`));
    return complaint;
  }
}

const XML_NAMESPACE = "http://www.w3.org/XML/1998/namespace";
const PARSER_ERROR = "http://www.mozilla.org/newlayout/xml/parsererror.xml";
// The prefixes every XML document has declared.
const DECLARED = new Map([
  ["xml", XML_NAMESPACE],
  ["xmlns", "http://www.w3.org/2000/xmlns/"],
]);
// A name as XML writes one, with a prefix or without.
const QNAME = /[\p{L}_][\p{L}\p{N}_.·-]*(?::[\p{L}_][\p{L}\p{N}_.·-]*)?/uy;
const PREDEFINED = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

class NotWellFormed extends Error {
  constructor(message, at) {
    super(message);
    this.at = at;
  }
}

function readXml(source, document) {
  const fail = (message, where) => {
    throw new NotWellFormed(message, where);
  };
  // The elements open, each with the prefixes declared where it is.
  const stack = [];
  const top = () => stack.at(-1);
  // What the document type declares, `&name;` in text and values.
  const entities = new Map();
  let root = null;
  let doctype = false;
  let at = 0;
  const space = () => {
    const from = at;
    while (source[at] === " " || source[at] === "\t" || source[at] === "\n") at++;
    return at > from;
  };
  const name = () => {
    QNAME.lastIndex = at;
    const found = QNAME.exec(source)?.[0] ?? null;
    if (found) at += found.length;
    return found;
  };
  const decode = (text, where) =>
    text.includes("&")
      ? text.replace(/&[^;&<]*;?/g, (reference, index) => {
          const [, named, decimal, hex] = /^&(?:([^#;]+)|#([0-9]+)|#x([0-9a-fA-F]+));$/.exec(reference) ?? [];
          if (named !== undefined && Object.hasOwn(PREDEFINED, named)) return PREDEFINED[named];
          if (named !== undefined && entities.has(named)) return entities.get(named);
          const code = decimal ? Number.parseInt(decimal, 10) : hex ? Number.parseInt(hex, 16) : -1;
          if (!(code > 0 && code <= 0x10ffff)) fail(`the reference ${reference} is to nothing declared`, where + index);
          return String.fromCodePoint(code);
        })
      : text;

  while (at < source.length) {
    const open = source.indexOf("<", at);
    const end = open < 0 ? source.length : open;
    if (end > at) {
      const text = source.slice(at, end);
      if (!stack.length) {
        const ink = text.search(/[^ \t\n]/);
        if (ink >= 0) fail(root ? "text after the document's element" : "text before the document's element", at + ink);
      } else {
        if (text.includes("]]>")) fail("]]> in text", at + text.indexOf("]]>"));
        top().element.appendChild(new TextNode(decode(text, at)));
      }
      at = end;
      continue;
    }
    const start = at;
    if (source.startsWith("<?", at)) {
      const close = source.indexOf("?>", at + 2);
      if (close < 0) fail("a processing instruction with no end", start);
      const target = /^[^\s?]*/.exec(source.slice(at + 2, close))[0];
      if (!target) fail("a processing instruction with no target", start);
      if (target.toLowerCase() === "xml" && at !== 0) fail("an XML declaration after the start", start);
      at = close + 2;
      continue;
    }
    if (source.startsWith("<!--", at)) {
      const close = source.indexOf("-->", at + 4);
      if (close < 0) fail("a comment with no end", start);
      if (source.slice(at + 4, close).includes("--")) fail("-- in a comment", start);
      at = close + 3;
      continue;
    }
    if (source.startsWith("<![CDATA[", at)) {
      if (!stack.length) fail("a CDATA section outside the document's element", start);
      const close = source.indexOf("]]>", at + 9);
      if (close < 0) fail("a CDATA section with no end", start);
      const text = source.slice(at + 9, close);
      if (text) top().element.appendChild(new TextNode(text));
      at = close + 3;
      continue;
    }
    if (source.startsWith("<!DOCTYPE", at)) {
      if (doctype || root) fail("a document type declaration out of place", start);
      doctype = true;
      // To its end: past what its quotes and its internal subset hold.
      let depth = 0;
      let quote = null;
      let index = at + 9;
      for (; index < source.length; index++) {
        const c = source[index];
        if (quote) {
          if (c === quote) quote = null;
        } else if (c === '"' || c === "'") quote = c;
        else if (c === "[") depth++;
        else if (c === "]") depth--;
        else if (c === ">" && depth <= 0) break;
      }
      if (index >= source.length) fail("a document type declaration with no end", start);
      for (const [, key, , value] of source.slice(at, index).matchAll(/<!ENTITY\s+([^\s%]+)\s+(["'])(.*?)\2\s*>/gs)) {
        if (!entities.has(key)) entities.set(key, decode(value, at));
      }
      at = index + 1;
      continue;
    }
    if (source.startsWith("</", at)) {
      at += 2;
      const closed = name();
      space();
      if (!closed || source[at] !== ">") fail("an end tag that is not one", start);
      at++;
      if (!top()) fail(`</${closed}> ends no element`, start);
      if (top().element.tagName !== closed) fail(`</${closed}> where <${top().element.tagName}> ends`, start);
      stack.pop();
      continue;
    }
    at++;
    const tag = name();
    if (!tag) fail("< that starts no tag", start);
    if (!stack.length && root) fail("a second element after the document's element", start);
    const attributes = [];
    for (;;) {
      const spaced = space();
      if (at >= source.length) fail(`<${tag} with no end`, start);
      if (source[at] === ">" || source.startsWith("/>", at)) break;
      if (!spaced) fail(`<${tag}>'s attributes run together`, at);
      const from = at;
      const key = name();
      if (!key) fail(`<${tag}> holds what is no attribute`, at);
      space();
      if (source[at] !== "=") fail(`the attribute ${key} has no value`, at);
      at++;
      space();
      const quote = source[at];
      if (quote !== '"' && quote !== "'") fail(`the value of ${key} is not quoted`, at);
      const close = source.indexOf(quote, at + 1);
      if (close < 0) fail(`<${tag} with no end`, start);
      const value = source.slice(at + 1, close);
      if (value.includes("<")) fail(`< in the value of ${key}`, at + 1 + value.indexOf("<"));
      if (attributes.some(([other]) => other === key)) fail(`the attribute ${key} twice`, from);
      // A value's white space is read as spaces, where a reference
      // does not say otherwise.
      attributes.push([key, decode(value.replace(/[\t\n]/g, " "), at + 1)]);
      at = close + 1;
    }
    const empty = source.startsWith("/>", at);
    at += empty ? 2 : 1;
    let scope = top()?.scope ?? DECLARED;
    for (const [key, value] of attributes) {
      if (key !== "xmlns" && !key.startsWith("xmlns:")) continue;
      const prefix = key === "xmlns" ? "" : key.slice(6);
      if (prefix === "xmlns" || (prefix === "xml") !== (value === XML_NAMESPACE)) fail(`${key} declares a prefix XML keeps`, start);
      if (prefix && value === "") fail(`${key} declares no namespace`, start);
      if (scope === top()?.scope || scope === DECLARED) scope = new Map(scope);
      scope.set(prefix, value || null);
    }
    const namespaceOf = (qualified, unprefixed) => {
      const colon = qualified.indexOf(":");
      if (colon < 0) return unprefixed;
      const prefix = qualified.slice(0, colon);
      if (!scope.has(prefix)) fail(`the prefix ${prefix} of ${qualified} is not declared`, start);
      return scope.get(prefix);
    };
    // Its name as written, whatever its namespace: an XML document's
    // XHTML element too keeps its case.
    const element = new Element("", namespaceOf(tag, scope.get("") ?? null));
    element.localName = tag.slice(tag.indexOf(":") + 1);
    element.tagName = tag;
    element.ownerDocument = document;
    for (const [key, value] of attributes) {
      if (key !== "xmlns" && !key.startsWith("xmlns:")) namespaceOf(key, null);
      element.setAttribute(key, value);
    }
    if (top()) top().element.appendChild(element);
    else root = element;
    if (!empty) stack.push({ element, scope });
  }
  if (top()) fail(`<${top().element.tagName}> is not closed`, source.length);
  if (!root) fail("no element", source.length);
  return root;
}

class Range {
  selectNodeContents(node) {
    this.node = node;
  }
  selectNode(node) {
    this.node = node;
  }
  getClientRects() {
    const node = this.node;
    if (!node || node.nodeType !== 3 || node.data === "") return [];
    const size = node.parentElement ? fontSizeOf(node.parentElement) : 16;
    const width = advance(node.data, size, node.parentElement ? fontOf(node.parentElement) : null);
    return [{ x: 0, y: 0, left: 0, top: 0, right: width, bottom: size, width, height: size, toJSON: () => ({}) }];
  }
  getBoundingClientRect() {
    return this.getClientRects()[0] ?? rect({ style: new Style() });
  }
}

export class ServerDocument {
  constructor() {
    this.nodeType = 9;
    // A page; DOMParser says when it is an XML document instead.
    this.contentType = "text/html";
    this._sequence = 0;
    this._custom = new Map();
    this.documentElement = new Element("html");
    this.head = new Element("head");
    this.body = new Element("body");
    this.documentElement.append(this.head, this.body);
    this.childNodes = [this.documentElement];
    for (const element of [this.documentElement, this.head, this.body]) {
      element.ownerDocument = this;
      delete element.$hk;
    }
    this.documentElement.parentNode = this;
    this.activeElement = this.body;
    // The page is made as its reader first sees it: shown, and theirs.
    this.visibilityState = "visible";
    // No font is loaded here: what asks is told they are all in, of
    // the fallbacks the measurements are made with.
    this.fonts = {
      status: "loaded",
      ready: Promise.resolve(),
      add() {},
      delete() {
        return true;
      },
      check: () => true,
      load: () => Promise.resolve([]),
      addEventListener() {},
      removeEventListener() {},
    };
    this.adoptedStyleSheets = [];
    this.styleSheets = [];
  }
  hasFocus() {
    return true;
  }
  createElement(tag) {
    const custom = this._custom?.get(String(tag).toLowerCase());
    const element = custom ? new custom() : new Element(tag);
    if (custom) {
      element.localName = String(tag).toLowerCase();
      element.tagName = element.localName.toUpperCase();
    }
    element.ownerDocument = this;
    // A canvas is painted, not read, and the measuring canvas a type
    // makes while it measures text is made at whatever making first
    // measures — no numbering names it the same on both sides. It is
    // no making in the count, here as in `hydrate`: hydration remakes
    // it and takes the prerendered one out. Nor is a head element.
    if (!unnumbered(element.localName)) {
      element.$hk = ++this._sequence;
      element.$kind = kindNow();
    }
    if (element.localName === "canvas") {
      element.width = 300;
      element.height = 150;
    }
    if (element.localName === "img") {
      element.naturalWidth = 0;
      element.naturalHeight = 0;
      element.complete = false;
    }
    // A film or a sound is neither loaded nor played here: it stands at
    // its start, paused, whatever it is told.
    if (element.localName === "video" || element.localName === "audio") {
      element.paused = true;
      element.currentTime = 0;
      element.pause = () => {};
      element.play = () => Promise.resolve();
      element.load = () => {};
    }
    return element;
  }
  createElementNS(namespace, tag) {
    const element = new Element(tag, namespace);
    element.ownerDocument = this;
    if (!unnumbered(element.localName)) {
      element.$hk = ++this._sequence;
      element.$kind = kindNow();
    }
    return element;
  }
  createTextNode(text) {
    const node = new TextNode(text);
    node.ownerDocument = this;
    return node;
  }
  createDocumentFragment() {
    const fragment = new Fragment();
    fragment.ownerDocument = this;
    return fragment;
  }
  createRange() {
    return new Range();
  }
  createTreeWalker(root, what) {
    const nodes = [];
    const walk = (node) => {
      for (const child of node.childNodes ?? []) {
        if ((child.nodeType === 1 && (what & 1 || what === -1)) || (child.nodeType === 3 && (what & 4 || what === -1))) nodes.push(child);
        walk(child);
      }
    };
    walk(root);
    let at = 0;
    return { nextNode: () => nodes[at++] ?? null };
  }
  getElementById(id) {
    return this.querySelector(`#${id}`);
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  querySelectorAll(selector) {
    // From the document: its element is among what a selector finds.
    return selectAll(this, selector);
  }
  getElementsByTagName(name) {
    return byTagName(this, name);
  }
  addEventListener() {}
  removeEventListener() {}
}

// The types a browser's DOMParser reads as XML.
const XML_TYPES = /^(text\/xml|application\/xml|application\/xhtml\+xml|image\/svg\+xml)$/;

class ServerDOMParser {
  parseFromString(markup, type) {
    const document = new ServerDocument();
    if (XML_TYPES.test(String(type))) {
      // An XML document is the element written, with no page around it,
      // or the parser's complaint (`parseXml`).
      document.contentType = String(type);
      const root = parseXml(markup, document);
      document.documentElement = root;
      document.head = null;
      document.body = null;
      document.activeElement = null;
      document.childNodes = [root];
      root.parentNode = document;
      return document;
    }
    const fragment = parse(markup, document);
    // Markup read as a page: what it holds is the body's, as a
    // browser's parser puts it.
    const body = fragment.childNodes.find((node) => node.localName === "body");
    const html = fragment.childNodes.find((node) => node.localName === "html");
    const held = body ?? html ?? fragment;
    for (const child of [...held.childNodes]) document.body.appendChild(child);
    return document;
  }
}

// A sheet the runtime fills with the little CSS its types need: kept
// as its text, so a render can write it into the page it prerenders —
// a page with no script has no other way to those rules.
class ServerStyleSheet {
  replaceSync(text) {
    this.cssText = String(text);
  }
  replace(text) {
    this.replaceSync(text);
    return Promise.resolve(this);
  }
  insertRule() {
    return 0;
  }
  deleteRule() {}
  get cssRules() {
    return [];
  }
}

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

function storage() {
  const held = new Map();
  return {
    getItem: (key) => held.get(String(key)) ?? null,
    setItem: (key, value) => held.set(String(key), String(value)),
    removeItem: (key) => held.delete(String(key)),
    clear: () => held.clear(),
    key: (index) => [...held.keys()][index] ?? null,
    get length() {
      return held.size;
    },
  };
}

// What a render needs around the document, put where the runtime
// looks for it. A render runs in a process of its own (the site
// build's), so this takes the globals over rather than adding to a
// page's.
// Where a prerendered page stands: no reader's address, and one no
// request can reach.
const PLACE = "http://prerender.invalid/";

export function installPrerenderGlobals({ width = 1280, height = 720, scheme, measured: answers, inlineCode: code } = {}) {
  inlineCode = { ...INLINE_CODE, ...code };
  // The build's answers, as [key, answer] pairs, or none: text is then
  // guessed at, as it always was.
  measures = new Map(answers ?? []);
  missed.clear();
  routeLoaded = null;
  const document = new ServerDocument();
  // The router of a site's page tells the document what it loaded: the
  // render that installed it, not the bundle that made the page, writes
  // it out.
  document.$routeLoaded = (loaded) => {
    routeLoaded = loaded;
  };
  const globals = {
    document,
    CSSStyleSheet: ServerStyleSheet,
    FontFace: class {
      constructor(family) {
        this.family = family;
        this.status = "loaded";
      }
      load() {
        return Promise.resolve(this);
      }
    },
    // The painters a GPU face draws into first (a View3D, a
    // ShaderEffect): there is no GPU here, and such a view
    // prerenders as the element it paints into, so an offscreen
    // surface answers as a canvas here does — a measuring 2d
    // context, and nothing for any other kind.
    OffscreenCanvas: class {
      constructor(width, height) {
        this.width = width;
        this.height = height;
      }
      getContext(kind) {
        return kind === "2d" ? (this._context ??= context2d()) : null;
      }
      transferToImageBitmap() {
        return { width: this.width, height: this.height, close() {} };
      }
    },
    // A visitor's own store is theirs: a prerender has the empty one
    // a first visit has.
    localStorage: storage(),
    sessionStorage: storage(),
    customElements: {
      get: (name) => document._custom.get(name),
      define: (name, ctor) => document._custom.set(name, ctor),
      whenDefined: () => Promise.resolve(),
    },
    DOMParser: ServerDOMParser,
    XMLSerializer: class {
      serializeToString(node) {
        return serialize(node);
      }
    },
    Node: class {},
    Element,
    HTMLElement: Element,
    NodeFilter: { SHOW_ALL: -1, SHOW_ELEMENT: 1, SHOW_TEXT: 4 },
    ResizeObserver: Observer,
    IntersectionObserver: Observer,
    MutationObserver: Observer,
    navigator: { userAgent: "ljos-web prerender", language: "en", platform: "" },
    location: { href: PLACE, origin: new URL(PLACE).origin, pathname: "/" },
    // A page reads a relative address against its document; Node's
    // Request has no document and refuses one, so an example that
    // only names an address would not be made at all.
    Request: class extends Request {
      constructor(input, init) {
        super(typeof input === "string" || input instanceof URL ? new URL(input, PLACE) : input, init);
      }
    },
    // What a page does with a throw nobody catches (a handler's, which
    // stops that handler only): it is told of, and the page goes on.
    reportError: (error) => console.error(error),
    screen: { width, height, availWidth: width, availHeight: height, orientation: null },
    devicePixelRatio: 1,
    innerWidth: width,
    innerHeight: height,
    requestAnimationFrame: (run) => setTimeout(() => run(0), 0),
    cancelAnimationFrame: (id) => clearTimeout(id),
    getComputedStyle: (element) =>
      new Proxy(
        {},
        {
          get: (_, name) => {
            if (name === "getPropertyValue") return (property) => element?.style?.getPropertyValue?.(property) ?? "";
            if (typeof name !== "string") return undefined;
            const said = element?.style?.getPropertyValue?.(hyphen(name));
            if (said) return said;
            if (name === "fontSize") return `${element ? fontSizeOf(element) : 16}px`;
            if (name === "lineHeight") return "normal";
            return "";
          },
        },
      ),
    // The window is told of no focus, blur or resize here: nothing
    // happens to a page being made.
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => true,
    // A page made for a colour scheme is told that scheme is the one
    // asked for; nothing else here matches, as no reader is here.
    matchMedia: (media) => ({
      matches: scheme !== undefined && new RegExp(`\\(\\s*prefers-color-scheme\\s*:\\s*${scheme}\\s*\\)`).test(media),
      media,
      addEventListener() {},
      removeEventListener() {},
    }),
    Image: class {
      constructor() {
        // Not a `createElement`, in a browser or here.
        const element = new Element("img");
        element.ownerDocument = document;
        element.naturalWidth = 0;
        element.naturalHeight = 0;
        element.complete = false;
        return element;
      }
    },
  };
  globals.window = globalThis;
  globals.self = globalThis;
  // Said where any copy of the runtime finds it (a server bundle has
  // its own): what a prerender lacks on purpose, such as a GPU, is not
  // worth a warning there.
  globalThis[Symbol.for("ljos.prerender")] = true;
  for (const [name, value] of Object.entries(globals)) {
    try {
      Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    } catch {
      globalThis[name] = value;
    }
  }
  return document;
}
