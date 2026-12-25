// What positioners and layouts share: what an item said about itself before
// anything placed it, and whether it takes part at all.
import { createSignal, getObserver, runWithOwner } from "solid-js";
import { version, WASM } from "#kernel";
import { derived, looped, native, slot, unmadeReads } from "../object.ts";
import type { Bound, QObject } from "../object.ts";
import type { Anchored } from "./compute.ts";

const WRITABLE = { ownedWrite: true };
const next = (version: number): number => version + 1;
const whole = <T>(result: T): T => result;

// What an object works out from its children, which one of them may ask for
// while it is being worked out: `width: parent.width` in a Column that is as
// wide as its children. Read through the memo, the two would wait for each
// other. That reader gets the last result instead, and is run again once
// there is a new one: Qt lays out again after a polish in the same way.
//
// `part` is what of the result an early reader sees, for a result that is
// more than that: a layout's sizes, of everything it measured.
export class Settling<S extends QObject, R, P = R> {
  declare self: S;
  declare compute: (self: S, last: R) => R;
  declare part: (result: R) => P;
  declare last: R;
  declare told: P;
  declare running: boolean;
  declare memo: Bound<R> | null;
  declare readers: WeakSet<object> | null;
  declare track: (() => void) | null;
  declare bump: ((next: (version: number) => number) => unknown) | null;
  declare rounds: number;
  declare places: ArrayLike<unknown> | null;
  declare calm: number;
  // Whether there is a result yet: an early reader of the first one has
  // only the initial, which says nothing of what is to come.
  declare made: boolean;

  constructor(self: S, compute: (self: S, last: R) => R, initial: R, part: (result: R) => P = whole as (result: R) => P) {
    this.self = self;
    this.compute = compute;
    this.part = part;
    this.last = initial;
    this.told = part(initial);
    this.running = false;
    this.memo = null;
    this.readers = null;
    this.track = null;
    this.bump = null;
    this.rounds = 0;
    this.places = null;
    this.calm = 0;
    this.made = false;
  }

  // Whether what is reading now reads from inside the computation, as it
  // does every time once it has.
  early(): boolean {
    // On the wasm kernel the graph's own reader is not Solid's observer:
    // whoever reads while it runs follows the result, and is run again
    // when there is a new one.
    if (WASM) {
      if (!this.running) return false;
      if (!this.track) [this.track, this.bump] = version(this.self.$owner);
      this.track();
      return true;
    }
    const reader = getObserver();
    if (!this.running && !(reader && this.readers?.has(reader))) return false;
    if (reader) {
      (this.readers ??= new WeakSet()).add(reader);
      if (!this.track) [this.track, this.bump] = runWithOwner(this.self.$owner, () => createSignal(0, WRITABLE));
      this.track();
    }
    return true;
  }

  read(): R {
    if (this.early()) return this.last;
    this.memo ??= looped(this.self.$owner, () => {
      this.running = true;
      const before = unmadeReads();
      try {
        this.last = this.compute(this.self, this.last);
        // A result worked out from a child whose size is still being made
        // (a binding that asked for this one while it is first evaluated)
        // is not the first result: an early reader keeps what the object
        // was given until one is worked out from what is made, as natively
        // a Column's first layout comes once its children are.
        if (unmadeReads() === before) this.made = true;
      } finally {
        this.running = false;
      }
      return this.last;
    });
    return this.memo();
  }

  // From an effect's apply, when the result was used: those who read it
  // early are told of a new one.
  settle(): void {
    const result = this.part(this.last);
    if (this.told === result) return;
    this.told = result;
    this.bump?.(next);
  }

  // Whether what is worked out may be put in place once more, from the
  // effect that puts it there. Children whose size follows the result
  // change it each time it is put in place when the two never agree: a
  // Column with padding, as wide as what it holds and the padding, around
  // a child as wide as the Column, or one filling a layout as wide as it.
  // Each round runs before anything else can, so the rounds of one run
  // are counted: past a bound the last places stay and the loop is said,
  // as natively, where such a Column is laid out once more and stops.
  // `places` is what this round puts where, and how big it is itself: a
  // round that puts everything where the last one did, at the same size,
  // is no loop and is not counted. A Column of many
  // children may run once for each the first time its children say their
  // sizes, and puts them in the same places each time. Those rounds are
  // bounded too, far higher, so that nothing runs for ever.
  again(places: ArrayLike<unknown>): boolean {
    if (this.rounds === 0 && this.calm === 0) {
      queueMicrotask(() => {
        this.rounds = 0;
        this.calm = 0;
        this.places = null;
      });
    }
    if (this.places !== null && alike(places, this.places) && ++this.calm <= CALM) return true;
    this.rounds++;
    // Only a round put in place is the one a same round may follow: a
    // refused one is never put there by its twin.
    if (this.rounds <= ROUNDS) {
      this.places = places;
      return true;
    }
    if (this.rounds === ROUNDS + 1) {
      const type = (this.self as { $type?: { typeName?: string } }).$type?.typeName ?? "an item";
      console.warn(`ljos-web: ${type} is laid out again each time it is laid out; its children's sizes follow its own, and the last layout stays`);
    }
    return false;
  }
}

// How many times in one run an object puts what it worked out in place:
// a layout whose children follow its size needs two or three rounds.
const ROUNDS = 16;
// How many times in one run it puts things where they already are: once
// for each child of a long Column, say.
const CALM = 4096;

// What a layout's arrangement puts where, as one list to tell two rounds
// apart: every number and flag in it, and each object it places, in order.
// Whatever shape a layout arranges in, the same list is the same places.
export function placesOf(arranged: unknown, into: unknown[] = []): unknown[] {
  if (Array.isArray(arranged)) {
    for (const one of arranged) placesOf(one, into);
  } else if (arranged !== null && typeof arranged === "object" && !("$type" in arranged)) {
    for (const key in arranged) placesOf((arranged as Record<string, unknown>)[key], into);
  } else {
    into.push(arranged);
  }
  return into;
}

// A file that declares a `padding` of its own (an input's space around its
// text, on a Column that holds it) keeps it apart from the positioner's or
// the arrangement's, which stays the type's own, as in Qt.
const side = /* @__PURE__ */ derived((self) => native(self, "padding") as number);

// What a positioner has, and an arrangement: the room it leaves between its
// items and around them, and the transitions it has for them. What runs
// those (viewtransitions.js) gives each item a `$placing`, on the pages that
// have such a transition: it is called before items are put in place and
// gives what is to be called after.
export const spaced = {
  spacing: 0,
  padding: 0,
  topPadding: side,
  leftPadding: side,
  rightPadding: side,
  bottomPadding: side,
  populate: undefined,
  add: undefined,
  move: undefined,
};

// What a property was assigned, bound or given, under what was placed over
// it: a Column moves an item from the `x` it has, a layout prefers the
// `width` it was declared with. Undefined when nothing set it.
export function given(item: QObject, name: string): unknown {
  // Every property an item is asked for here is one it has.
  const property = slot(item, name)!;
  property.explicit();
  if (property.assigned) return property.value;
  return property.bound ? property.bound() : property.given;
}

// Whether the item itself is visible. One that an ancestor hides keeps its
// place, as in Qt: only its own `visible` takes it out.
export function shown(item: QObject): boolean {
  const visible = slot(item, "visible")!;
  visible.explicit();
  return Boolean(visible.own());
}

// Whether a size is one the item was given, by itself, by its anchors or by
// what places it, rather than its implicit one. Qt's `widthValid`.
export function sized(item: Anchored, name: string): boolean {
  const size = slot(item, name)!;
  if (size.explicit() || size.placed !== undefined) return true;
  const anchors = item.anchors;
  if (anchors.fill) return true;
  return name === "width" ? Boolean(anchors.left && anchors.right) : Boolean(anchors.top && anchors.bottom);
}

// Hides an item and what is in it without touching `visible`, which stays
// what its QML says. Qt culls what a positioner leaves out the same way.
export function cull(item: QObject & { $culled?: boolean }, culled: boolean): void {
  if (Boolean(item.$culled) === culled) return;
  item.$culled = culled;
  item.$node!.style.visibility = culled ? "hidden" : "";
}

export function alike(a: ArrayLike<unknown>, b: ArrayLike<unknown>): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index++) if (a[index] !== b[index]) return false;
  return true;
}
