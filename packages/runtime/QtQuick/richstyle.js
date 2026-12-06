// What Qt reads of rich text's style that the browser does not: the head's
// `<style>`, and how a block's lines are spaced. Loaded with richedit.js when
// some markup first has either.

// The elements Qt sets a line height on: blocks only.
const BLOCKS = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "div", "pre", "blockquote", "dt", "dd", "center", "address", "td", "th"]);

// The declarations of a style attribute or a rule, in order: the browser's
// own reading drops the ones only Qt knows. A `;` in quotes or brackets
// (`"a;b"`, `url(x?a;b)`) is the value's: the declarations are written back
// joined by `;`, so one cut there would end its string and take the rest.
function declarations(text) {
  const said = [];
  const take = (part) => {
    const colon = part.indexOf(":");
    if (colon > 0) said.push([part.slice(0, colon).trim().toLowerCase(), part.slice(colon + 1).trim()]);
  };
  let from = 0;
  let quote = null;
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (c === ";" && depth === 0) {
      take(text.slice(from, i));
      from = i + 1;
    }
  }
  take(text.slice(from));
  return said;
}

// What a block's lines are, as Qt's `-qt-line-height-type` says: at least
// so many pixels (a length alone), exactly so many, a share of the font's
// line (a percentage or a number alone), or so much more than it.
function heightOf(said) {
  let height = null;
  for (const [name, value] of said) {
    if (name === "line-height") {
      const read = /^(\d*\.?\d+)(px|%)?$/i.exec(value);
      if (/^normal$/i.test(value)) height = null;
      else if (read) {
        const unit = read[2]?.toLowerCase();
        const amount = Number(read[1]);
        height = unit === "px" ? { amount, type: "minimum" } : { amount: unit ? amount : amount * 100, type: "proportional" };
      }
    } else if (name === "-qt-line-height-type" && height) {
      const type = value.toLowerCase();
      if (["fixed", "minimum", "proportional", "line-distance"].includes(type)) height.type = type;
    }
  }
  return height;
}

function spaced(style, height) {
  const { amount, type } = height;
  if (type === "fixed") {
    // What is in the block is set on its lines too.
    style.lineHeight = `${amount}px`;
    style.setProperty("--qq-line", `${amount}px`);
  } else if (type === "minimum") style.lineHeight = `max(${amount}px, var(--qq-line))`;
  else if (type === "line-distance") style.lineHeight = `calc(var(--qq-line) + ${amount}px)`;
  else style.lineHeight = `calc(var(--qq-line) * ${amount / 100})`;
}

// Sets a block's line height, as its style attribute says it.
export function lineHeight(from, style, name) {
  if (!BLOCKS.has(name)) return;
  const height = heightOf(declarations(from.getAttribute("style") ?? ""));
  if (height) spaced(style, height);
}

// How much a selector weighs against another: its ids, then its classes,
// attributes and pseudo-classes, then its element names.
const ID = /#[\w-]+/g;
const CLASS = /\.[\w-]+|\[[^\]]*\]|:+[\w-]+(\([^)]*\))?/g;
function weight(selector) {
  const ids = selector.match(ID)?.length ?? 0;
  const classes = selector.replace(ID, " ").match(CLASS)?.length ?? 0;
  const names = selector.replace(ID, " ").replace(CLASS, " ").match(/[a-z][\w-]*/gi)?.length ?? 0;
  return ids * 10000 + classes * 100 + names;
}

// A style sheet without its comments. An unclosed one is left in, and
// read past as any other text.
function uncommented(sheet) {
  let kept = "";
  let at = 0;
  for (let open = sheet.indexOf("/*"); open >= 0; open = sheet.indexOf("/*", at)) {
    const close = sheet.indexOf("*/", open + 2);
    if (close < 0) break;
    kept += sheet.slice(at, open);
    at = close + 2;
  }
  return kept + sheet.slice(at);
}

// A sheet's rules, each its selectors and its declarations: a block with
// no block inside it, after what follows the last `{`, `}`, `@` or `;`.
// An at-rule's own head is no rule's, and the rules inside its block are
// read as any other. In one pass, so a long sheet takes no longer than it
// is long: it comes with text that may be anyone's.
function* rulesOf(sheet) {
  let from = 0; // where the selectors after this point begin
  let selectors = null; // those of the block open now
  let open = -1;
  for (let i = 0; i < sheet.length; i++) {
    const c = sheet[i];
    if (c === "{") {
      selectors = sheet.slice(from, i);
      open = i;
      from = i + 1;
    } else if (c === "}") {
      if (open >= 0 && selectors) yield [selectors, sheet.slice(open + 1, i)];
      open = -1;
      from = i + 1;
    } else if (c === "@" || c === ";") {
      from = i + 1;
    }
  }
}

// The head's `<style>`, which Qt reads into the document: what its rules
// say of an element is written into the element's own style, under what
// that says, so it is kept as a style attribute is. The rules are matched
// by the parsed document, which runs nothing.
export function cascade(parsed) {
  const sheet = uncommented([...parsed.querySelectorAll("style")].map((style) => style.textContent).join("\n"));
  if (!sheet.trim()) return;
  const found = new Map();
  let order = 0;
  for (const [selectors, body] of rulesOf(sheet)) {
    const said = declarations(body);
    for (const selector of selectors.split(",").map((each) => each.trim())) {
      let matched;
      try {
        matched = parsed.body.querySelectorAll(selector);
      } catch {
        continue;
      }
      const rule = { weight: weight(selector), order: order++, said };
      for (const element of matched) found.get(element)?.push(rule) ?? found.set(element, [rule]);
    }
  }
  for (const [element, ruled] of found) {
    ruled.sort((a, b) => a.weight - b.weight || a.order - b.order);
    const said = [...ruled.flatMap((rule) => rule.said), ...declarations(element.getAttribute("style") ?? "")];
    element.setAttribute("style", said.map(([name, value]) => `${name}: ${value}`).join("; "));
  }
}
