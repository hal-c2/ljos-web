// A reload: a mounted root takes a new component and keeps its state where
// it can, as `ljos run --watch` does natively (ljos-ui ARCHITECTURE.md
// §12.1). The new root is made beside the old one; each object of the new
// tree that is an object of the old one takes what the running program gave
// it; then the new root takes the old one's place and the old one goes. A
// new root that cannot be made leaves the old one as it was.
//
// An object of the new tree is one of the old when it is at the same place
// by the same key, in this order of preference: its `id` (within the
// component it is written in, wherever it moved in it); its `objectName`;
// the row of a view it is the delegate of; its type and how many siblings
// of that type without an id or a name come before it. One of another type
// is made anew, and so is everything below it.
//
// It takes what was assigned to it while the program ran (a value a handler
// or the user gave, not one a binding works out), unless the file says
// something else of that property than it said before: an edited
// declaration wins. A value that is an object of the old tree is that
// object's in the new one, or nothing if it has none. Bindings and handlers
// are the new file's.
//
// A root that is a held block (`Ljos/Blocks/held.js`) is the page's, not the
// tree's: with another instance of the block in the old one's place, each
// keeps what it and its own objects hold, and only what the shell wrote
// inside it (`$wrote`) is given anything.
//
// Nothing here knows of a build tool: the Vite plugin calls `$reloaded` on a
// save, and a page that compiles QML itself calls `reload`.
import { $hot, asWritten, Copy, flush, made, mounted, slot } from "./object.ts";
import { keepTheme } from "./theme.js";

// What `reload` gave up on: the new component, made, threw.
export class ReloadError extends Error {
  name = "ReloadError";
}

// Reloads `handle` (what `mount` returned) with `Component`. The handle is
// the same one afterwards, with the new root in `object`.
export function reload(handle, Component) {
  if (!mounted.has(handle)) throw new ReloadError("only a root mounted with { reloadable: true } can be reloaded");
  const old = handle.object;
  const { element, options } = handle;
  const theme = keepTheme();
  const known = kept(old, handle.Component);
  let root = null;
  let object = null;
  let focused;
  let swapped = false;
  try {
    root = made(Component, handle.props, true);
    object = root.object;
    focused = root.within(() => pairedWith(known, object, Component));
    swapped = !!old.$node && !!object.$node && old.$node.parentNode === element;
    if (swapped) element.replaceChild(object.$node, old.$node);
    else if (object.$node) element.append(object.$node);
    root.within(() => object.$mounted?.(element, options));
  } catch (error) {
    // Whichever step it was, the old root is put back as if none was taken.
    if (swapped) element.replaceChild(old.$node, object.$node);
    else object?.$node?.remove();
    ended(root);
    theme();
    throw new ReloadError(`the reload was not applied: ${error?.message ?? error}`, { cause: error });
  }
  const before = handle.root;
  handle.root = root;
  handle.object = object;
  handle.Component = Component;
  ended(before);
  // A shell's root that is the block the last one's was is the same object,
  // and one that is a block may be in another shell by now.
  if (old !== object && old.$node?.parentNode === element) old.$node.remove();
  root.within(() => focused?.forceActiveFocus?.());
  flush();
  return handle;
}

// Which root is in the page is settled by then: what goes wrong as the other
// one ends is said, and changes nothing of that.
function ended(root) {
  try {
    root?.dispose();
  } catch (error) {
    reportError(error);
  }
}

// For the Vite plugin: each root mounted from `Old` takes `New`. Whether
// there was one; with none, whatever imported the file has to run again.
export function $reloaded(Old, New) {
  let any = false;
  for (const handle of [...mounted]) {
    if (handle.Component !== Old) continue;
    any = true;
    try {
      reload(handle, New);
    } catch (error) {
      console.error(error.message);
    }
  }
  return any;
}

// What a compiled file of a dev server says as it is loaded: from now on a
// root is reloadable unless `mount` is told otherwise.
export { $hot };

// What makes two objects the same object: a key in its tree, and its type.
const AMBIGUOUS = Symbol("ambiguous");

// `Clock` over `Rectangle`: the files an object is made from, and the type
// of the runtime's under them. The file reloaded is not one of them: the
// root is of the type its text says, whatever the component is called now.
function typeOf(object, reloaded, across = false) {
  if (across) return object.$type?.typeName;
  const is = object.$props?.$is;
  const files = (Array.isArray(is) ? is : [is]).filter((file) => file && file !== reloaded).map((file) => file.name);
  return [...files, object.$type?.typeName].join("<");
}

// Whether a component made the object: the root of a file or of an inline
// component, or a view's delegate. Its ids are its own, not those of the
// component around it.
const opens = (object) => object.$row !== undefined || object.$props?.$levels !== undefined;

// Every object of the tree under `root` by its key; `visit(object, key, from)`
// is told of each and of the one it was made in, parents first.
function keyed(root, reloaded, visit, across = false) {
  const walk = (object, key, scope, from) => {
    visit(object, key, from);
    const inner = opens(object) ? key : scope;
    const counts = new Map();
    for (const child of object.$born ?? []) {
      let own;
      if (child.$row !== undefined) own = `${key}/[${child.$row}]${typeOf(child, reloaded, across)}`;
      else if (child.$id) own = `${inner}#${child.$id}`;
      else {
        const name = child.$slots && "objectName" in child ? child.objectName : "";
        if (typeof name === "string" && name !== "") own = `${key}/@${name}`;
        else {
          const type = typeOf(child, reloaded, across);
          const nth = counts.get(type) ?? 0;
          counts.set(type, nth + 1);
          own = `${key}/${type}:${nth}`;
        }
      }
      walk(child, own, inner, object);
    }
  };
  walk(root, "", "");
}

function below(object, into) {
  for (const child of object.$born ?? []) {
    into.add(child);
    below(child, into);
  }
  return into;
}

// What the tree under `root` is keyed by and was given, apart from it: all a
// new tree needs of it, whether the old one is still there or not.
function kept(root, Old, across = false) {
  const olds = new Map();
  const all = new Set();
  const records = new Map();
  keyed(root, Old, (object, key) => {
    all.add(object);
    olds.set(key, olds.has(key) ? AMBIGUOUS : object);
    records.set(object, {
      type: typeOf(object, Old, across),
      props: object.$props,
      written: asWritten.get(object),
      assigned: Object.entries(object.$slots ?? {}).flatMap(([key, held]) => (held.assigned ? [[key, held.value, held.kind?.type]] : [])),
      focused: object.activeFocus === true && !object.$born?.some((child) => child.activeFocus === true),
      selection: typeof object.selectionStart === "number" && object.selectionStart !== object.selectionEnd ? [object.selectionStart, object.selectionEnd] : null,
      below: [...below(object, new Set())],
    });
  }, across);
  return { olds, all, records };
}

// Pairs the objects of the two trees and gives each new one what its old
// one was given. Answers the new object that is to have the keyboard.
// Ljos.Blocks' ShellLoader carries a reloaded shell with it too: the shell
// is not a mounted root, but its tree is recorded under the loader.
// `across`: the two trees are one place made by two builds (a shell
// compiled in the page taking over from the application's own, which
// stood in): a file of one is never a file of the other, and a shipped
// build names its files as its minifier chose, so each object pairs by
// its key and the type of the runtime's it is built on.
export function carry(oldRoot, Old, newRoot, New, { across = false } = {}) {
  return pairedWith(kept(oldRoot, Old, across), newRoot, New, across);
}

function pairedWith({ olds, all, records }, newRoot, New, across = false) {
  const pairs = new Map();
  const spent = new Set();
  // An object made anew, and those below it, are new whatever their keys.
  const anew = new Set();
  // What is a held block's own.
  const held = new Set();
  const wrote = newRoot.$wrote;
  keyed(newRoot, New, (object, key, from) => {
    if (wrote && (!from || (held.has(from) && !wrote.includes(object)))) held.add(object);
    if (object.$parent && anew.has(object.$parent)) {
      anew.add(object);
      return;
    }
    const old = olds.get(key);
    if (!old || old === AMBIGUOUS || spent.has(old) || pairs.has(old)) return;
    if (records.get(old).type !== typeOf(object, New, across)) {
      anew.add(object);
      for (const under of records.get(old).below) spent.add(under);
      return;
    }
    pairs.set(old, object);
  }, across);
  let focused = null;
  // One map for the whole reload: a list two properties share stays one.
  const copies = new Map();
  for (const [old, object] of pairs) {
    if (old === object || !held.has(object)) given(records.get(old), object, (value) => moved(value, all, pairs, copies));
    if (records.get(old).focused) focused = object;
  }
  return focused;
}

// A value that is an object of the old tree is the one at its place in the
// new tree; one with none there is no longer held. Lists and plain objects
// that reach one, however deep and even in a cycle, are copied with every
// such object moved, so nothing of the retired tree stays held. Only the
// parts on the way to one are copied, and each once per reload (`copies`),
// so a part two values share is still one part after it. Properties are
// read by their descriptors: a getter is never run (it may throw, or do
// something), and is carried over as it is, as are symbol keys, ones that
// are not enumerable, and what a property may be written or reconfigured.
function moved(value, all, pairs, copies) {
  if (all.has(value)) return pairs.get(value) ?? null;
  if (copies.has(value)) return copies.get(value);
  if (!plain(value)) return value;
  // Each part met, with the parts that hold it, and those that hold an old
  // object or a part already copied.
  const holders = new Map([[value, []]]);
  const reaching = [];
  const reach = [value];
  while (reach.length > 0) {
    const part = reach.pop();
    for (const key of Reflect.ownKeys(part)) {
      const own = Object.getOwnPropertyDescriptor(part, key);
      if (!own || !("value" in own)) continue;
      const item = own.value;
      if (all.has(item) || copies.has(item)) reaching.push(part);
      else if (plain(item)) {
        if (!holders.has(item)) {
          holders.set(item, []);
          reach.push(item);
        }
        holders.get(item).push(part);
      }
    }
  }
  const copied = new Set();
  while (reaching.length > 0) {
    const part = reaching.pop();
    if (copied.has(part)) continue;
    copied.add(part);
    // One at a time: a part held a million times has a million holders,
    // too many for one call's arguments.
    for (const holder of holders.get(part)) reaching.push(holder);
  }
  if (!copied.has(value)) return value;
  for (const part of copied) {
    const proto = Object.getPrototypeOf(part);
    const copy = Array.isArray(part) ? [] : Object.create(proto);
    if (Array.isArray(part) && proto !== Array.prototype) Object.setPrototypeOf(copy, proto);
    copies.set(part, copy);
  }
  const at = (item) => (all.has(item) ? (pairs.get(item) ?? null) : (copies.get(item) ?? item));
  for (const part of copied) {
    const copy = copies.get(part);
    for (const key of Reflect.ownKeys(part)) {
      const own = Object.getOwnPropertyDescriptor(part, key);
      if ("value" in own) own.value = at(own.value);
      Object.defineProperty(copy, key, own);
    }
    if (!Object.isExtensible(part)) Object.preventExtensions(copy);
  }
  return copies.get(value);
}

function plain(value) {
  if (Array.isArray(value)) return true;
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// Whether the file says the same of `key` in both: nothing, the same
// value, the same list or object as it was written, or the same binding.
function same(old, object, key) {
  const was = old.props && Object.getOwnPropertyDescriptor(old.props, key);
  const is = object.$props && Object.getOwnPropertyDescriptor(object.$props, key);
  if (!was || !is) return !was && !is;
  if (was.get || is.get) return said(old.props, key, was.get) === said(object.$props, key, is.get);
  if (Object.is(was.value, is.value)) return true;
  if (typeof was.value !== "object" && typeof is.value !== "object") return String(was.value) === String(is.value);
  const before = old.written?.get(key);
  const after = asWritten.get(object)?.get(key);
  // A copy speaks only for the value it was taken of: a held block's
  // properties can be given others later.
  if (!before || !after || before.value !== was.value || after.value !== is.value) return false;
  return alike(before.copy, after.copy, new Map());
}

// `get width() { return $bound([file, line, column], () => value) }`: a
// build with places has each binding say where it is written, whatever its
// minifier calls `$bound`. That moves with a line above it and is no part
// of what the binding says, so it is left out, but only where the compiler
// wrote it: at a key of the object's own (an attached one, `Layout$…`, is
// not wrapped, and the object it makes has no `$at`), in a level the
// compiler placed (`$at`, a name of its own), naming that level's file. Anything else is read whole, as before, so a
// call of the app's own that looks the same (`f(["Board.qml", 3, 5], …)`)
// is never taken for a place. Code written by hand that gives its props a
// `$at` and a getter of just that shape is read without its place.
const PLACE = /^(get[^{]*\{\s*return\s+[\w$]+\(\s*\[\s*)("[^"\\\n]*"|'[^'\\\n]*'|`[^`\\$\n]*`)(\s*,)\s*\d[\de]*\s*,\s*\d[\de]*\s*(\]\s*,\s*\(\)\s*=>)/;

function said(props, key, get) {
  const text = String(get);
  if (typeof get !== "function" || /^[A-Z$]/.test(key)) return text;
  // The level whose own getter it is: a component's root has the file's
  // and the instance's, and `$at` on the whole is only the outer one's.
  const level = (props.$levels ?? [props]).findLast((level) => Object.getOwnPropertyDescriptor(level, key)?.get === get);
  const file = level && Object.getOwnPropertyDescriptor(level, "$at")?.value?.[0];
  const found = typeof file === "string" && PLACE.exec(text);
  if (!found || found[2].slice(1, -1) !== file) return text;
  return found[1] + found[2] + found[3] + found[4] + text.slice(found[0].length);
}

// Whether two copies hold the same, each pair of their parts looked at once
// however often they share one.
function alike(before, after, met) {
  if (!(before instanceof Copy) || !(after instanceof Copy)) return Object.is(before, after);
  let others = met.get(before);
  if (others?.has(after)) return true;
  if (before.kind !== after.kind || before.keys.length !== after.keys.length) return false;
  if (!others) met.set(before, (others = new Set()));
  others.add(after);
  return before.keys.every((key, at) => key === after.keys[at] && alike(before.values[at], after.values[at], met));
}

function given(old, object, map) {
  for (const [key, value, type] of old.assigned) {
    if (!same(old, object, key)) continue;
    const into = slot(object, key);
    // A property whose type changed starts from what the file says.
    if (!into || into.kind?.type !== type) continue;
    try {
      into.write(map(value));
    } catch (error) {
      if (!error.refused) throw error;
    }
  }
  // The text the user typed is kept with where the cursor was in it.
  if (typeof object.select === "function" && old.selection) object.select(...old.selection);
}
