// A block of a page with a live shell (`qml({ liveShell })`): one instance
// of it for the page, which every shell that shows it shows. A shell is
// what the visitor changes; the blocks are what the site keeps, so a basket
// still holds what was bought when another shell is dropped.
//
// The instance is made apart from any shell, by the id (or the name) the
// shell gives it and by which use of that it is among the uses written in its
// shell: `Card {} Card {}` are one instance each, the same again in the next
// shell. A shell that drops `basket` and writes `cart` has a new one. What
// comes and goes while the page runs (a Repeater's rows, a Loader's item, what
// `createObject` makes) is no use of that kind: it is made anew each time, and
// goes when it goes. So is a block used inside a block, which is that block's
// own, as any object inside it.
//
// All a use says besides is under the instance for as long as the use lasts,
// and taken off when the shell goes: what it sets is a layer over what the
// block says, what it handles is connected, what it writes inside it is put
// where the block puts its children, and what it declares is kept apart, on
// an object of its own, and reached through the instance. The block's own
// state is the block's. The shell's id names the instance itself, so a binding
// of the shell that reads `basket.count` reads the block's.
//
// Several shells on a page may show one instance, and a reload makes the next
// shell before the last one goes. The instance is one item, in one place: the
// last shell to show it has it, and when that shell lets go of it, however it
// does, it goes back to the one before that still shows it (#533).
import { createRoot, getOwner, onCleanup, runWithOwner } from "solid-js";
import { connect, currentParent, defineType, inherit, inside, instantiate, madeOnDemand, override, QtObject, settle, slot } from "../../object.ts";
import { cull } from "../../QtQuick/placing.ts";
import { untrack } from "#kernel";

const hide = (self, name, value) => Object.defineProperty(self, name, { value, writable: true, configurable: true });

// Of each block, the uses there are of it, the last to come last, and the one
// whose place it is in (`holder`).
const kept = new WeakMap();
// All uses there are, of any block.
const uses = new Set();

// Told each time a block may have changed hands, for a shell to say what it
// waits for (`waiting`).
export const hands = new Set();
const told = () => {
  for (const tell of hands) tell();
};

// A use of `block` in `shell`, from now until the owner it is made in goes.
function comes(block, name, shell) {
  const own = kept.get(block);
  const use = { block, name, shell, owner: getOwner(), parts: [], saying: [], ends: [], place: null, failed: false };
  hushed(own.uses.at(-1));
  own.uses.push(use);
  uses.add(use);
  onCleanup(() => {
    uses.delete(use);
    leaves(use);
    tried(settle);
    told();
  });
  return use;
}

// What is done of one shell as another goes, or comes: that one has no part
// in what goes wrong with it, so it is said and the rest is done.
function tried(work) {
  try {
    work();
    return true;
  } catch (error) {
    reportError(error);
    return false;
  }
}

// `use` is over. All that ends with it ends here, in this order: what is done
// here is done to the instance another use is about to have. One the instance
// cannot come back to has `failed`: it is over too, though its shell is still
// there, and the instance goes to the one before that, or nowhere.
function leaves(use) {
  const own = kept.get(use.block);
  const at = own.uses.indexOf(use);
  if (at < 0) return;
  own.uses.splice(at, 1);
  hushed(use);
  use.ends.forEach(tried);
  const back = (next, work) => {
    if (tried(work)) return;
    next.failed = true;
    leaves(next);
  };
  const next = own.uses.at(-1);
  if (next && at === own.uses.length) back(next, () => next.parts.forEach((part) => spoken(next, part)));
  if (own.holder === use) {
    const to = (own.holder = own.uses.findLast(({ place }) => place));
    if (to) back(to, () => moved(use, to));
    else use.place.empty();
    tried(() => use.place.off());
  }
  use.place?.mark?.remove();
}

// What only one use at a time can say of the instance: `part` does it, in an
// owner of its own that takes it off again, and the last use to come has its
// parts on. Those of the one before are off by then, so what is there is what
// the block's own file said.
function says(use, part) {
  use.parts.push(part);
  spoken(use, part);
}

function spoken(use, part) {
  runWithOwner(use.owner, () =>
    createRoot((end) => {
      use.saying.push(end);
      untrack(part);
    }),
  );
}

function hushed(use) {
  use?.saying.splice(0).forEach(tried);
}

// What the parent of an item places of it (`Slot.place`), as a positioner, a
// layout and a stack do. An item of theirs goes with them, and the instance
// does not: what is placed of it is its place's, taken off as it leaves and
// there again as it comes back, as a parent that never heard it was gone
// places nothing anew. A size that yields to one the instance is given is not
// there again once it has been given one.
const PLACED = ["x", "y", "width", "height", "visible"];

function moved(from, to) {
  const { block } = to;
  const slots = PLACED.map((key) => slot(block, key));
  if (from) from.placed = [block.$culled, ...slots.map((at) => at && [at.placed, at.yields, at.value, at.bound])];
  // A parent told first does not place it once more, for what is taken off.
  if (from && !from.place.mark) from.place.off();
  const [culled, ...placed] = to.placed ?? [];
  if (block.$node) cull(block, Boolean(culled));
  slots.forEach((at, index) => {
    const [value, yields, given, bound] = placed[index] ?? [];
    at?.place(yields && (given !== at.value || bound !== at.bound) ? undefined : value, yields);
  });
  to.place.on();
}

// Gives the instance to `use`, whose place is `place`: `on` puts it there,
// also when it comes back, and `off` is told that it is elsewhere. It is in
// the new place before the old one lets go, so it is never without one. One
// that cannot be put there leaves the old place as it was, to go back to.
function takes(use, place) {
  const own = kept.get(use.block);
  const before = own.holder;
  use.place = place;
  own.holder = use;
  moved(before, use);
  if (before !== use) before?.place.off();
  told();
}

// What the shell shown in `element`, whose root is `root`, does not show
// though it says so, as another shell has it or it could not come back
// (`failed`): the uses of those blocks. A block that is neither an item nor a
// node is nowhere, and in every shell.
export function waiting(root, element) {
  const at = [...uses].findLast(({ block, place }) => block === root && place?.element === element);
  const shell = at?.shell ?? root;
  return [...uses].filter((use) => use.shell === shell && use.place && kept.get(use.block).holder !== use && (use.block.$node || use.block.$spatial));
}

// Whether `root`, the root of the shell shown in `element`, is a block that
// is not there: `waiting`'s answer for the root alone, asked at any time.
export function elsewhere(root, element) {
  const own = kept.get(root);
  return Boolean(own && (root.$node || root.$spatial)) && own.holder?.place.element !== element;
}

// Where the instance is in the shell: in its place among its parent's
// children (`$siblings`), as a Repeater's delegates are, while it is not
// itself an item there. An item's parent takes the items among them and a
// node's the nodes (`Item.js`, `QtQuick3D/Node.js`); a block that is
// neither, a QtObject, has no place among them.
const Placed = defineType("Placed", QtObject, {
  methods: {
    $siblings() {
      this.$track();
      const use = this.$use;
      const { block } = use;
      return kept.get(block).holder === use && (block.$node || block.$spatial) ? [block] : [];
    },
  },
  setup(self, props) {
    const use = props.$use;
    const { block } = use;
    hide(self, "$use", use);
    // What `mount` shows of a shell whose root this is (`made`, object.ts).
    hide(self, "$block", block);
    const parent = self.$parent;
    // The shell's root is where `mount` puts it (`rootPlace`).
    if (!parent) return;
    const off = () => self.$touch((version) => version + 1);
    takes(use, {
      on() {
        slot(block, "parent")?.write(parent);
        off();
      },
      off,
      empty() {
        if (untrack(() => block.parent) === parent) slot(block, "parent")?.write(null);
      },
    });
  },
});

// The place of a block that is a shell's root: `element`, where `mount` has
// just put it. What its type does with an item that is mounted (`$mounted`)
// is done anew each time it comes back, to the spot `mark` keeps.
function rootPlace(use, element, options, room) {
  const { block } = use;
  const mark = document.createComment("");
  block.$node?.before(mark);
  let end;
  return {
    element,
    mark,
    on() {
      this.off();
      let there;
      if (block.$node && mark.nextSibling !== block.$node) {
        // Before the block is in it, as `mount` reads it.
        room = { width: element.clientWidth, height: element.clientHeight };
        there = new Set(element.childNodes);
        element.append(block.$node);
      }
      runWithOwner(use.owner, () =>
        createRoot((dispose) => {
          end = dispose;
          untrack(() => Object.getPrototypeOf(block).$mounted.call(block, element, options, room));
        }),
      );
      // The type puts what it shows the block in at the element's end.
      if (there) mark.after(...[...element.childNodes].filter((node) => !there.has(node)));
    },
    off() {
      end?.();
      end = undefined;
    },
    // A root that goes leaves its element as it is, as any does (`mount`).
    empty() {
      if (use.failed) block.$node?.remove();
    },
  };
}

const instances = new Map();
const blocks = new WeakSet();
const taken = new WeakMap();
const places = new WeakMap();
let making = 0;
// The shell whose uses are being made inside a use of a block: they are that
// shell's, though the block they are put in has no parent to find it by.
let shellOfUse;

// The shell an object being made is in, by its root; none for the root itself.
function shellRoot() {
  if (shellOfUse !== undefined) return shellOfUse;
  let root = currentParent();
  while (root?.$parent) root = root.$parent;
  return root;
}

// Which use of `key` this is among those written in this shell.
function claim(shell, key) {
  let claimed = taken.get(shell);
  if (!claimed) taken.set(shell, (claimed = new Set()));
  let index = 0;
  while (claimed.has(`${key}/${index}`)) index++;
  const use = `${key}/${index}`;
  claimed.add(use);
  return use;
}

function instanceOf(Block, key) {
  let block = instances.get(key);
  if (block) return block;
  // Where the block's file puts what is written inside an instance of it, as
  // it is read: nothing is there yet, and the uses bring it.
  let place;
  const holding = {
    $holding: true,
    get children() {
      place ??= currentParent();
      return [];
    },
  };
  making++;
  try {
    block = instantiate(Block, holding, null, null).object;
  } finally {
    making--;
  }
  blocks.add(block);
  places.set(block, place ?? block);
  kept.set(block, { uses: [], holder: undefined });
  // `mount` tells its root where it is, and the last use to come is that root.
  if (block.$mounted) hide(block, "$mounted", (element, options, room) => {
    const use = kept.get(block).uses.at(-1);
    takes(use, rootPlace(use, element, options, room));
  });
  instances.set(key, block);
  return block;
}

// `Panel { Text {} }`: made in the shell, under its owner, so that they go
// with it, and put where the block's file says.
function written(use, props, root, parent) {
  const { block, shell } = use;
  const place = places.get(block);
  const outer = shellOfUse;
  // A reload knows a plain item by what it was made in: the shell's, though
  // it is the block they are put in. A block that is the shell's root is what
  // they were made in, one shell's at a time.
  const had = Object.getOwnPropertyDescriptor(place, "$born");
  const born = root ? (parent?.$born ?? root.$born) : had && [];
  if (born) hide(place, "$born", born);
  shellOfUse = shell;
  let made;
  try {
    made = inside(place, () => untrack(() => [props.children].flat(Infinity).flatMap(flattened)));
  } finally {
    shellOfUse = outer;
    if (had) Object.defineProperty(place, "$born", had);
    else if (born) delete place.$born;
  }
  if (!root) {
    says(use, () => {
      hide(block, "$wrote", made);
      if (!born) return;
      const all = place.$born;
      all.push(...born);
      onCleanup(() => hide(place, "$born", place.$born.filter((child) => !born.includes(child))));
    });
  }
  const [name, list] = block.$props.$default ?? [];
  if (name) {
    says(use, () => {
      const layer = override(block, name, { value: list ? made : (made.at(-1) ?? null) });
      onCleanup(() => layer.remove());
    });
    return;
  }
  if (!place.$add && made.length) console.warn(`${block.$type.typeName} has nowhere to put what a use of it writes inside it`);
  says(use, () => {
    for (const child of made) place.$add?.(child);
    onCleanup(() => {
      for (const child of made) {
        place.$remove?.(child);
        child.$node?.remove();
      }
    });
  });
}

const flattened = (made) => (typeof made === "function" && !made.$component && !made.proto ? [made()].flat(Infinity).flatMap(flattened) : made == null ? [] : [made]);

// What a use declares, on an object of its own for as long as the use lasts:
// the block's own type does not change for one shell's sake. It is reached
// through the use's own id, and through the instance where the block has no
// member of that name, so that `parent.extra` of what the use writes inside
// it reads it too.
function declared(use, self, given) {
  const { block } = use;
  const layer = QtObject(given);
  const names = new Set([...Object.getOwnPropertyNames(layer.$type.proto), ...Object.keys(given.$functions ?? {})]);
  names.delete("constructor");
  for (const name of Object.keys(given.$aliases ?? {})) names.add(name).add(`${name}Changed`);
  const reached = (from, name) =>
    Object.defineProperty(from, name, { get: () => layer[name], set: (value) => (layer[name] = value), enumerable: false, configurable: true });
  if (self && self !== block) for (const name of names) reached(self, name);
  if (!block.$uses) hide(block, "$uses", new Set());
  block.$uses.add(layer);
  use.ends.push(() => block.$uses.delete(layer));
  says(use, () => {
    for (const name of names) {
      if (name in block) continue;
      reached(block, name);
      onCleanup(() => delete block[name]);
    }
  });
}

// `Layout.fillWidth`: said of the instance, over what the block's file said,
// by whichever attached type is asked of it.
function attached(use, props, types) {
  const { block } = use;
  const keys = Object.keys(props).filter((key) => types.some((type) => key.startsWith(`${type.typeName}$`)));
  says(use, () => {
    const under = keys.map((key) => [key, Object.getOwnPropertyDescriptor(block.$props, key)]);
    for (const key of keys) Object.defineProperty(block.$props, key, { ...Object.getOwnPropertyDescriptor(props, key), configurable: true });
    const mine = [];
    const home = block.$owner;
    hide(block, "$owner", getOwner());
    try {
      for (const type of types) {
        if (block.$attached) delete block.$attached[type.typeName];
        type.attached?.(block);
        mine.push([type.typeName, block.$attached?.[type.typeName]]);
      }
    } finally {
      hide(block, "$owner", home);
    }
    onCleanup(() => {
      for (const [key, was] of under) {
        if (was) Object.defineProperty(block.$props, key, was);
        else delete block.$props[key];
      }
      // What starts a handler's animation (`$starts`) attached no object.
      for (const [name, object] of mine) if (object && block.$attached?.[name] === object) delete block.$attached[name];
    });
  });
}

// The `objectName` a use's levels give, as `inherit` merges them: the level
// given last says it. Which block a use is must be known before the merge,
// which needs the block's type, so this reads only that one name.
function named(given) {
  let saying;
  for (let level = given; level; level = level.$given) {
    if (Object.prototype.propertyIsEnumerable.call(level, "objectName")) saying = level;
  }
  return saying?.objectName;
}

// The id of a use that is a compiled shell's root. A file's root makes its
// own object, without the id the file gives it, as no one but a block asks
// for it: qmlc says it beside the object where the root is a block (`$id`).
// The outermost level is the shell's own; one inside it is that of a file
// built on the block, whose id is the file's.
function rooted(given) {
  let level = given;
  while (level.$given?.$given) level = level.$given;
  return level.$id;
}

// What a block's compiled component is for a page with a live shell. `name`
// is the block's `Module/Name`: its function's name is only its file's, which
// a block of another module may share.
export function $held(Block, name) {
  function Held(given) {
    const root = shellRoot();
    if (making > 0 || madeOnDemand() || blocks.has(root)) return Block(given);
    const id = given.$self?.$id ?? (root ? undefined : rooted(given));
    // A shell whose root is this use has no object yet to be known by.
    const shell = root ?? {};
    const block = instanceOf(Block, claim(shell, `${name}#${id ?? named(given) ?? ""}`));
    const use = comes(block, name, shell);
    // What this use writes inside a shell's root, for a reload to tell from
    // what is the block's own.
    if (!root) says(use, () => hide(block, "$wrote", []));
    // Which names are groups (`font`) is the block's type's to say, as it is
    // `create`'s for one made where it is used: a group given whole drops
    // what a file on the way said of its members.
    const props = given.$given ? inherit(given, given.$given, (key) => Boolean(block.$type?.groups[key])) : given;
    const self = props.$self;
    if (self && self !== block) {
      Object.setPrototypeOf(self, block);
      self.$touch((version) => version + 1);
    }
    const parent = currentParent();
    const types = props.$attach ?? [];
    const declarations = [props.$declare ?? []].flat();
    const own = new Set(Object.keys(props.$aliases ?? {}));
    for (const { properties, signals } of declarations) {
      for (const property of Object.keys(properties ?? {})) own.add(property);
      for (const signal of signals ?? []) own.add(signal);
    }
    for (const property of [...own]) own.add(`${property}Changed`);
    const layered = {};
    for (const key of ["$declare", "$aliases", "$functions"]) if (props[key]) layered[key] = props[key];
    const copy = (key) => Object.defineProperty(layered, key, Object.getOwnPropertyDescriptor(props, key));
    runWithOwner(use.owner, () => {
      for (const key of Object.keys(props)) {
        if (key[0] === "$" || key === "children") continue;
        const descriptor = Object.getOwnPropertyDescriptor(props, key);
        const handled = /^on([A-Z]\w*)$/.exec(key)?.[1];
        const member = handled ? handled[0].toLowerCase() + handled.slice(1) : key;
        if (own.has(member) || key.startsWith("Component$")) {
          copy(key);
          continue;
        }
        if (types.some((type) => key.startsWith(`${type.typeName}$`))) continue;
        if (handled) {
          connect(block, member, (...args) => descriptor.value?.(...args));
          continue;
        }
        if (!slot(block, key)) {
          console.warn(`${name}: a use of it cannot say \`${key.replaceAll("$", ".")}\`: the block has no such member`);
          continue;
        }
        const layer = override(block, key, descriptor.get ? { binding: () => descriptor.get.call(props) } : { value: descriptor.value });
        use.ends.push(() => layer.remove());
      }
      if (Object.keys(layered).length > 0) declared(use, self, layered);
      if ("children" in props) written(use, props, root, parent);
      if (types.length > 0) attached(use, props, types);
    });
    return Placed({ $use: use });
  }
  Object.setPrototypeOf(Held, Block);
  Held.$held = Block;
  return Held;
}
