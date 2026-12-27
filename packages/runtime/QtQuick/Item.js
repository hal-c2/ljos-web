// Item: where an object is, how big, and what is inside it.
//
// An item is an absolutely positioned element. QML geometry is not CSS
// layout: `x`, `y`, `width` and `height` are properties other bindings read,
// so they are computed here, anchors included, and the element is only told
// the result.
import { onCleanup, runWithOwner } from "solid-js";
import { contents, defineType, derived, effect, flush, group, heldBy, inside, letGo, kinds, native, parental, parented, QtObject, settle, typed } from "../object.ts";
import { Rect } from "../QtQml/values.ts";
import { moved } from "./animation/unseen.js";
import { drawing, drawn } from "./drawn.ts";
import { declared, forceActiveFocus, nextItemInFocusChain, reachable, setFocus, under } from "./focus.ts";
import { methods as geometry } from "./geometry.ts";
import { navigable } from "./Keys.js";
import { layer, layered } from "./layer.ts";
import { addressed } from "./link.js";
import { mirrored } from "./LayoutMirroring.ts";
import { paletteOf } from "./Palette.ts";
import { cull } from "./placing.ts";
import { stateful } from "./states.js";
import "./style.ts";
import { leveled, made, placed, tagOf } from "./tags.js";
import { signal } from "#kernel";

const EMPTY = Object.freeze([]);
// `item.left`: one of an item's seven lines, for another item to anchor to.
const LINES = ["left", "right", "top", "bottom", "horizontalCenter", "verticalCenter", "baseline"];

// Half of an item's side, for the line through its middle: a whole number,
// so that what is centred lands on a pixel, unless the item's own
// `anchors.alignWhenCentered` says not to.
const half = (item, side) => (item.anchors?.alignWhenCentered === false ? side / 2 : Math.round(side / 2));

// Where a line is, in the coordinates `self` is positioned in: its parent's.
// A line across is asked only of where the item is across, and one down of
// where it is down: an item may be beside one that is below it.
function position(self, { item, edge }) {
  // An item anchors to its parent or to a sibling; the parent's own lines
  // are measured from its top left corner.
  const own = item === self.parent;
  switch (edge) {
    case "left":
      return own ? 0 : item.x;
    case "right":
      return (own ? 0 : item.x) + item.width;
    case "horizontalCenter":
      return (own ? 0 : item.x) + half(item, item.width);
    case "top":
      return own ? 0 : item.y;
    case "bottom":
      return (own ? 0 : item.y) + item.height;
    case "verticalCenter":
      return (own ? 0 : item.y) + half(item, item.height);
    default:
      return (own ? 0 : item.y) + item.baselineOffset;
  }
}

const left = (self, item) => (item === self.parent ? 0 : item.x);
const top = (self, item) => (item === self.parent ? 0 : item.y);

// A mirrored item's left is what it said of its right, and the line it is
// anchored to there is the other item's opposite one.
const OPPOSITE = { left: "right", right: "left", horizontalCenter: "horizontalCenter" };
const opposite = (line) => line && { item: line.item, edge: OPPOSITE[line.edge] ?? line.edge };

function across(self) {
  const anchors = self.anchors;
  if (!mirrored(self)) {
    return {
      left: anchors.left,
      right: anchors.right,
      center: anchors.horizontalCenter,
      leftMargin: anchors.leftMargin,
      rightMargin: anchors.rightMargin,
      offset: anchors.horizontalCenterOffset,
    };
  }
  return {
    left: opposite(anchors.right),
    right: opposite(anchors.left),
    center: opposite(anchors.horizontalCenter),
    leftMargin: anchors.rightMargin,
    rightMargin: anchors.leftMargin,
    offset: -anchors.horizontalCenterOffset,
  };
}

const resolve = {
  x(self, own) {
    const anchors = self.anchors;
    const fill = anchors.fill;
    if (fill) return left(self, fill) + (mirrored(self) ? anchors.rightMargin : anchors.leftMargin);
    const centerIn = anchors.centerIn;
    if (centerIn) {
      const offset = anchors.horizontalCenterOffset;
      return left(self, centerIn) + half(centerIn, centerIn.width) - half(self, self.width) + (mirrored(self) ? -offset : offset);
    }
    if (!anchors.left && !anchors.right && !anchors.horizontalCenter) return own();
    const lines = across(self);
    if (lines.left) return position(self, lines.left) + lines.leftMargin;
    if (lines.right) return position(self, lines.right) - lines.rightMargin - self.width;
    return position(self, lines.center) - half(self, self.width) + lines.offset;
  },
  y(self, own) {
    const anchors = self.anchors;
    const fill = anchors.fill;
    if (fill) return top(self, fill) + anchors.topMargin;
    const centerIn = anchors.centerIn;
    if (centerIn) {
      return top(self, centerIn) + half(centerIn, centerIn.height) - half(self, self.height) + anchors.verticalCenterOffset;
    }
    if (anchors.top) return position(self, anchors.top) + anchors.topMargin;
    if (anchors.bottom) return position(self, anchors.bottom) - anchors.bottomMargin - self.height;
    if (anchors.verticalCenter) {
      return position(self, anchors.verticalCenter) - half(self, self.height) + anchors.verticalCenterOffset;
    }
    if (anchors.baseline) {
      return position(self, anchors.baseline) - self.baselineOffset + anchors.baselineOffset;
    }
    return own();
  },
  width(self, own) {
    const anchors = self.anchors;
    const fill = anchors.fill;
    if (fill) return fill.width - anchors.leftMargin - anchors.rightMargin;
    if (anchors.left && anchors.right) {
      const lines = across(self);
      return position(self, lines.right) - lines.rightMargin - position(self, lines.left) - lines.leftMargin;
    }
    return own();
  },
  height(self, own) {
    const anchors = self.anchors;
    const fill = anchors.fill;
    if (fill) return fill.height - anchors.topMargin - anchors.bottomMargin;
    if (anchors.top && anchors.bottom) {
      return (
        position(self, anchors.bottom) - anchors.bottomMargin - position(self, anchors.top) - anchors.topMargin
      );
    }
    return own();
  },
  // An item inside one that is not shown is not shown, whatever it says.
  // The parent's own: a file that declares a `visible` of its own (what
  // it is about is shown) does not hide what is in it.
  // Nor is one that was in another and is in none now, as in Qt: one that
  // never was in any is as shown as it says.
  visible: (self, own) => (self.parent ? (self.$housed = native(self.parent, "visible") !== false) : self.$housed === undefined) && own(),
  enabled: (self, own) => own() && (self.parent ? native(self.parent, "enabled") !== false : true),
  // Who has focus is decided among the items of a scope: see focus.js.
  focus: (self) => self.$focus === true,
  activeFocus: (self) => self.$active === true,
};

const margin = derived((self) => self.anchors.margins);

// The point `rotation` and `scale` are about, as fractions of the size.
const ORIGINS = [
  [0, 0],
  [0.5, 0],
  [1, 0],
  [0, 0.5],
  [0.5, 0.5],
  [1, 0.5],
  [0, 1],
  [0.5, 1],
  [1, 1],
];

// What Qt's `itemToParentTransform` computes, as CSS: the position, then the
// `transform` list from its last to its first, then scale and rotation about
// the transform origin.
function transform(self) {
  // An animator draws the item somewhere its properties do not say yet.
  const over = drawing(self);
  let css = `translate(${over?.x ?? self.x}px,${over?.y ?? self.y}px)`;
  const list = self.transform;
  if (list) {
    const all = Array.isArray(list) ? list : [list];
    for (let index = all.length - 1; index >= 0; index--) css += ` ${all[index].$css()}`;
  }
  const scale = drawn(self, "scale");
  const rotation = drawn(self, "rotation");
  if (scale !== 1 || rotation !== 0) {
    const [fx, fy] = ORIGINS[native(self, "transformOrigin")] ?? ORIGINS[4];
    const x = fx * self.width;
    const y = fy * self.height;
    css += ` translate(${x}px,${y}px) scale(${scale}) rotate(${rotation}deg) translate(${-x}px,${-y}px)`;
  }
  return css;
}

// The items inside one, in order. A child may stand for others that come
// before it (`$siblings`): a Repeater's are its parent's children. Only
// the items among them: a block a live shell holds in a View3D is a node.
// One made here whose `parent` says another was never here, though it is
// only moved once everything is made (`parented`): a Column would otherwise
// give it a place that it keeps where it goes.
function children(self) {
  self.$track();
  const items = [];
  const made = (item) => item.$node && (!("parent" in item.$props) || item.parent === self) && items.push(item);
  const siblings = (child) => child.$siblings?.().forEach((sibling) => self.$away?.has(sibling) || made(sibling));
  for (const child of self.$static) {
    siblings(child);
    made(child);
  }
  for (const child of self.$extra ?? EMPTY) {
    siblings(child);
    if (child.$node) items.push(child);
  }
  return items;
}

// The objects declared in one, or made into it, that are not items: a
// Timer, a QtObject. A Repeater stands for its rows and is not one.
// What `resources: [...]` was given is among them, an item too, which
// stays where it is drawn. Once destroyed it is gone from it, though the
// item that drew it was another: the holder is told (`heldBy`).
function resources(self) {
  self.$track();
  const all = self.$extra ? [...self.$static, ...self.$extra] : self.$static;
  const loose = all.filter((child) => child?.$type && !child.$node && !child.$siblings);
  if (!self.$held) return loose;
  return [...self.$held, ...loose.filter((child) => !self.$held.includes(child))];
}

// The browser takes its focus from an element the moment it leaves the
// document, or is moved in it, though the item stays where focus is: a
// field a reader types in would stop taking keys when its item is given
// another parent. What had it, and where its caret was, until the item's
// element is placed again. The old parent may let it go before the new one
// takes it, so this outlives one `arrange`; nothing placed by then and it
// is forgotten.
let holding = null;

function hold(node) {
  if (typeof document === "undefined") return holding;
  const element = document.activeElement;
  if (!element || element === document.body || !node.contains(element)) return holding?.node === node ? holding : null;
  const caret = typeof element.selectionStart === "number" ? [element.selectionStart, element.selectionEnd, element.selectionDirection] : null;
  return { node, element, caret };
}

function lift(node) {
  const held = hold(node);
  node.remove();
  if (!held) return;
  holding = held;
  queueMicrotask(() => {
    if (holding === held) holding = null;
  });
}

function placeIn(container, node, cursor) {
  const held = hold(node);
  container.insertBefore(node, cursor);
  if (!held) return;
  if (holding === held) holding = null;
  const { element, caret } = held;
  if (!element.isConnected || document.activeElement === element) return;
  element.focus({ preventScroll: true });
  if (caret) element.setSelectionRange(...caret);
}

// Puts `nodes` in `container` in that order, after what the type itself
// keeps there, moving only what is out of place.
function arrange(container, nodes, previous) {
  const wanted = new Set(nodes);
  // One that is gone may be another item's by now: a ParentChange moved it.
  for (const node of previous) if (!wanted.has(node) && node.parentNode === container) lift(node);
  let cursor = null;
  let placed = false;
  for (let index = nodes.length - 1; index >= 0; index--) {
    const node = nodes[index];
    if (node.parentNode !== container || node.nextSibling !== cursor) {
      placeIn(container, node, cursor);
      placed = true;
    }
    cursor = node;
  }
  if (placed) moved();
}

const own = (one) => one.$node ?? one;

// Keeps the element's children those of the item. Only an item that has
// some needs it.
function arranged(self) {
  if (self.$arranged) return;
  self.$arranged = true;
  let previous = EMPTY;
  runWithOwner(self.$owner, () =>
    effect(
      // An item's effect is drawn under it: its element comes first. Each
      // item's element is asked for as it is placed: one put where its
      // element cannot stand is given another as it is moved (tags.js).
      () => children(self).flatMap((item) => (item.$layerEffect ? [item.$layerEffect, item] : [item])),
      // What was placed is asked for its element again: an item may
      // have been given another since (a heading's level, tags.js), and
      // that one is what is in the page.
      (placed) => {
        arrange(self.$content ?? self.$node, placed.map(own), previous.map(own));
        previous = placed;
      },
    ),
  );
}

// What an item that is mounted is in, as the root of a QQuickView is in the
// view's content item: an item as large as the element, which is the root's
// `parent`. A root that says `anchors.fill: parent` fills the element. With
// `{ fill: true }` any root does, whatever size its file gives it, as with
// QQuickView's SizeRootObjectToView: its own width and height are assigned.
function viewed(self, host, options, room = { width: host.clientWidth, height: host.clientHeight }) {
  // Given the size rather than reading `width()` back: a signal read in the
  // turn it is written in answers what it was before, until the flush, and
  // the root would keep the room it had at the last resize (0 × 0 for a
  // root mounted while its element was hidden).
  const sized = (w, h) => {
    if (!options?.fill) return;
    self.width = w;
    self.height = h;
  };
  // The size `mount` read before the object went in: read here, it would
  // lay the whole object out first (object.ts `mount`).
  const [width, setWidth] = signal(room.width, self.$owner);
  const [height, setHeight] = signal(room.height, self.$owner);
  const view = inside(null, () =>
    Item({
      get width() {
        return width();
      },
      get height() {
        return height();
      },
    }),
  );
  host.append(view.$node);
  // The element is another size when the page is, with nothing here asking.
  const observer = new ResizeObserver(() => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    setWidth(w);
    setHeight(h);
    sized(w, h);
    flush();
  });
  observer.observe(host);
  onCleanup(() => {
    observer.disconnect();
    view.$node.remove();
  });
  under(self, view);
  self.parent = view;
  sized(room.width, room.height);
}

// The implicit size of a type that works it out from what it shows: no
// file, script or animation gives it another.
export const SIZED = { implicitWidth: true, implicitHeight: true };

export const Item = defineType("Item", QtObject, {
  properties: {
    x: typed(kinds.place, 0),
    y: typed(kinds.place, 0),
    z: typed(kinds.real, 0),
    width: typed(kinds.place, derived((self) => self.implicitWidth)),
    height: typed(kinds.place, derived((self) => self.implicitHeight)),
    implicitWidth: 0,
    implicitHeight: 0,
    // What is given these is made the number or the yes-or-no they are:
    // `opacity: over && won` is 0 or 1, `visible: model.count` is whether
    // there are any.
    opacity: typed(kinds.share, 1),
    visible: typed(kinds.bool, true),
    enabled: typed(kinds.bool, true),
    clip: typed(kinds.bool, false),
    rotation: typed(kinds.real, 0),
    scale: typed(kinds.real, 1),
    transformOrigin: 4,
    transform: undefined,
    baselineOffset: 0,
    smooth: typed(kinds.bool, true),
    antialiasing: typed(kinds.bool, false),
    focus: false,
    activeFocus: false,
    activeFocusOnTab: typed(kinds.bool, false),
    parent: derived((self) => self.$parent),
    ...stateful.properties,
    anchors: group({
      fill: undefined,
      centerIn: undefined,
      left: undefined,
      right: undefined,
      top: undefined,
      bottom: undefined,
      horizontalCenter: undefined,
      verticalCenter: undefined,
      baseline: undefined,
      margins: 0,
      leftMargin: margin,
      rightMargin: margin,
      topMargin: margin,
      bottomMargin: margin,
      horizontalCenterOffset: 0,
      verticalCenterOffset: 0,
      baselineOffset: 0,
      alignWhenCentered: true,
    }),
    layer,
  },
  enums: {
    TopLeft: 0,
    Top: 1,
    TopRight: 2,
    Left: 3,
    Center: 4,
    Right: 5,
    BottomLeft: 6,
    Bottom: 7,
    BottomRight: 8,
  },
  resolve,
  methods: {
    // The items inside this one: a list that changes as they come and go.
    get children() {
      return children(this);
    },
    // Qt 6.11: what is not drawn, then what is.
    get resources() {
      return resources(this);
    },
    get data() {
      return [...resources(this), ...children(this)];
    },
    // The rectangle they take together, seen or not; nothing at the origin
    // when there are none.
    get childrenRect() {
      let left = Infinity;
      let top = Infinity;
      let right = -Infinity;
      let bottom = -Infinity;
      for (const child of children(this)) {
        const { x, y } = child;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x + child.width);
        bottom = Math.max(bottom, y + child.height);
      }
      if (left === Infinity) return new Rect(0, 0, 0, 0);
      return new Rect(left, top, Math.max(right - left, 0), Math.max(bottom - top, 0));
    },
    // Adds an item made after this one was: `Component.createObject(parent)`.
    $add(item) {
      (this.$extra ??= []).push(item);
      arranged(this);
      this.$touch((version) => version + 1);
    },
    // Holds one `resources` is given once this is made (through an alias
    // of it): this item's, but not drawn by it. The hold lasts as long as
    // this does, not as the effect that gave it, and ends with it however
    // it ends (a Loader disposes of it without destroying it): one cleanup
    // of its owner's lets go of what it holds then, however often it has
    // held and let go before.
    $hold(object) {
      if (this.$held?.includes(object)) return;
      this.$held = [...(this.$held ?? []), object];
      runWithOwner(null, () => heldBy(this, [object]));
      if (!this.$letsGo && this.$owner) {
        this.$letsGo = true;
        runWithOwner(this.$owner, () => onCleanup(() => letGo(this, this.$held ?? [])));
      }
      this.$touch((version) => version + 1);
    },
    // No longer holds one it held (`$hold`), which stays among what this
    // draws if it is: taken out of `resources` alone, as Qt does.
    $release(object) {
      if (!this.$held?.includes(object)) return;
      this.$held = this.$held.filter((each) => each !== object);
      letGo(this, [object]);
      this.$touch((version) => version + 1);
    },
    // For what places this and is no part of a page's first load (`held.js`):
    // importing `cull` there would split placing.ts from this file's chunk.
    // Every type whose objects have an element has it, an XrView too.
    $cull(culled) {
      cull(this, culled);
    },
    // Takes one out, whether it was made with this or added later. One it
    // held (`$hold`) is no longer held by it, and one a positioner left out
    // is drawn again: Qt 6.11 leaves that one undrawn wherever it goes.
    $remove(item) {
      cull(item, false);
      const index = this.$extra?.indexOf(item) ?? -1;
      const held = this.$held?.includes(item);
      if (held) {
        this.$held = this.$held.filter((object) => object !== item);
        letGo(this, [item]);
      }
      if (index >= 0) this.$extra.splice(index, 1);
      else if (this.$static.includes(item)) this.$static = this.$static.filter((child) => child !== item);
      // A Repeater's, which goes on naming it among its rows: out of this one
      // until a model or a shell puts it here again.
      else (this.$away ??= new WeakSet()).add(item);
      this.$touch((version) => version + 1);
    },
    // Called by `mount` for the object it mounted.
    $mounted(host, options, room) {
      viewed(this, host, options, room);
    },
    // `mapToItem`, `mapFromItem`, `mapToGlobal`, `mapFromGlobal`, `contains`
    // and `childAt`.
    ...geometry,
    forceActiveFocus() {
      forceActiveFocus(this);
    },
    nextItemInFocusChain(forward = true) {
      return nextItemInFocusChain(this, forward);
    },
  },
  setup(self, props) {
    const node = document.createElement(tagOf(self, props));
    made(node);
    node.className = "qq";
    self.$node = node;
    self.$static = EMPTY;
    stateful.setup(self, props);
    parented(self, props, (self) => self.$parent);
    effect(
      () => [transform(self), self.width, self.height],
      ([css, width, height]) => {
        // The element is asked for as it is written: a heading's changes
        // with its level (tags.js).
        const { style } = self.$node;
        style.transform = css;
        style.width = `${width}px`;
        style.height = `${height}px`;
      },
    );
    effect(
      () => [native(self, "visible"), drawn(self, "opacity"), native(self, "z"), native(self, "clip"), native(self, "z") < 0 ? self.parent : null],
      ([visible, opacity, z, clip, above]) => {
        above?.$lower?.();
        const { style } = self.$node;
        style.display = visible ? "" : "none";
        style.opacity = opacity === 1 ? "" : opacity;
        style.zIndex = z === 0 ? "" : z;
        style.overflow = clip ? "hidden" : "";
      },
    );
    layered(self, props);
    addressed(self, node);
    if ("focus" in props) declared(self, props);
    if ("activeFocusOnTab" in props) reachable(self);
    // An item its author names says the name on its element, as Qt's tools
    // find an object by its objectName: a page's tests find the item there,
    // not by words a translation changes. Only an item that declares an
    // objectName pays for the effect, so a name first given from script to an
    // item that never declared one is not on its element; Qt's findChild
    // would still find it.
    if ("objectName" in props)
      effect(
        () => self.objectName,
        (name) => (name ? self.$node.setAttribute("data-object-name", name) : self.$node.removeAttribute("data-object-name")),
      );
    navigable(self, props);
    leveled(self);
    placed(self);
  },
  // Qt 6.11: `childrenChanged` is told as a child comes or goes, though
  // `children` is computed; `resources` and `data` have no change signal.
  changes: ["children"],
  // Qt 6.11: what `resources` and `data` were given comes before what is
  // declared in the item.
  lists: ["resources", "data"],
  // Qt 6.11: an item made in `resources: [...]` has no parent, and is not
  // drawn; one made in `data: [...]` is a child.
  held: ["resources"],
  // Qt 6.11: what `resources` holds is the item's but not drawn by it, so
  // an item it names keeps its visual parent. One the item also declares,
  // or gives `data`, is still its child, once.
  adopt(self, props) {
    const made = contents(props, self);
    const held = props.$list?.("resources") ?? EMPTY;
    if (held.length) {
      self.$held = held;
      heldBy(self, held);
      const left = new Map();
      for (const object of held) left.set(object, (left.get(object) ?? 0) + 1);
      const kept = made.filter((child) => {
        const times = left.get(child);
        if (!times) return true;
        left.set(child, times - 1);
        return false;
      });
      self.$static = [...new Set(kept)];
    } else self.$static = made;
    if (self.$static.length) arranged(self);
  },
});

// Assigning `focus` takes it from whichever item of the scope had it.
Object.defineProperty(Item.proto, "focus", {
  ...Object.getOwnPropertyDescriptor(Item.proto, "focus"),
  set(value) {
    setFocus(this, value);
    settle();
  },
});

// Assigning `parent` puts it among that one's children.
parental(Item);

// `palette`: what nobody set on the item is its parent's, or its window's.
Object.defineProperty(Item.proto, "palette", {
  get() {
    return paletteOf(this, () => (this.parent ?? this.$window)?.palette, () => (this.enabled ? "active" : "disabled"));
  },
  enumerable: true,
  configurable: true,
});

// `state` reads as the state the item is in, and assigning it enters one.
Object.defineProperties(Item.proto, Object.getOwnPropertyDescriptors(stateful.methods));

for (const edge of LINES) {
  Object.defineProperty(Item.proto, edge, {
    get() {
      return ((this.$lines ??= {})[edge] ??= { item: this, edge });
    },
    enumerable: true,
    configurable: true,
  });
}
