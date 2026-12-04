// The element an item is: HTML's own for what its role says, where HTML
// has one, and a `div` where it has none. A heading is an `h2`, a button
// a `button`, a window's client area `main`, a list `ul` and its items
// `li`: what reads the page (a screen reader, a crawler, the browser's
// reader view, a page with no script at all) reads them as it reads any
// page's, and nothing wraps them in a `div` to say so.
//
// The tag is chosen as the item is made, from its role as written then
// or as its type gives it: a page prerendered and the same page hydrated
// choose alike, which is what lets hydration take the prerendered
// element over (`hydrate` in `../object.ts`, which checks the tag). A
// role that changes later is said with ARIA on the element made first
// (Accessible.ts). A heading's level is different: what reads the tag
// (a crawler, the reader view, a test that asks for a level) reads an
// `h1` as a first level's whatever ARIA says on it, so a heading whose
// level changes becomes the element of its new level (`leveled`).
//
// What HTML's parser does not let stand is never chosen: the prerendered
// page is parsed as HTML before any script runs, and an element the
// parser moves or closes is not where hydration looks for it. So no
// `button` or `a` is made inside another of either, no heading inside a
// heading, no `form` inside a `form`, and an `li` only where its nearest
// list or list item is a list; each of those is a `div` with its role.
// A table stays a `div` too: its parser moves whatever is not a row or
// a cell out of it, and an item's children are anything. So does a
// paragraph: any `div` in a `p` closes it.
import { untrack } from "#kernel";
import { currentParent, effect, outsideTheCount, whenTakenOver } from "../object.ts";
import { Role, roleOf } from "./Accessible.ts";
import { receivers } from "./receivers.js";

// The elements HTML's parser places by what they are in (`stands`), as
// patterns of their names: a heading's is Accessible.ts's too, and the
// page's first load carries it once.
const INTERACTIVE = /^(a|button)$/;
const HEADINGS = /^h[1-6]$/;
const LISTS = /^(ul|ol|li)$/;
const FORMS = /^form$/;

// The tag for each role that has one of HTML's own, by role; a heading's
// and a list's depend on the item too (`level`, `ordered`, in `tagOf`).
// A dialog, a menu, a tab and the like have no element HTML's parser
// takes as an item's: a `dialog` is hidden until a script opens it, a
// `menu` is a list. They stay `div`s, said with ARIA. A plain object,
// as Accessible.ts's ARIA is: every page loads it first.
const TAGS = {
  [Role.Link]: "a",
  [Role.Button]: "button",
  [Role.ButtonDropDown]: "button",
  [Role.ButtonMenu]: "button",
  [Role.Client]: "main",
  [Role.Main]: "main",
  [Role.Banner]: "header",
  [Role.Navigation]: "nav",
  [Role.Footer]: "footer",
  [Role.ContentInfo]: "footer",
  [Role.ListItem]: "li",
  [Role.Form]: "form",
  [Role.Section]: "section",
  [Role.ComplementaryContent]: "aside",
  [Role.BlockQuote]: "blockquote",
};

// A heading's level, as Accessible.ts reads it: the item's own
// `headingLevel`, from 1 to 6, and 2 when it says none. A level past 6
// is ARIA's to say on an `h6`.
function level(props) {
  return elementLevel(read(props, "headingLevel"));
}
function elementLevel(given) {
  const level = Number(given);
  return Number.isInteger(level) && level >= 1 ? Math.min(level, 6) : 2;
}

// What the item is given for `name`, as written: a binding to what is
// not made yet is nothing yet.
function read(props, name) {
  try {
    return untrack(() => props[name]);
  } catch {
    return undefined;
  }
}

// The role as written, else as the item's type gives it (a `Button`'s,
// an `ItemDelegate`'s).
function roleAt(self, props) {
  const written = read(props, "Accessible$role");
  if (written !== undefined && written !== null) return Number(written);
  try {
    return Number(untrack(() => roleOf(self)));
  } catch {
    return Role.NoRole;
  }
}

// The nearest element `kind` names that the item's element will be in: up
// the elements of what it is made in (or `from`, the parent it is given),
// and of what that is made in (`up`), for an element not placed yet.
function nearest(kind, from, up) {
  return untrack(() => {
    const seen = new Set();
    for (let at = from ?? currentParent(); at; at = up ? up(at) : (at.$parent ?? at.$declaredIn)) {
      for (let up = at.$node; up && !seen.has(up); up = up.parentNode) {
        seen.add(up);
        if (kind.test(up.localName)) return up.localName;
      }
    }
    return null;
  });
}

// Whether HTML's parser keeps `tag` where the item is made.
function stands(tag, from, up) {
  if (INTERACTIVE.test(tag)) return nearest(INTERACTIVE, from, up) === null;
  if (HEADINGS.test(tag)) return nearest(HEADINGS, from, up) === null;
  if (FORMS.test(tag)) return nearest(FORMS, from, up) === null;
  if (tag === "li") {
    const list = nearest(LISTS, from, up);
    return list === "ul" || list === "ol";
  }
  return true;
}

export function tagOf(self, props) {
  const role = roleAt(self, props);
  const tag =
    role === Role.Heading ? `h${level(props)}`
    : role === Role.List ? (read(props, "ordered") === true ? "ol" : "ul")
    : (TAGS[role] ?? labelOf(props));
  // Where it is put is its `parent` when it is given one as it is made,
  // not what it is written in. One not made yet is judged later (`placed`).
  return tag === "div" || stands(tag, given(props, "parent") ? read(props, "parent") : undefined) ? tag : "div";
}

function given(props, name) {
  try {
    return name in props;
  } catch {
    return false;
  }
}

// An item with no element of its own that is the label of another
// (`Accessible.labelFor`) is a `label`: a press on it is a press on the
// field it labels, as on any page's (Accessible.ts points it there).
function labelOf(props) {
  return given(props, "Accessible$labelFor") ? "label" : "div";
}

// A button is one that does nothing of the browser's: inside a form it
// would send the form.
export function made(node) {
  if (node.localName === "button") node.setAttribute("type", "button");
}

// A heading made as one of HTML's (not a `div` in another heading) is
// the element of its level as the level changes: the item is given a
// new element, which holds what the old one held and says what it
// said, where the old one stood. Whatever writes to an item's element
// asks for `$node` as it writes, so it writes to the new one.
//
// A level that settles after the heading is made (bound to what a
// completion sets) is the one a prerender writes, and a hydration takes
// that element over whatever level the heading is made at (`hydrate` in
// `../object.ts`). So while a hydration takes the page over, the heading
// keeps the element it was given, and once it is done it is the element
// of the level it settled at: the prerender's, swapped for nothing.
export function leveled(self) {
  if (!HEADINGS.test(self.$node.localName)) return;
  const tagNow = () => `h${elementLevel(self.headingLevel)}`;
  // Read again when it runs: what a hydration held back is the level
  // the heading has once it is done, not the one it had when asked.
  effect(tagNow, () => whenTakenOver(self.$node.ownerDocument, () => retag(self, untrack(tagNow))));
}

// An item HTML's parser places by what it is in is judged again wherever
// a program puts it later (its `parent`, or that of what it is in): one
// that would be closed or moved there is a `div` with its role from then
// on, as one made there is. It is never one of HTML's again, so a page
// prerendered after the move and the same page hydrated agree.
const PLACED = /^(a|button|h[1-6]|form|li)$/;

export function placed(self) {
  if (!PLACED.test(self.$node.localName)) return;
  effect(
    () => {
      // Reading every ancestor's `parent` here makes a move anywhere above
      // run this again; the loop has no body on purpose.
      for (let at = self.parent; at; at = at.parent);
      const tag = self.$node.localName;
      return tag === "div" || stands(tag, untrack(() => self.parent), (at) => at.parent);
    },
    (stays) => {
      if (stays) return;
      const was = self.$node;
      retag(self, "div");
      // What only a button or a link reads goes; a level is ARIA's to say.
      self.$node.removeAttribute("type");
      self.$node.removeAttribute("href");
      if (HEADINGS.test(was.localName)) {
        const level = Number(untrack(() => self.headingLevel));
        self.$node.setAttribute("aria-level", Number.isInteger(level) && level >= 1 ? String(level) : "2");
      }
    },
  );
}

// A listener a type puts on its item's element itself, not through the
// scene's (receivers.js): it is on whichever element the item is.
export function listen(self, type, listener) {
  (self.$listeners ??= []).push([type, listener]);
  self.$node.addEventListener(type, listener);
}

function retag(self, tag) {
  const was = self.$node;
  // A div an item became where it was put stays one (`placed`).
  if (was.localName === "div" || tag === was.localName) return;
  // No type's making asks for it, so no hydration counts it (object.ts).
  const node = outsideTheCount(() => document.createElement(tag));
  for (const name of was.getAttributeNames()) node.setAttribute(name, was.getAttribute(name));
  // It stands for the making the old one did: a prerender writes it under
  // that making's number (`$hk` and `$kind`, server/dom.js), which is how
  // the hydration finds it.
  if (was.$hk !== undefined) {
    node.$hk = was.$hk;
    node.$kind = was.$kind;
  }
  for (const [type, listener] of self.$listeners ?? []) node.addEventListener(type, listener);
  const receiver = receivers.get(was);
  if (receiver) {
    receivers.delete(was);
    receivers.set(node, receiver);
  }
  // What has focus, the heading or a field in it: a field taken out of
  // the page loses it, and its selection with it.
  const active = was.ownerDocument?.activeElement ?? null;
  const within = active !== null && active !== was && was.contains?.(active) ? active : null;
  const selection = within && typeof within.selectionStart === "number" ? [within.selectionStart, within.selectionEnd, within.selectionDirection] : null;
  // In the page first, so a browser that moves an element keeping its
  // state (`moveBefore`) moves the children with their focus, and no blur
  // is told; one that cannot gets it back below.
  was.before(node);
  const moves = typeof node.moveBefore === "function" && node.isConnected;
  for (const child of [...was.childNodes]) moves ? node.moveBefore(child, null) : node.append(child);
  was.remove();
  self.$node = node;
  if (active === was) node.focus({ preventScroll: true });
  else if (within && within.ownerDocument.activeElement !== within) {
    within.focus({ preventScroll: true });
    if (selection) within.setSelectionRange(...selection);
  }
}
