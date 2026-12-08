// Rich text a TextEdit shows and does not edit: Text's markup, with a
// selection that is counted as Qt counts it, in the characters of the
// document's plain text. Blocks are apart by a paragraph separator, a line
// break is a line separator and a picture is an object character; spaces
// run together, outside text that keeps them, and none starts a line.
//
// The rich half of a TextEdit, and of Qt's style (richstyle.js): most pages
// show neither, so richtext.js loads this when one of theirs first does, and
// a page's first load is without it.
import { flush, slot } from "../object.ts";
import { css } from "./color.ts";
import { rules, sized } from "./compute.ts";
import { forceActiveFocus, MouseFocusReason } from "./focus.ts";
import { fonts, metrics } from "./font.ts";
import { AltModifier, ControlModifier, LeftButton, MetaModifier, ShiftModifier } from "./keycodes.ts";
import { CancelGrabExclusive, receive } from "./pointer.js";
import { arrive, clothe, elements, markupInert, styledYet, survey } from "./richtext.js";
import { leading, monoLeading } from "./Text.js";
import { ALIGNS, dropped } from "./TextInput.js";

export { cascade, lineHeight } from "./richstyle.js";

rules(`.qq-chosen ::selection { background: var(--qq-selection); color: var(--qq-selected); }`);

const PARAGRAPH = " ";
const LINE = " ";
const OBJECT = "￼";

const BLOCKS = new Set(
  "address blockquote dd div dl dt h1 h2 h3 h4 h5 h6 li ol p pre table tbody td tfoot th thead tr ul".split(" "),
);
// HTML's white space, which runs together: not a no-break space.
const blank = (char) => char === " " || char === "\t" || char === "\n" || char === "\r" || char === "\f";
const kept = (element) => element.localName === "pre" || /^pre(-wrap)?$/.test(element.style.whiteSpace);

// The plain text of the nodes made of some markup (richtext.js `elements`),
// and where in it each node is: from where its first character is to where
// its last ends, and for a text, where each of its own characters went.
export function plain(nodes) {
  const marks = new Map();
  let text = "";
  let blocks = 0;
  // Whether the block being written has begun: an empty one is no block.
  let open = false;
  // Elements that start where their first character will go, which a
  // separator may come before.
  let waiting = [];
  const begin = () => {
    if (open) return;
    if (blocks > 0) text += PARAGRAPH;
    blocks++;
    open = true;
    for (const mark of waiting) mark.start = text.length;
    waiting = [];
  };
  const close = () => void (open = false);
  const walk = (children, keeping) => {
    for (const node of children) {
      if (node.nodeType === 3) {
        const data = node.data;
        const at = new Array(data.length + 1);
        for (let index = 0; index < data.length; index++) {
          const char = data[index];
          if (keeping && (char === "\n" || char === "\r")) {
            at[index] = text.length;
            begin();
            close();
          } else if (!keeping && blank(char)) {
            at[index] = text.length;
            const last = text[text.length - 1];
            if (open && last !== " " && last !== LINE) text += " ";
          } else {
            begin();
            at[index] = text.length;
            text += char;
          }
        }
        at[data.length] = text.length;
        marks.set(node, { start: at[0], end: text.length, at });
        continue;
      }
      if (node.nodeType !== 1) continue;
      const name = node.localName;
      const mark = { start: text.length, end: text.length };
      marks.set(node, mark);
      if (name === "br" || name === "img") {
        begin();
        mark.start = text.length;
        text += name === "br" ? LINE : OBJECT;
        mark.atom = true;
      } else if (name === "hr") {
        // A rule is a block of its own, with nothing in it.
        close();
        begin();
        mark.start = text.length;
        mark.atom = true;
        close();
      } else {
        const block = BLOCKS.has(name);
        if (block) close();
        if (open) mark.start = text.length;
        else waiting.push(mark);
        walk(node.childNodes, keeping || kept(node));
        if (waiting.includes(mark)) {
          waiting = waiting.filter((each) => each !== mark);
          mark.start = text.length;
        }
        if (block) close();
      }
      mark.end = text.length;
    }
  };
  walk(nodes, false);
  return { text, marks };
}

// Where a point of the page's (a node and an offset in it) is in the text.
export function offsetOf(made, node, offset) {
  const mark = made.marks.get(node);
  if (node.nodeType === 3) return mark ? mark.at[Math.min(offset, mark.at.length - 1)] : 0;
  const child = node.childNodes[offset];
  const after = child && made.marks.get(child);
  if (after) return after.start;
  return mark ? mark.end : made.text.length;
}

// Where a place in the text is in the page: in a text, or beside a line
// break or a picture.
export function pointOf(made, position, root) {
  for (const [node, mark] of made.marks) {
    if (node.nodeType === 3) {
      if (mark.end < position) continue;
      let index = 0;
      while (mark.at[index] < position) index++;
      return [node, index];
    }
    if (!mark.atom || mark.end < position) continue;
    const index = [...node.parentNode.childNodes].indexOf(node);
    return [node.parentNode, position <= mark.start ? index : index + 1];
  }
  return [root, root.childNodes.length];
}

// The word around a place in the text, as a double click selects it.
export function wordAt(text, position) {
  const word = (char) => char !== undefined && /[\p{L}\p{N}\p{M}_]/u.test(char);
  let start = position;
  let end = position;
  if (!word(text[position]) && word(text[position - 1])) start = end = position - 1;
  if (!word(text[start])) return [position, Math.min(position + 1, text.length)];
  while (word(text[start - 1])) start--;
  while (word(text[end])) end++;
  return [start, end];
}

// The nodes some markup is shown in, and their plain text.
export function model(markup) {
  markupInert();
  styledYet(markup);
  const nodes = [...elements(markup).childNodes];
  return { ...plain(nodes), nodes };
}

// Rich text laid out as Text lays it out, `limit` wide: as wide as the item
// when something decides its width. The survey is held with it, and so the
// copies of the pictures it made (richtext.js).
export function layout(self, limit = sized(self, "width") ? Math.max(self.width - self.leftPadding - self.rightPadding, 0) : Infinity) {
  fonts();
  const font = self.$edit.font();
  const mode = limit === Infinity ? 0 : self.wrapMode;
  const look = { kind: 2, font, line: leading(font, 1, false), mono: monoLeading(font, 1, false), pitch: metrics(font).height, limit, mode, most: 2147483647, elide: 3 };
  const found = survey(String(self.text ?? ""), look);
  return { found, look, width: found.width, height: found.height, count: found.lines, ascent: found.ascent };
}

// Where in the text a point of the page is, as a press or a drag puts the
// cursor there: above the text is its start, below it its end, beside a
// line the end of that line nearest it.
function caretAt(self, point) {
  const content = self.$markup;
  const made = self.$edit.plain();
  const frame = content.getBoundingClientRect();
  if (point.clientY < frame.top) return 0;
  if (point.clientY >= frame.bottom) return made.text.length;
  const x = Math.min(Math.max(point.clientX, frame.left), frame.right - 0.5);
  let node = null;
  let offset = 0;
  if (document.caretPositionFromPoint) {
    const found = document.caretPositionFromPoint(x, point.clientY);
    node = found?.offsetNode;
    offset = found?.offset ?? 0;
  } else {
    const found = document.caretRangeFromPoint?.(x, point.clientY);
    node = found?.startContainer;
    offset = found?.startOffset ?? 0;
  }
  if (node && content.contains(node)) return offsetOf(made, node, offset);
  return x <= frame.left ? 0 : made.text.length;
}

// What a TextEdit shows of its rich text (`show`), as read where it is heard.
export function look(self) {
  const made = self.$edit.layout();
  const room = self.height - self.topPadding - self.bottomPadding;
  return {
    made,
    model: self.$edit.plain(),
    left: self.leftPadding,
    top: self.topPadding + Math.max(dropped(self.verticalAlignment, room - made.height), 0),
    align: ALIGNS[self.effectiveHorizontalAlignment] ?? "left",
    color: css(self.color),
    selection: css(self.selectionColor),
    selected: css(self.selectedTextColor),
    start: self.selectionStart,
    end: self.selectionEnd,
    cursor: self.cursorPosition,
  };
}

// The anchor of the markup under a point, as the page has drawn it, or null:
// the topmost of the TextEdit's own elements there decides (Text.js).
function anchorUnder(self, point) {
  for (const element of document.elementsFromPoint(point.clientX, point.clientY)) {
    if (!self.$markup.contains(element)) continue;
    const anchor = element.closest("a[data-link]");
    return anchor && self.$markup.contains(anchor) ? anchor : null;
  }
  return null;
}

// The link at a point of the item, or an empty string: `linkAt`. A document
// hit-tests its characters as Qt's does: one is from just past its left edge
// to its right one, but a line ends at its end.
export function linkAt(self, x, y) {
  const frame = self.$node.getBoundingClientRect();
  const markup = self.$markup.getBoundingClientRect();
  for (const anchor of self.$markup.querySelectorAll("a[data-link]")) {
    for (const box of anchor.getClientRects()) {
      const left = box.left - frame.left;
      const top = box.top - frame.top;
      if (y < top || y >= top + box.height) continue;
      if (x > left && (x < left + box.width || (x === left + box.width && box.right < markup.right))) return anchor.dataset.link;
    }
  }
  return "";
}

// Rich text is selected in its plain text's characters.
export function select(self, start, end) {
  const length = self.length;
  if (start >= 0 && end >= 0 && start <= length && end <= length) choose(self, start, end);
}

// What is selected, in the plain text's characters.
export function choose(self, anchor, cursor) {
  const first = slot(self, "selectionStart").write(Math.min(anchor, cursor));
  const last = slot(self, "selectionEnd").write(Math.max(anchor, cursor));
  const moved = slot(self, "cursorPosition").write(cursor);
  if (first || last || moved) flush();
}

function hover(self, link) {
  if (!slot(self, "hoveredLink").write(link)) return;
  flush();
  self.linkHovered(link);
}

// Shown, not edited: what is selected can be copied, and all of it
// selected. The browser copies what the page has selected, which is what
// is shown selected here.
export function keyPressed(self, event) {
  const command = event.modifiers & (ControlModifier | MetaModifier) && !(event.modifiers & AltModifier);
  if (command && event.key === 65 /* A */) {
    self.selectAll();
    event.accepted = true;
    return true;
  }
  event.accepted = Boolean(command && event.key === 67 /* C */);
}

// Rich text takes a left press, as Qt's does: to select what is dragged
// over, a word on a double click, and to follow a link that is let go over
// again with nothing selected. A Flickable around it still sees the press,
// and takes it once it drags. What was selected when it was pressed (the
// link last followed, which a press without selectByMouse leaves selected)
// does not stop it, as in Qt.
export function press(self, point) {
  const state = self.$edit;
  if (point.button !== LeftButton) return false;
  state.pressed = anchorUnder(self, point);
  state.had = self.selectionStart !== self.selectionEnd;
  if (self.activeFocusOnPress && self.enabled) forceActiveFocus(self, MouseFocusReason);
  if (!self.selectByMouse) return state.pressed !== null;
  const at = caretAt(self, point);
  if (point.double) {
    const [start, end] = wordAt(state.plain().text, at);
    choose(self, start, end);
    return true;
  }
  const anchor = point.modifiers & ShiftModifier ? (self.cursorPosition === self.selectionStart ? self.selectionEnd : self.selectionStart) : at;
  state.selecting = anchor;
  choose(self, anchor, at);
  return true;
}

export function move(self, point) {
  const state = self.$edit;
  // Text that turned plain meanwhile has no markup to point into.
  if (state.selecting != null && state.rich()) choose(self, state.selecting, caretAt(self, point));
}

export function release(self, point) {
  const state = self.$edit;
  const pressed = state.pressed;
  state.pressed = null;
  state.selecting = null;
  const anchor = state.rich() ? anchorUnder(self, point) : null;
  if (pressed && anchor === pressed && (state.had || self.selectionStart === self.selectionEnd)) {
    // Qt selects the link it follows.
    const mark = state.plain()?.marks.get(anchor);
    if (mark) choose(self, mark.start, mark.end);
    self.linkActivated(anchor.dataset.link);
  }
  hover(self, anchor?.dataset.link ?? "");
}

export function grab(self, transition) {
  if (transition !== CancelGrabExclusive) return;
  const state = self.$edit;
  state.pressed = null;
  state.selecting = null;
  hover(self, "");
}

function hearLinks(self, content) {
  const state = self.$edit;
  state.listening = true;
  receive(self);
  const linked = (event) => event.target.closest?.("a[data-link]")?.dataset.link;
  // A pointer's press is the TextEdit's (`press`): what comes here to be
  // followed is a click no pointer made, as on a Text.
  content.addEventListener("click", (event) => {
    const link = linked(event);
    if (link === undefined || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (event.detail === 0) self.linkActivated(link);
  });
  content.addEventListener("mouseover", (event) => state.pressed || hover(self, linked(event) ?? ""));
  content.addEventListener("mouseout", () => state.pressed || hover(self, ""));
  // A load doesn't bubble: it is heard on its way down.
  content.addEventListener("load", arrive, true);
}

// Shows rich text in `content` as Text shows it (Text.js), and what is
// selected of it as the page's selection; `next` null puts it away for the
// field. What it shows now is returned, to be given as `shown` next time.
export function show(self, content, shown, next) {
  const field = self.$edit.field;
  // A prerender's document has no selection: what is selected is shown
  // once the page runs.
  const selection = content.ownerDocument.getSelection?.() ?? null;
  const ours = () => selection !== null && selection.rangeCount > 0 && content.contains(selection.anchorNode);
  if (!next) {
    if (!shown) return null;
    if (ours()) selection.removeAllRanges();
    content.replaceChildren();
    content.remove();
    delete self.$markup;
    field.style.display = "";
    hover(self, "");
    return null;
  }
  field.style.display = "none";
  if (!shown) {
    self.$node.append(content);
    self.$markup = content;
  }
  if (shown?.model !== next.model) content.replaceChildren(...next.model.nodes);
  clothe(content, next.made.look);
  content.classList.add("qq-chosen");
  const style = content.style;
  style.left = `${next.left}px`;
  style.top = `${next.top}px`;
  style.textAlign = next.align;
  style.color = next.color;
  style.setProperty("--qq-link", "#0000ff");
  style.setProperty("--qq-selection", next.selection);
  style.setProperty("--qq-selected", next.selected);
  if (!self.$edit.listening) hearLinks(self, content);
  const { start, end, cursor } = next;
  if (start === end) {
    if (ours()) selection.removeAllRanges();
  } else if (selection) {
    const [anchorNode, anchorOffset] = pointOf(next.model, cursor === start ? end : start, content);
    const [focusNode, focusOffset] = pointOf(next.model, cursor, content);
    selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
  }
  return next;
}
