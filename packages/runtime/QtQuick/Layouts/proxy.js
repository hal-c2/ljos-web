// `LayoutItemProxy` of `import QtQuick.Layouts`. It is no layout, and in a
// file of its own a page that only has layouts doesn't load it.
import { onCleanup, runWithOwner } from "solid-js";
import { defineType, effect, goes, slot, whenHeld } from "../../object.ts";
import { Item } from "../Item.js";
import { untrack } from "#kernel";

// What a proxy says of its target, where it is and how big all at once.
const BOX = ["x", "y", "width", "height"];
const SAID = ["parent", "visible", ...BOX];

// Says one of them: until the target is told something else, by a program or
// by a binding of its own (see `proxied`). That it is shown a proxy says
// first, so a binding of that has its word after what follows.
function say(target, key, value) {
  const at = slot(target, key);
  if (at.placed === value && at.yields) return;
  if (key !== "visible") for (const said of key === "parent" ? [key] : BOX) target.$proxies.said.add(said);
  at.place(value, true);
}

// Puts a target in a proxy, or in nothing: out of what it was in first.
function move(target, parent) {
  const old = untrack(() => target.parent);
  if (old === parent) return;
  old?.$remove(target);
  say(target, "parent", parent);
  goes(target);
  parent?.$add(target);
}

// A target is as big as the proxy that has it, and where that is: inside it,
// unless a program put it in something else since.
function fit(proxy, target) {
  const { width, height } = proxy.$box;
  const at = untrack(() => {
    const { parent } = target;
    if (parent === proxy) return { x: 0, y: 0 };
    return parent && proxy.mapToItem(parent, 0, 0);
  });
  if (at) {
    say(target, "x", at.x);
    say(target, "y", at.y);
  }
  say(target, "width", width);
  say(target, "height", height);
}

function take(proxy, target) {
  target.$proxies.controller = proxy;
  say(target, "visible", true);
  move(target, proxy);
  fit(proxy, target);
}

// The proxies of an item, in the order they are asked in, and the one that
// has it. Once it is destroyed, as a Loader's is, no proxy has it for its
// target any more, and none is given it again.
function proxied(target) {
  if (target.$proxies) return target.$proxies;
  const proxies = (target.$proxies = { controller: null, all: [], gone: false, said: new Set() });
  runWithOwner(target.$owner, () => {
    onCleanup(() => {
      proxies.gone = true;
      for (const proxy of proxies.all) proxy.$touch((version) => version + 1);
    });
    // What a binding of the target's own comes to is said after what its
    // proxy said, and it has what was said last. Not where the binding only
    // follows what the proxy says, as `height: width / 2` does: that is the
    // proxy's word still, as it is in Qt.
    let had = null;
    effect(
      () => {
        const { said } = proxies;
        proxies.said = new Set();
        const bound = SAID.map((key) => {
          const at = slot(target, key);
          at.follow();
          return at.assigned ? undefined : at.bound?.();
        });
        return { said, bound };
      },
      ({ said, bound }) => {
        const was = had;
        had = bound;
        if (!was) return;
        SAID.forEach((key, index) => {
          if (bound[index] === was[index] || said.has(key) || proxies.said.has(key)) return;
          slot(target, key).place(undefined);
        });
      },
    );
  });
  return proxies;
}

// Once the proxy `had` lets go of a target, the first of its others that is
// shown has it next. Whether there is nothing more to say of the target:
// another has it, or it is gone.
function inherited(target, had) {
  const { all, gone } = target.$proxies;
  const heir = !gone && all.find((other) => other !== had && other.$shows);
  target.$proxies.controller = null;
  if (heir) take(heir, target);
  return gone || heir;
}

// Whether what a proxy was given as its implicit size is what it has once
// everything is made. Qt works a program's bindings out one after another:
// those of what is declared later first, an object's own in the order they
// are written. Only a binding written after `target` is worked out after the
// proxy has its target, and it stays what the proxy has if the target's own
// size is not written again after it: by a binding of an item declared
// before the proxy, or by the item itself, as a Text is as big as its text
// once it is complete.
function ahead(self, target, name) {
  const props = self.$props;
  if (!Object.getOwnPropertyDescriptor(props, name)?.get) return false;
  // One that is given its target by a script is given it after its bindings.
  const keys = Object.keys(props);
  if (!("target" in props) || keys.indexOf(name) < keys.indexOf("target")) return false;
  const theirs = slot(target, name);
  if (!theirs.explicit()) return false;
  return !theirs.bound || self.$early;
}

// A proxy is implicitly as big as its target. Qt writes the target's size
// over the proxy's own when the proxy is given the target and whenever the
// target's changes, and a binding of the proxy's own writes over that
// whenever it comes to something else: the proxy has what was written last.
// It is as big as the last target it had, once it has none.
const implied = (name) => (self, own) => {
  const target = self.target ?? self.$last;
  if (!target) return own();
  const theirs = target[name] ?? 0;
  const mine = slot(self, name).explicit() ? own() : undefined;
  const seen = (self.$implied[name] ??= { target, theirs, mine, own: ahead(self, target, name) });
  if (seen.target !== target || seen.theirs !== theirs) seen.own = false;
  else if (seen.mine !== mine) seen.own = true;
  Object.assign(seen, { target, theirs, mine });
  return seen.own && mine !== undefined ? mine : theirs;
};

// Stands in a layout for an item that is declared elsewhere, so that
// several layouts can place the same item: the one that is shown has it.
export const LayoutItemProxy = defineType("LayoutItemProxy", Item, {
  properties: { target: null, implicitWidth: 0, implicitHeight: 0 },
  resolve: {
    target(self, own) {
      self.$track();
      const target = own();
      if (!target || target.$proxies?.gone) return null;
      return (self.$last = target);
    },
    implicitWidth: implied("implicitWidth"),
    implicitHeight: implied("implicitHeight"),
  },
  methods: {
    // The target, when this is the proxy that has it.
    effectiveTarget() {
      const target = untrack(() => this.target);
      return target?.$proxies?.controller === this ? target : null;
    },
    $proxied() {
      return this.target ?? null;
    },
  },
  setup(self, props) {
    self.$implied = {};
    // Whether it is declared before the item it stands for.
    const told = Object.getOwnPropertyDescriptor(props, "target");
    self.$early = Boolean(told && !told.get && told.value && !told.value.$type);
    // Until all that is made with it is.
    let fresh = true;
    self.$fresh = () => fresh;
    let current = null;
    // Whether the target it leaves was its to say something of, with no
    // other proxy to have it next.
    const leave = () => {
      const { all, controller } = current.$proxies;
      all.splice(all.indexOf(self), 1);
      return controller === self && !inherited(current, self);
    };
    // Whether it has the target next, whichever has it now.
    const join = (target) => {
      const { all, controller } = proxied(target);
      // Those made together are asked as Qt makes them, the last declared
      // first; one given the target later is asked after those that have it.
      const first = fresh ? all.findIndex((other) => other.$fresh()) : -1;
      all.splice(first < 0 ? all.length : first, 0, self);
      // An item with proxies is shown by one of them or not at all.
      if (!controller) say(target, "visible", false);
      return fresh && controller?.$fresh();
    };
    effect(
      () => {
        // What its implicit size is depends on who spoke last: asked at each
        // change, so that two of them are not taken for one.
        self.implicitWidth;
        self.implicitHeight;
        return { target: self.target ?? null, visible: self.visible, x: self.x, y: self.y, width: self.width, height: self.height };
      },
      ({ target, visible, ...box }) => {
        const was = self.$box;
        if (!was) whenHeld(() => (fresh = false));
        self.$shows = visible;
        self.$box = box;
        let first = false;
        if (target !== current) {
          // What it had stays where it is, unless another has it now.
          if (current) leave();
          current = target;
          first = target && join(target);
        }
        if (!target) return;
        const { controller } = target.$proxies;
        if (visible && (first || !controller)) take(self, target);
        else if (controller !== self) return;
        else if (!visible) {
          if (inherited(target, self)) return;
          if (untrack(() => target.parent) === self) move(target, null);
          say(target, "visible", false);
        }
        // Only once it is somewhere else, or another size, is the target
        // told so again.
        else if (Object.keys(box).some((side) => box[side] !== was[side])) fit(self, target);
      },
    );
    onCleanup(() => {
      self.$shows = false;
      if (!current || !leave()) return;
      move(current, null);
      say(current, "visible", false);
    });
  },
});
