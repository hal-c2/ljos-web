// The QML object model, on Solid's signals.
//
// A QML object is a plain JavaScript object whose properties are accessors.
// Behind each is a slot: what the object was assigned, else what its creator
// bound (the Solid prop of the same name), else the type's default. Reading
// one tracks it like any signal, so a binding that reads `other.width` is
// re-evaluated when that width changes, whatever made it change.
//
// A type is a Solid component: called with props, it returns the object. The
// compiler emits `<Rectangle color="red"/>`, Solid turns that into
// `createComponent(Rectangle, { color: "red" })`, and nothing here interprets
// QML: names and scopes were settled when the file was compiled.
import { DEV, NotReadyError, createEffect, createMemo, createRenderEffect, createRoot, createSignal, flush as drain, getObserver, getOwner, onCleanup, runWithOwner } from "solid-js";
import { Color, color } from "./QtQuick/color.ts";
// Which graph is under the slots: Solid's signals, or Ljós's own graph in
// wasm (`kernel/wasm.js`), as the build's `ljos-wasm-kernel` condition says.
import { WASM, binding, cell, followed, read as follow, placed as typeOwn, signal as counted, touch, untrack } from "#kernel";
import type { Accessor, Owner, Setter } from "solid-js";

// The address the page was started at, read as the object model loads,
// which every page does before any program of its runs: what
// `ljos-web/started` gives as `App.arguments`, though the page moved with
// `history.pushState` before the first program that reads them loaded
// (ljos-web#431). A page that reads no arguments drops it with the rest.
export const startedAt: string | undefined = (globalThis as { location?: { href?: string } }).location?.href;

// What the object model is to the types and pages built on it.

// A handler of a signal, or anything connected to one. Its arguments are
// whatever the signal is emitted with, so it is checked as a method is:
// `(mouse: MouseEvent) => void` is one.
export type Handler = { bivarianceHack(...args: unknown[]): unknown }["bivarianceHack"];
// A function that takes what it is given as a method would: a type made from
// another's is still one, though its `adopt` takes only its own objects.
type Method<A extends unknown[], R> = { bivarianceHack(...args: A): R }["bivarianceHack"];

// A signal is the function that emits it.
export interface Signal {
  (...args: unknown[]): void;
  // Emitted at once, even in a flush: what Qt tells of in the middle of a
  // change, as a view of each row it destroys before the next goes.
  now(...args: unknown[]): void;
  connect(listener: Handler): void;
  disconnect(listener: Handler): void;
}

// What `onChange` tells first, as the watch begins: the value then, and
// where to put a handler that is to be told later, while objects are made.
export type First = (value: unknown, firsts: (() => unknown)[] | undefined) => void;

// `widthChanged`: a property's changes, which nothing watches until
// something hears of them.
export interface ChangeSignal extends Signal {
  watch(first?: First): void;
}

// Who is told when a handler or a binding of an object throws, in place of
// the page.
export type Boundary = (error: unknown, self: QObject) => void;

// What `mount` and `hydrate` are told, and pass on to the root.
export interface MountOptions {
  fill?: boolean;
  reloadable?: boolean;
  [option: string]: unknown;
}

// A QML object: what every type makes. Its properties are its type's; these
// are what the runtime keeps on each, hidden.
export interface QObject {
  readonly $type: QmlType;
  readonly $props: Props;
  readonly $owner: Owner | null;
  readonly $parent: QObject | null;
  // The nonvisual object whose property's value this is (`property Timer
  // pulse: Timer {}` in a QtObject), where `$parent` is null.
  readonly $declaredIn?: QObject;
  readonly $slots: Record<string, Slot | undefined>;
  readonly $groups: Record<string, object | undefined>;
  readonly $signals: Record<string, Signal | undefined>;
  // Followed by whoever read the object before it existed, and moved once
  // it does.
  readonly $track: Accessor<number>;
  readonly $touch: Setter<number>;
  readonly $id?: string;
  readonly $fault?: Boundary;
  readonly $born?: QObject[];
  readonly $row?: number;
  readonly $attached?: Record<string, QObject | undefined>;
  readonly $replaced?: Record<string, Handler | undefined>;
  readonly $declares?: string[];
  readonly $destroyed?: boolean;
  readonly $gone?: boolean;
  readonly $dispose?: () => void;
  readonly $destruction?: () => void;
  readonly $words?: Words | null;
  // What a type gives its objects.
  $node?: HTMLElement | SVGElement | null;
  $contentItem?: QObject | null;
  $written?: () => void;
  $add?: (child: QObject) => void;
  $remove?: (child: QObject) => void;
  // Taken out of its parent when its owner ends (`goes`).
  $goes?: boolean;
  // What an Item's `resources` holds without drawing it.
  $held?: readonly QObject[];
  // `room`, where `mount` gives it, is the element's size as it was
  // before the object went in.
  $mounted?: (element: Element, options: MountOptions, room?: { width: number; height: number }) => void;
  $block?: QObject;
}

// An object read by a name only known when the program runs.
export type Dynamic = QObject & { [key: string]: unknown };
const dynamic = (self: QObject): Dynamic => self as Dynamic;

// What an object declares of its own: `Item { property int hours; signal ticked }`.
export interface Declared {
  readonly properties?: PropertySpecs;
  // Which are read-only: a bit for each of `properties`, the first the
  // lowest, or by name (an alias's, or one of a property past the bits).
  readonly readonly?: number | Readonly<Record<string, boolean>>;
  readonly signals?: readonly string[];
}

// `property alias text: label.text`: the object, and the path in it.
export type AliasPath = readonly [target: AliasTarget, ...path: string[]];
export type AliasTarget = { [key: string]: unknown; readonly $type?: QmlType; readonly $track?: () => unknown };

// What an object is made with: its props, by name, and these that the
// compiler and the runtime give.
export interface Props {
  [key: string]: unknown;
  $given?: Props;
  $declare?: Declared | readonly Declared[];
  $self?: QObject;
  $made?: string[];
  $is?: QmlType | readonly QmlType[];
  $attach?: readonly Pick<QmlType, "attached">[];
  $functions?: Record<string, unknown>;
  $aliases?: Record<string, AliasPath>;
  $default?: readonly [name: string, list: boolean];
  $levels?: Props[];
  $holding?: unknown;
  $context?: Context;
  $index?: number;
  $attachee?: QObject;
  children?: unknown;
  Component$onCompleted?: () => unknown;
  Component$onDestruction?: () => unknown;
}

// What a type's `properties` say of each: a default, or one of `typed`,
// `derived`, `group` and `alone`.
export type PropertySpecs = Readonly<Record<string, unknown>>;
export type Enums = Readonly<Record<string, unknown>>;

// What a property of a type holds, from what its type says of it.
type Widen<V> = V extends string ? string : V extends number ? number : V extends boolean ? boolean : V;
export type ValueOf<D> =
  D extends Typed<infer V> ? V : D extends Derived<infer V> ? V : D extends Alone<infer V> ? ValueOf<V> : D extends Group<infer G> ? GroupOf<G> : Widen<D>;
export type GroupOf<G> = { -readonly [K in keyof G]: ValueOf<G[K]> };
export type PropertiesOf<P> = { -readonly [K in keyof P]: ValueOf<P[K]> };
type ChangesOf<P> = { readonly [K in keyof P & string as `${K}Changed`]: ChangeSignal };
type SignalsOf<S extends string> = { readonly [K in S]: Signal };
type ChangesNamed<C extends string> = { readonly [K in C as `${K}Changed`]: ChangeSignal };

// What an object of a type is: its base's, its own properties and their
// changes, its signals, its methods and the changes of those `changes` names.
export type Instance<B extends QObject, P, S extends string, M, C extends string = never> = B & PropertiesOf<P> & ChangesOf<P> & SignalsOf<S> & M & ChangesNamed<C>;

// `resolve: { x: (self, own) => ... }`.
export type Resolve = (self: Dynamic, own: () => unknown) => unknown;

// What `defineType` is told: see there.
export interface TypeSpec<I extends QObject = QObject, P = PropertySpecs, S extends string = string, M = object, E = Enums, C extends string = string> {
  readonly properties?: P | undefined;
  readonly readonly?: Readonly<Record<string, boolean>> | undefined;
  readonly signals?: readonly S[] | undefined;
  readonly methods?: M & ThisType<I>;
  readonly enums?: E;
  readonly resolve?: Readonly<Record<string, Resolve>>;
  setup?(self: I, props: Props): void;
  adopt?(self: I, props: Props): void;
  readonly lists?: readonly string[];
  readonly held?: readonly string[];
  readonly attached?: QmlType;
  readonly changes?: readonly C[];
  // The type this is another name of: what is one of that is one of this
  // (`isA`), whichever of the names it was made by.
  readonly faces?: QmlType;
}

// Makes the slot of a property on an object, the first time it is asked for.
export interface SlotMaker {
  (self: QObject): Slot;
  kind?: Kind | undefined;
  // A slot of the property kept apart from the one the object reads and
  // writes by name, for when a file declares the property again (`native`).
  apart?: (self: QObject) => Slot;
}

// A type: called with props, it makes the object.
export interface QmlType<I extends QObject = QObject> {
  (props?: Props): I;
  [Symbol.hasInstance](object: unknown): object is I;
  typeName: string;
  base: QmlType | null;
  spec: TypeSpec<I>;
  proto: object;
  slots: Record<string, SlotMaker | undefined>;
  groups: Record<string, readonly string[] | undefined>;
  // Which properties no script, state, `Binding` or animation may give a
  // value (`isReadOnly`): its base's, unless it declares them again.
  readonly: Record<string, boolean | undefined>;
  chain: readonly QmlType[];
  enums: Enums;
  adopt: Method<[self: I, props: Props], void> | undefined;
  lists: readonly string[];
  held: readonly string[];
  attached?: (self: QObject) => QObject | undefined;
  // The properties a file declares again over its type's own: each one's
  // maker as the type that first had it made it (`native`).
  shadowed?: Record<string, SlotMaker | undefined>;
}

// What a property's type makes of what it is given: the value, or that it
// is refused, or that it is taken no notice of.
export interface Kind {
  (value: unknown): unknown;
  type: string;
  any?: boolean;
  made?: (value: unknown, self: QObject) => unknown;
  // An object's type (`Rectangle*`), which a binding's warning names
  // without the pointer, as Qt's does.
  object?: boolean;
}

// What ends a computation's run in a value: a binding, as the slots hold one.
export interface Bound<T = unknown> {
  (): T;
  start(): () => T;
  begin(): () => T;
  busy(): boolean;
  // The expression the property was bound to, for what asks what it gives
  // now rather than what it gave when last read (`Slot.afresh`). None for a
  // binding a state gives.
  source?: () => unknown;
}

// A binding guarded against what cannot be evaluated yet.
interface Guard<T = unknown> {
  (): T;
  failing: boolean;
}

// Solid refuses a write from a component's body or a computation; an object
// is assigned to from wherever its QML says.
const WRITABLE = { ownedWrite: true };
// A binding gives a value, never a promise of one.
const SYNC = { sync: true };
// What `Qt.binding(f)` marks its function with: assigning one binds.
const BINDING: unique symbol = Symbol.for("ljos-web.binding");
// A function `Qt.binding` marked.
type Rebinding = (() => unknown) & { readonly [BINDING]: unknown };
const isBinding = (value: unknown): value is Rebinding =>
  typeof value === "function" && Boolean((value as Partial<Rebinding>)[BINDING]);

const versioned = () => createSignal(0, WRITABLE);

const hidden = <T extends object>(object: T, key: string, value: unknown): T =>
  Object.defineProperty(object, key, { value, writable: true, configurable: true });

// What an object is before its type has run: every property reads as
// undefined, and whoever read it is told when the object exists. Ids are
// declared before anything is created, so a binding may meet one early.
const pending: object = new Proxy(Object.create(null), {
  get(_, key, self: QObject) {
    if (typeof key === "string" && key[0] !== "$") {
      early++;
      self.$track();
    }
    return undefined;
  },
  has: () => false,
});

// How many times one was read.
let early = 0;
// The same count, for what works a value out and wants to know whether it
// met something not made yet: what it worked out is then not yet the one.
export const unmadeReads = (): number => early;

// What an object's `$track` is: its change counter, read, and counted as
// a property read by `readsAny` (`children` reads only this).
function tracked(this: QObject): number {
  if (reading) reads++;
  return (this as unknown as { $tracker: () => number }).$tracker();
}

// The object an `id` names, made before the type that fills it in runs.
// The id is kept for a reload, which knows an object by it (`reload.js`).
export function $object(id?: string): QObject {
  const self: QObject = Object.create(pending);
  const [track, touch] = counted(0, getOwner());
  hidden(self, "$track", tracked);
  hidden(self, "$tracker", track);
  hidden(self, "$touch", touch);
  if (id) hidden(self, "$id", id);
  return self;
}

// A property whose default is computed from the object: `width` is
// `implicitWidth` until something says otherwise.
const DERIVED = Symbol("derived");
export interface Derived<V = unknown> {
  readonly [DERIVED]: (self: never) => V;
}
export const derived = <V, I extends QObject = Dynamic>(compute: (self: I) => V): Derived<V> => ({ [DERIVED]: compute });
// Each of these reads its mark, as a property is read: what a Proxy says it has.
const isDerived = (initial: unknown): initial is Derived =>
  Boolean((initial as Partial<Derived> | null | undefined)?.[DERIVED]);
// What a derived default is, of the object.
const derive$ = (initial: unknown, self: QObject): unknown =>
  isDerived(initial) ? (initial[DERIVED] as (self: QObject) => unknown)(self) : initial;
// A derived default of a group's member that a group given whole, another
// object's, does not hide where that object was only carrying the member:
// a button given `icon: other.icon` shows `other`'s picture, and the colour
// `other` was not told is the one its own action gives, as Qt fills in an
// icon's members from the action where they were not set (Slot's `told`).
// `alone` is what it is while that is being worked out and something asks
// for it again: the action whose icon is the button's own, given back.
const RESOLVES = Symbol("resolves");
export const resolving = <V, I extends QObject = Dynamic>(compute: (self: I) => V, alone: V): Derived<V> =>
  ({ [DERIVED]: compute, [RESOLVES]: { alone } }) as unknown as Derived<V>;
const resolves = (initial: unknown): { alone: unknown } | undefined =>
  (initial as Partial<Record<typeof RESOLVES, { alone: unknown }>> | null | undefined)?.[RESOLVES];

// `anchors`, `font`, `border`: properties under one name. `anchors.fill` is
// bound as the prop `anchors$fill`.
const GROUP = Symbol("group");
export interface Group<G extends PropertySpecs = PropertySpecs> {
  readonly [GROUP]: G;
}
export const group = <G extends PropertySpecs>(properties: G): Group<G> => ({ [GROUP]: properties });
export const isGroup = (initial: unknown): initial is Group =>
  Boolean((initial as Partial<Group> | null | undefined)?.[GROUP]);

// A member of a group that is a second name for another member of it
// (a font's `size` for its `pixelSize`): what a whole value given to
// the group says by that name is not read, because the member it names
// reads the whole value already, and the two must never disagree on
// the one object once that member is written to.
const ALONE = Symbol("alone");
export interface Alone<V = unknown> {
  readonly [ALONE]: V;
}
export const alone = <V>(initial: V): Alone<V> => ({ [ALONE]: initial });
const isAlone = (initial: unknown): initial is Alone =>
  (initial as Partial<Alone> | null | undefined)?.[ALONE] !== undefined;

// A property of a type: `property int hours` is an int, whatever it is
// given, and what it is given becomes one as Qt makes it one. `typed(int, 0)`
// is such a property that is 0 until something says otherwise. What cannot
// become one is refused: an assignment throws, as Qt's does, and a binding is
// told of and leaves the property what it was.
const TYPED = Symbol("typed");
const REFUSED = Symbol("refused");
// What a property is given and takes no notice of, silently: it stays what
// it was, as an Item stays where it is when its `x` is given NaN.
const KEPT = Symbol("kept");
export interface Typed<V = unknown> {
  readonly [TYPED]: Kind;
  readonly initial: V;
}
export const typed = <V>(kind: Kind, initial: V): Typed<V> => ({ [TYPED]: kind, initial });
const isTyped = (initial: unknown): initial is Typed =>
  Boolean((initial as Partial<Typed> | null | undefined)?.[TYPED]);

// A number that is one: where an item is and how big. Qt's setters return
// at once from a NaN, so a binding that has yet to make sense (a size worked
// out from a picture that is still loading) leaves the item as it was. All
// else is taken as it is, nothing too: that is how a size is given back to
// what the item would be of itself.
function place(value: unknown): unknown {
  return value !== value && typeof value === "number" ? KEPT : value;
}
place.type = "double";
place.any = true;

// A number in a string, as Qt reads one: all of it, and in tens.
const NUMERAL = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

// A number is cut to 32 bits, as JavaScript's `| 0` cuts it; a string is
// read and rounded.
function int(value: unknown): number | typeof REFUSED {
  switch (typeof value) {
    case "number":
      return value | 0;
    case "boolean":
      return value ? 1 : 0;
    case "string": {
      const text = value.trim();
      if (!NUMERAL.test(text)) return REFUSED;
      const number = Number(text);
      if (!Number.isFinite(number)) return REFUSED;
      const rounded = number < 0 ? -Math.round(-number) : Math.round(number);
      return Math.abs(rounded) >= 2 ** 31 ? -(2 ** 31) : rounded | 0;
    }
    default:
      return REFUSED;
  }
}
int.type = "int";

// How big a font is, in pixels: a whole number that is more than nothing,
// the nearest one to what it is given. Qt's font takes no notice of a size
// that is not, and stays as big as it was; what is no number at all (the NaN
// of a sum with something missing in it) cannot be one.
function pixels(value: unknown): number | typeof REFUSED | typeof KEPT {
  if (typeof value === "number" && !Number.isFinite(value)) return REFUSED;
  const made = typeof value === "number" ? Math.round(value) : int(value);
  return made === REFUSED || made > 0 ? made : KEPT;
}
pixels.type = "int";

// And in points, which need not be whole.
function points(value: unknown): number | typeof REFUSED | typeof KEPT {
  const made = real(value);
  return made === REFUSED || made > 0 ? made : KEPT;
}
points.type = "double";

// Whatever JavaScript makes a number of, so a string that is no number is
// not refused: it is NaN.
function real(value: unknown): number | typeof REFUSED {
  if (typeof value === "number") return value;
  if (typeof value === "symbol" || typeof value === "bigint") return REFUSED;
  try {
    return Number(value);
  } catch {
    return NaN;
  }
}
real.type = "double";

// A share of the whole, as an opacity is: no less than none of it and no
// more than all.
function share(value: unknown): number | typeof REFUSED {
  const made = real(value);
  return made === REFUSED ? made : made < 0 ? 0 : made > 1 ? 1 : made;
}
share.type = "double";

const bool = (value: unknown): boolean => Boolean(value);
bool.type = "bool";

// A number as Qt writes one into a string: the shorter of the plain and the
// scientific, whose exponent has two digits at least. One that could be an
// int is written as one. (Qt writes a whole number it holds as a double the
// other way, `1e+05`: whether it does is not to be seen from here.)
function numeral(value: number): string {
  if (!Number.isFinite(value)) return Number.isNaN(value) ? "nan" : value > 0 ? "inf" : "-inf";
  const plain = String(value);
  if (Number.isInteger(value) && Math.abs(value) < 2 ** 31) return plain;
  const [mantissa, exponent] = value.toExponential().split("e");
  const power = Number(exponent);
  const scientific = `${mantissa}e${power < 0 ? "-" : "+"}${String(Math.abs(power)).padStart(2, "0")}`;
  return plain.includes("e") || scientific.length < plain.length ? scientific : plain;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (number: number): string => String(number).padStart(2, "0");

// A date as Qt writes one: `Thu Jan 1 01:00:00 1970 GMT+0100`.
function dated(date: Date): string {
  if (Number.isNaN(date.getTime())) return "";
  const offset = -date.getTimezoneOffset();
  const zone = `${offset < 0 ? "-" : "+"}${two(Math.trunc(Math.abs(offset) / 60))}${two(Math.abs(offset) % 60)}`;
  const time = `${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
  return `${DAYS[date.getDay()]} ${MONTHS[date.getMonth()]} ${date.getDate()} ${time} ${date.getFullYear()} GMT${zone}`;
}

// Numbers, colours, dates and nothing at all have a text; an object has
// none. A list has the text of the one thing in it.
// A list written to a string is a list of letters to Qt: the first of a
// string, the one a number is the code of.
function letter(value: unknown): string {
  if (typeof value === "string") return value.slice(0, 1);
  if (Array.isArray(value)) return value.length ? letter(value[0]) : "";
  return String.fromCharCode(typeof value === "number" || typeof value === "boolean" ? Number(value) : 0);
}

function string(value: unknown): string | typeof REFUSED {
  switch (typeof value) {
    case "string":
      return value;
    case "number":
      return numeral(value);
    case "boolean":
      return String(value);
    case "object": {
      if (value === null) return "";
      if (Array.isArray(value)) return value.map(letter).join("");
      if (value instanceof Color) return String(value);
      if (value instanceof Date) return dated(value);
      return REFUSED;
    }
    default:
      return REFUSED;
  }
}
string.type = "QString";

// A colour is a value, whatever it was written as; what is no colour is the
// colour that is not one.
const tint = (value: unknown): Color => color(value);
tint.type = "QColor";

// What Qt calls the value it refuses.
function named(value: unknown): string {
  if (value === undefined) return "[undefined]";
  if (value === null) return "std::nullptr_t";
  switch (typeof value) {
    case "string":
      return "QString";
    case "number":
      return Number.isInteger(value) ? "int" : "double";
    case "boolean":
      return "bool";
    case "function":
      return "JavaScript function";
    default:
      if (value instanceof Color) return "QColor";
      if (value instanceof Date) return "QDateTime";
      return (value as { $type?: unknown } | null)?.$type ? "QObject*" : "QJSValue";
  }
}

// For a type that says how a property of its own is typed:
// `typed(kinds.int, -1)`.
export const kinds: Readonly<Record<"int" | "real" | "share" | "bool" | "string" | "color" | "place" | "pixels" | "points", Kind>> = {
  int,
  real,
  share,
  bool,
  string,
  color: tint,
  place,
  pixels,
  points,
};

// What the compiler declares a property of a file as.
export const $int = typed(int, 0);
export const $real = typed(real, 0);
export const $bool = typed(bool, false);
export const $string = typed(string, "");
export const $color = typed(tint, color(""));

// Whether a property of a group was given, by itself or through the whole
// group (`font: other.font`, `sourceSize: Qt.size(10, 10)`). A member
// that stands alone (a font's `size`) is given only by itself: a whole
// font value always has one, as its pixel size by the other name.
export function given(self: QObject, name: string, member: string): boolean {
  // Asked only of a group the type has.
  const at = slot(self, `${name}$${member}`)!;
  return at.explicit() || (!at.alone && (slot(self, name)!.get() as Record<string, unknown> | null | undefined)?.[member] !== undefined);
}

// A font under a name: a Text's `font`, and a file's `property font label`,
// which is the default font until something says otherwise, as Qt's is,
// and whose members are set one by one (`label.pixelSize: 14`). Bold and
// weight say the same thing, and so do the two sizes: each is computed
// from the other when only the other was given. Qt's default font is 9
// points, 12 pixels at 96 dpi, and it rounds a point size to whole pixels.
type Fonted = Record<string, { weight: number; bold: boolean; size: number; pixelSize: number; pointSize: number }>;
export const fontNamed = (name: string) => {
  const of = (self: QObject) => (self as unknown as Fonted)[name]!;
  return group({
    family: "Sans Serif",
    styleName: "",
    bold: derived((self: QObject) => of(self).weight >= 600),
    weight: derived((self: QObject) => (given(self, name, "bold") && of(self).bold ? 700 : 400)),
    italic: false,
    underline: false,
    overline: false,
    strikeout: false,
    // Ljós's name for the pixel size, a second name for it on every font
    // (ljos-ui's type table has `size` in `QtQuick.font`): a file of either
    // API may say `font.size`, and what it says is the pixel size.
    size: alone(typed(pixels, derived((self: QObject) => of(self).pixelSize))),
    pixelSize: typed(
      pixels,
      derived((self: QObject) =>
        given(self, name, "size") ? of(self).size : given(self, name, "pointSize") ? Math.round((of(self).pointSize * 96) / 72) : 12,
      ),
    ),
    pointSize: typed(
      points,
      derived((self: QObject) => (given(self, name, "pixelSize") || given(self, name, "size") ? (of(self).pixelSize * 72) / 96 : 9)),
    ),
    capitalization: 0,
    letterSpacing: 0,
    wordSpacing: 0,
    kerning: true,
    features: undefined as unknown,
    variableAxes: undefined as unknown,
  });
};
// What the compiler declares `property font label` as.
export const $font = fontNamed;

// `property Rectangle thing`: an object of the type or of one made from it,
// or null; `name` is what the refusal calls the type. Qt 6.11 calls it by
// its class (`QQuickRectangle*`), which the compiler's table does not
// know; it calls it by its QML name. `type` null (`QtObject`) takes any
// object, and so does a type that cannot say what is one of it.
export function $instance(type: QmlType | null, name: string): Typed<null> {
  const isOne = (value: unknown): boolean => {
    const object = value as (Partial<QObject> & { $component?: unknown }) | null | undefined;
    if (typeof value !== "object" && typeof value !== "function") return false;
    if (!object?.$type && !object?.$component) return false;
    return type === null || type[Symbol.hasInstance] !== isA || value instanceof type;
  };
  const kind = Object.assign((value: unknown) => (value === null || isOne(value) ? value : REFUSED), { type: name, object: true });
  return typed(kind, null);
}

// A binding's value as the property's type has it. What the type refuses
// leaves the property as it was: what the binding last gave it, or `last`,
// what it was given before it had the binding.
function converted(key: string, kind: Kind, compute: () => unknown, last?: unknown): () => unknown {
  return () => {
    const value = compute();
    // What is not made yet reads undefined until it is; an object property
    // whose binding gave an object and now gives undefined keeps the object.
    if (value === undefined && !(kind.object && last != null)) return value;
    const made = kind(value);
    if (made === KEPT) return last;
    if (made !== REFUSED) return (last = made);
    unable(key, kind, value);
    return last;
  };
}

// What Qt tells of a value the property's type refuses, where nothing
// throws: a binding's, or one given as the object is made. An object type
// is named with no `*` here when it is given an object, as Qt names it.
function unable(key: string, kind: Kind, value: unknown): void {
  const [given, to] = kind.object && value !== undefined ? [named(value).replace(/\*$/, ""), kind.type.replace(/\*$/, "")] : [named(value), kind.type];
  console.warn(`${key.replaceAll("$", ".")}: Unable to assign ${given} to ${to}`);
}

const next = (version: number): number => version + 1;

// An effect's callback runs while Solid settles what changed, and what it
// assigns is settled by the same flush: it must not ask for another.
let settling = 0;
// How many of those callbacks are running: Solid's own flush does nothing
// inside one, and says so.
let applying = 0;
function settled<A extends unknown[], T>(work: (...args: A) => T, ...args: A): T {
  settling++;
  applying++;
  try {
    return work(...args);
  } finally {
    settling--;
    applying--;
  }
}

// What a program is told of (a property that changed, a signal, an object
// that is complete) it is told once what changed has settled: a handler that
// assigns finds what depends on the assignment up to date, as it does in QML,
// and inside Solid's flush nothing can be. So what is found out in a flush is
// told after it.
let told: (() => unknown)[] = [];
let asked = false;

// Whoever flushed tells; this is for a flush nobody here asked for.
function ask() {
  if (asked) return;
  asked = true;
  queueMicrotask(() => {
    asked = false;
    tell();
  });
}

function after(work: () => unknown): void {
  told.push(work);
  ask();
}

// After all there is to tell, and all that telling it brings: what Qt tells
// of last, as a Loader that it has loaded once `item` and `status` changed.
// Inside a flush there is more to tell once it is over, so `late` stays until
// then, whoever flushes meanwhile (an animation that starts does, in a
// component a Loader shows): the rows of a model that wait for the end of the
// flush (`Rows.left`) would be asked, and wait again, for ever (#530).
let late: (() => unknown)[] = [];
export function last(work: () => unknown): void {
  late.push(work);
  ask();
}

// Now, unless a flush is on: then once it is over, in its turn with what is
// told of it (Templates/driven.js's `caughtUp`).
export function soon(work: () => unknown): void {
  if (settling) after(work);
  else untrack(work);
}

// What a handler changes is told of before the next handler is: its own
// flush tells, and this goes on where it was.
let telling = 0;
function tell() {
  telling++;
  try {
    for (;;) {
      if (told.length === 0) {
        if (telling > 1 || settling || late.length === 0) return;
        told = late;
        late = [];
      }
      const mine = told;
      told = [];
      let index = 0;
      try {
        for (; index < mine.length; index++) untrack(mine[index] as () => unknown);
      } finally {
        if (index < mine.length) told.unshift(...mine.slice(index + 1));
      }
    }
  } finally {
    telling--;
  }
}

// Solid's `flush`, and then what it found to tell. Inside an effect's
// callback the flush that is on settles what is changed there.
export function flush(): void {
  if (!applying) drain();
  tell();
  // What a binding owed the item it made into, this flush has told.
  if (!applying && deep === 0) owed = false;
}

// What a type's method does once it has changed something, so that what
// depends on the change is up to date when it returns, as it is in QML.
export function settle(): void {
  if (!settling) flush();
}

// Whether a flush is on, where `settle()` settles nothing: for what cannot
// go on until what it changed has settled.
export const flushing = (): boolean => settling > 0;

// What `work` emits and changes is told of once it is done, what it emitted
// first: for what Qt tells of before it tells of the change that made it.
export function gather<T>(work: () => T): T {
  if (settling) return work();
  settling++;
  try {
    return work();
  } finally {
    settling--;
    flush();
  }
}

// A value an object holds that a program reads the members of, as a node's
// `position`, is that object's still in the program's hands: `p.x` is what
// the node has now. What a property is given of it, by an assignment or a
// binding, is the value as it was then (`$copy`), as in Qt.
const own = (value: unknown): unknown =>
  value !== null && typeof value === "object" && typeof (value as { $copy?: unknown }).$copy === "function"
    ? (value as { $copy(): unknown }).$copy()
    : value;

// A binding that cannot be evaluated, as `game.over` before there is a
// game, is told of and leaves the property what it was: QML's rule, which
// programs written for it lean on. So is whatever else it throws, a
// function's own `throw` among it: let through, it would stop the page's
// whole reactive graph. Only what waits is Solid's (`NotReadyError`, a read
// of what is still being fetched): the binding is asked again once it is there.
//
// It is told of once what changed has settled, and not at all where the
// object ended in the meantime: a delegate whose row went with what it read
// (`text: list[index].label` under `model: list.length`) is destroyed in Qt
// before its binding is asked, and here in the same flush as it is.
//
// And not while objects are being made: Qt keeps the error until the ones
// being made all are, and has none to tell of where the binding could be
// evaluated by then, as `stack.currentItem.title` can once the stack has its
// first item. So it is asked again then (unless it is not `pure`: what makes
// objects would make them twice).
interface Failure {
  ended: boolean;
  kept: boolean;
  again: boolean;
  error: unknown;
}

// What the runtime has done, counted where it is done: each binding
// evaluated, each text laid out. An increment apiece, so it costs nothing
// while no one reads it; an Observer's frames say what each pass added.
export const work = { bindingRuns: 0, textLayouts: 0 };

// `last` is what the property had before the binding, which one that fails the
// first time leaves it.
export function guarded(key: string, compute: () => unknown, pure = true, self?: QObject, last?: unknown): Guard {
  let ran = false;
  let failed: Failure | null = null;
  const guard: Guard = Object.assign(() => {
    work.bindingRuns++;
    // Evaluated again, so not ended: what cleaned up was this. One kept for
    // later is spoken for by this evaluation.
    if (failed?.kept) failed.again = true;
    else if (failed) failed.ended = false;
    failed = null;
    guard.failing = false;
    const before = early;
    try {
      const value = own(compute());
      // A binding that gives its object something new changed a property
      // of it as a write does: a Controller there is told so
      // (Ljos/Core/controller.js).
      if (ran && !Object.is(value, last)) self?.$written?.();
      ran = true;
      return (last = value);
    } catch (error) {
      if (error instanceof NotReadyError) throw error;
      guard.failing = true;
      // Under a boundary what a program throws itself is the boundary's.
      const boundary = self?.$fault;
      if (boundary && !(error instanceof TypeError)) {
        boundary(error, self);
        return last;
      }
      // Nothing to tell of what met an object that is not made yet: Qt
      // evaluates no binding until all of them are, and this one is
      // evaluated again when that one is.
      if (early === before) {
        const failure: Failure = (failed = { ended: false, kept: creating > 0, again: false, error });
        if (getOwner()) onCleanup(() => (failure.ended = true));
        const tell = () => {
          if (failure.ended || failure.again) return;
          if (failure.kept && pure) {
            try {
              untrack(compute);
              return;
            } catch (error) {
              if (error instanceof NotReadyError) return;
              failure.error = error;
            }
          }
          // What is thrown need not have a text (`Object.create(null)`).
          let said = "<non-error value thrown>";
          try {
            said = String(failure.error);
          } catch {}
          console.warn(`${key.replaceAll("$", ".")}: ${said}`);
        };
        if (failure.kept) kept.push(tell);
        else after(tell);
      }
      return last;
    }
    // Whether it could not be evaluated when last asked: it then has nothing
    // new to give.
  }, { failing: false });
  return guard;
}

// Where what is made apart from the computation that asks for it is held: an
// owner that never ends and so never ends it. The graph evaluates as a write
// reaches it, and a layout writes where its items go in an effect's
// callback, where Solid's development build refuses a root with no owner at
// all. Ended, a root is taken off its owner, so nothing piles up here.
const PARKED: Owner | null = runWithOwner(null, () => createRoot(() => getOwner())) ?? null;

// The objects a property is given (`background: Rectangle {}`) are made once,
// by a binding that reads nothing. Solid would still evaluate it again: what
// is made reads, outside a flush, values written since the last one, and
// whatever computation that happens under is run again by the flush that
// carries them. So they are made under an owner of their own, which is no
// computation, and end when the binding does.
//
// That owner is held under `PARKED`, not under none: a binding first taken in
// an effect's callback (a Loader's item made once the page is up) is first
// evaluated there, where Solid's development build refuses a root with no
// owner at all.
export function apart<T>(make: () => T): () => T {
  return () => {
    const owner = getOwner();
    return runWithOwner(owner ? PARKED : null, () =>
      createRoot((dispose) => {
        if (owner) runWithOwner(owner, () => onCleanup(dispose));
        return make();
      }),
    );
  };
}

// A value computed from others and kept until one of them changes, which what
// it is computed from may ask for: `sourceSize.width: height` on a picture as
// high as it is loaded, `a.width: b.width + 1` where `b.width: a.width`. A
// loop, which ends where it began as Qt ends it: whatever asks for the value
// while it is computed gets what it had, and is told when that has changed,
// once. What it then makes of it is not told of again; the value itself is
// never told. `first` is what it had before it was ever computed.
//
// A loop may also close once everything was computed: a property bound again
// by a handler, `layout = Qt.binding(() => window.width < 480 ? ...)`, to what
// depends on it. So each value knows which values it was computed from, and
// one that asks for a value computed from itself gets what that one has, as
// above. Such values are a ring, and a change goes round a ring once: the
// value that began it is, as Qt has it, still telling of its change when what
// the change made of the others comes back to it, and stays what it is.
// (Qt would compute it again for what it had read before; here, for what it
// read of what the change made.) Only a binding begins a change so: what a
// type works out for itself, a picture's size, is computed whenever asked.
export function looped<T>(owner: Owner | null, compute: () => T, first?: T): Bound<T> {
  return ringed(owner, compute, first, false);
}

// A binding given later than the object was made: what a state binds a
// property to while it is in it.
export function bound<T>(owner: Owner | null, compute: () => T, first?: T): Bound<T> {
  return ringed(owner, compute, first, true);
}

// A binding on the wasm kernel's graph, which decides when it is out of
// date and where a loop ends: one that asks for its own value while it is
// computed gets what it had, as the graph gives any binding it is running.
// What is read through the same interface as `ringed`'s.
// `counted` is false for a value that is Solid's memo on the other kernel,
// whose evaluation is no binding's there either.
function graphed<T>(owner: Owner | null, compute: () => T, first?: T, own = false, counted = true): Bound<T> {
  let held = first as T;
  let index: number | undefined;
  let evaluating = false;
  let done = false;
  // What an evaluation made (an effect, an object a binding gives) is its
  // own, and ends once the next evaluation is over, as what a memo makes
  // does: under whatever owner was current when the graph ran it, it would
  // outlive it and pile up. Not at once: what ends may write, and a write
  // inside the evaluation would run it again.
  let made: (() => void) | null = null;
  const run = () => {
    const before = held;
    const spent = made;
    if (spent) after(spent);
    evaluating = true;
    deep++;
    if (counted) bindings++;
    try {
      held = runWithOwner(PARKED, () =>
        createRoot((dispose) => {
          made = dispose;
          return compute();
        }),
      ) as T;
    } finally {
      evaluating = false;
      deep--;
      if (counted) bindings--;
    }
    done = true;
    return !Object.is(before, held);
  };
  const get = () => {
    follow(index as number, owner);
    return held;
  };
  // Made, and evaluated, as it is taken: as Solid's memo is.
  const start = () => {
    if (index === undefined) {
      if (owner) runWithOwner(owner, () => onCleanup(() => made?.()));
      index = binding(owner, run);
      if (own) typeOwn(index);
      untrack(get);
    }
    return get;
  };
  const read = Object.assign(
    () => {
      if (evaluating) {
        // As an object named by an id is not made yet, a value that is still
        // being computed for the first time is not.
        if (!done) early++;
        // The graph is still told: the read closes a loop it has to end, and
        // the reader is run again once the value is there.
        follow(index as number, owner);
        return held;
      }
      return settledOwed(() => read.start()());
    },
    { start, begin: start, busy: () => evaluating },
  );
  return read;
}

// A value worked out from properties, for what keeps one outside a slot:
// Solid's memo on the Solid kernel, a node of the graph on the wasm one,
// where a binding reading a Solid memo would not see it change.
export function memo<T>(compute: () => T, options: { sync?: boolean } = SYNC): Accessor<T> {
  if (!WASM) return createMemo(compute, options);
  const read = graphed(getOwner(), compute, undefined, false, false);
  read.start();
  return read;
}

// What `ringed` keeps of a value: see there.
type Observer = ReturnType<typeof getObserver>;
interface Ring {
  node: Observer;
  from: Set<Ring> | null;
  fresh: Set<Ring> | null;
  outer: Ring | null;
  done: boolean;
  asked: boolean;
  at: number;
  checked: number;
  ring: boolean;
  wave: number;
  began: number;
  heard: number;
  own: boolean;
}

function ringed<T>(owner: Owner | null, compute: () => T, first: T | undefined, binding: boolean): Bound<T> {
  if (WASM) return graphed(owner, compute, first, !binding);
  let memo: Accessor<T> | undefined;
  let held = first as T;
  let evaluating = false;
  // Who asked while it was computed, and asks for what it had ever since:
  // asking for the value itself would close the loop.
  let back: WeakSet<object> | null = null;
  let track: Accessor<number> | null = null;
  let bump: Setter<number> | null = null;
  let echoing = false;
  // Whether it was to be followed while it was still being computed.
  let owing = false;
  // Bound by an assignment: a change, where what a property is first given
  // is not.
  let beginning = false;
  const record: Ring = {
    node: null,
    // What it was computed from, and what it has read while being computed.
    from: null,
    fresh: null,
    // What is being computed with it, while it is.
    outer: null,
    done: false,
    asked: false,
    // When it last changed, and when it was last computed.
    at: 0,
    checked: 0,
    ring: false,
    // The change its value came of, and the one it began itself.
    wave: 0,
    began: 0,
    heard: 0,
    own: false,
  };
  const echo = () => {
    echoing = true;
    try {
      bump!(next);
      drain();
    } finally {
      echoing = false;
    }
    tell();
  };
  const evaluate = () => {
    record.node = getObserver();
    const before = held;
    let value: T;
    record.outer = evaluated;
    evaluated = record;
    evaluating = true;
    deep++;
    bindings++;
    record.heard = 0;
    record.own = false;
    try {
      value = compute();
    } finally {
      evaluating = false;
      deep--;
      bindings--;
      evaluated = record.outer;
      record.outer = null;
      // What it read this time is what it is computed from.
      const spent = record.from;
      record.from = record.fresh;
      record.fresh = spent;
      spent?.clear();
      record.checked = clock;
      if (owing) {
        owing = false;
        after(follow);
      }
    }
    if (record.own) return held;
    held = value;
    const changed = !Object.is(before, held);
    if (!record.done) {
      record.done = true;
      record.at = ++clock;
      if (beginning) {
        record.ring = true;
        record.wave = record.began = ++waves;
      } else if (record.ring) record.wave = record.heard;
    } else if (changed) {
      record.at = ++clock;
      if (record.ring) {
        record.wave = record.heard || (binding ? ++waves : 0);
        record.began = record.heard ? 0 : record.wave;
      }
    }
    if (back && !echoing && changed) after(echo);
    return held;
  };
  // Nothing computes a value that nothing asks for, and one that is only
  // asked for what it had is to say when that has changed. What there is to
  // tell may be told while it is computed (a singleton made there, and
  // themed): it is followed once it has been, as following it begins it, and
  // begun again it would compute itself inside itself, without end.
  const follow = () => {
    if (evaluating) owing = true;
    else runWithOwner(owner, () => createRenderEffect(() => read.start()(), () => {}));
  };
  // What the value being computed makes of this one, where both are of a
  // ring: whether it is computed again for a change it began itself.
  const hear = (asking: Ring) => {
    if (!asking.ring || !record.ring || record.at <= asking.checked || !record.wave) return;
    if (record.wave === asking.began) asking.own = true;
    else asking.heard = record.wave;
  };
  const weak = (reader: object, asking: Ring | null) => {
    if (asking) hear(asking);
    if (!back) {
      back = new WeakSet();
      [track, bump] = createSignal(0, WRITABLE);
      after(follow);
    }
    back.add(reader);
    track!();
    return held;
  };
  const read: Bound<T> = Object.assign(() => {
    const reader = getObserver();
    const asking = reader && evaluated !== null && evaluated.node === reader ? evaluated : null;
    if (evaluating) {
      // What it is first computed to be is not made yet, as an object named
      // by an id is not: `contentItem.width` in what `contentItem` is given.
      if (!record.done) early++;
      if (reader === record.node) return held;
      if (!reader) return held;
      // All that is being computed between the two is of the ring.
      for (let inner = asking; inner; inner = inner === record ? null : inner.outer) inner.ring = true;
      return weak(reader, asking);
    }
    if (reader && back?.has(reader)) return weak(reader, asking);
    if (!asking) return settledOwed(() => read.start()());
    // Only what it did not read before can close a ring, and only around
    // what something was computed from.
    if (asking.done && asking.asked && !asking.from?.has(record) && !asking.fresh?.has(record)) {
      if (between(record, asking)) {
        // A value just given is the change that goes round.
        if (record.at > asking.checked && !record.began) record.wave = record.began = ++waves;
        return weak(reader!, asking);
      }
    }
    (asking.fresh ??= new Set()).add(record);
    record.asked = true;
    const value = read.start()();
    hear(asking);
    return value;
  }, {
    // Evaluated when first read, unless begun before.
    start: () => (memo ??= runWithOwner(owner, () => createMemo(evaluate, SYNC))),
    // The same for a binding that an assignment gives.
    begin: () => {
      beginning = true;
      return read.start();
    },
    busy: () => evaluating,
  });
  return read;
}

// The value being computed, innermost.
let evaluated: Ring | null = null;
// How many bindings are being evaluated, one inside another, on either
// kernel: the graph's evaluations are not `ringed`'s, and set no `evaluated`.
let bindings = 0;
// The same, with what the wasm kernel's graph evaluates that is no binding:
// nothing settles while the graph is computing.
let deep = 0;
// An object a binding made into an item: the item is told of it (its own
// `onChildrenChanged`) once the binding read from outside all of them has
// been computed, before the reader goes on, as when it is made outside one.
// Qt tells it inside the binding; here nothing is told while one computes.
// A computation that reads it is in a flush, which tells it at its end.
// What the item does on hearing of it can change what the binding reads,
// so the binding is read again once it has been told.
let owed = false;
function settledOwed<T>(get: () => T): T {
  const value = get();
  if (!owed || deep !== 0 || getObserver()) return value;
  owed = false;
  settle();
  return get();
}
// Counts the changes of values, and the changes that began of themselves.
let clock = 0;
let waves = 0;

// Whether `goal` asking for `start` would close a ring: everything on a way
// from `start` to `goal`, through what each was computed from, is of it then.
function between(start: Ring, goal: Ring): boolean {
  const leads = new Map<Ring, boolean>([
    [goal, true],
    [start, false],
  ]);
  const path = [start];
  const rest = [sources(start)];
  while (path.length) {
    const step = rest[rest.length - 1]!.next();
    if (step.done) {
      rest.pop();
      const record = path.pop()!;
      if (path.length && leads.get(record)) leads.set(path[path.length - 1]!, true);
      continue;
    }
    const known = leads.get(step.value);
    if (known) leads.set(path[path.length - 1]!, true);
    else if (known === undefined) {
      leads.set(step.value, false);
      path.push(step.value);
      rest.push(sources(step.value));
    }
  }
  if (!leads.get(start)) return false;
  for (const [record, led] of leads) if (led) record.ring = true;
  return true;
}

function* sources(record: Ring): Generator<Ring, void, undefined> {
  if (record.from) yield* record.from;
  if (record.fresh) yield* record.fresh;
}

// What is asked again before each write, as Qt evaluates a binding the
// moment what it reads is written and not when it is next read: a
// Connections whose target is a binding moves before the write after the
// one that moves its target, so what the old target changes in that next
// write is not the old target's to tell, and what the new one changes is
// the new one's (`QtQuick/Connections.ts`). The last write of a
// flush is the flush's own to settle. Few are ever here, each asked at
// every write: only a Connections whose target has a binding of its own
// that reads a property (`root.useOther ? other : box`), not one that
// names an object and nothing else (`target: box`), which never moves.
const stirred = new Set<() => void>();
// How many `afresh` evaluations are under way, one inside another: a
// binding read in one is evaluated afresh too, as deep as this, so that a
// cycle ends where Solid's own would have thrown.
let afreshing = 0;
const AFRESH_DEPTH = 32;
// What each slot gave in the outermost `afresh` under way, so that a
// binding read twice (`a ? a.x : null`) is evaluated once in it.
let freshened: Map<Slot, unknown> | null = null;
let stirring = false;
// Properties read while `readsAny` is under way, a slot's or what an
// object tells of its changes (`$track`).
let reading = 0;
let reads = 0;

// Whether `run` reads a property. One that reads none (an id, `box`) gives
// the same object as long as it lives; one that cannot be run now may read
// one.
export function readsAny(run: () => unknown): boolean {
  const before = reads;
  reading++;
  try {
    untrack(run);
  } catch {
    return true;
  } finally {
    reading--;
  }
  return reads !== before;
}

function stir(): void {
  // What one asks is read, not written; a write it makes anyway is asked of
  // no one again until it returns.
  if (stirring) return;
  stirring = true;
  try {
    // What one throws is told of, as a handler's is, and the write that
    // asked is made all the same: a state's next change, a Binding's
    // release, a script's assignment are not one asker's to stop.
    for (const ask of [...stirred]) {
      try {
        ask();
      } catch (error) {
        reportError(error);
      }
    }
  } finally {
    stirring = false;
  }
}

// Has `ask` run before every write of a property, until what it returns is
// called.
export function onEveryWrite(ask: () => void): () => void {
  stirred.add(ask);
  return () => void stirred.delete(ask);
}

// The fields are the constructor's to make, in the order it makes them:
// declared, not defined, so that a slot is made as it always was.
class Slot {
  declare alone: boolean;
  declare self: QObject;
  declare key: string;
  declare initial: unknown;
  declare resolve: Resolve | undefined;
  declare kind: Kind | undefined;
  declare whole: string | undefined;
  declare member: string | undefined;
  declare bound: Bound | null;
  declare given: unknown;
  declare assigned: boolean;
  declare superseded: boolean;
  declare value: unknown;
  declare placed: unknown;
  declare over: boolean;
  declare yields: boolean;
  declare shown: (() => unknown) | null;
  declare layers: Layer[] | null;
  declare version: Accessor<number> | null;
  declare bump: Setter<number> | null;
  declare cell: number | undefined;
  declare given$: (() => unknown) | null;
  declare working: boolean;
  declare written: (() => void) | null;

  constructor(
    self: QObject,
    key: string,
    initial?: unknown,
    resolve?: Resolve,
    whole?: string,
    member?: string,
    kind?: Kind,
    alone?: boolean,
    apart?: boolean,
  ) {
    this.alone = alone === true;
    this.self = self;
    this.key = key;
    this.initial = initial;
    this.resolve = resolve;
    // What makes a value one of the property's type, when it has one.
    this.kind = kind;
    // For a property of a group, the group and its name in it: `font` and
    // `bold` for `font.bold`, which `font: other.font` gives too.
    this.whole = whole;
    this.member = member;
    this.bound = null;
    this.given = undefined;
    this.assigned = false;
    // A member of a group whose group was written whole since the member
    // was given, bound or written: what it had of its own is gone, and it
    // is what the whole is, until it is given something again.
    this.superseded = false;
    this.value = undefined;
    // Set by whatever lays the object out: a positioner, a layout, a view.
    // An assignment is over it until it is laid out somewhere else.
    this.placed = undefined;
    this.over = false;
    // Whether the placed value yields to an assignment: a size an
    // arrangement of Ljos.Layout placed is replaced by the author's write,
    // as in ljos-ui, and that arrangement, told of the write, places again
    // where the size is its own to say.
    this.yields = false;
    // Set by a Behavior: what is shown while the value it follows moves.
    this.shown = null;
    // What is put over all the property has of its own (a theme over a
    // module's value), the last on top: taken off, what was under it is
    // what the property has again.
    this.layers = null;
    // A slot has no signal of its own until something follows it: most
    // properties are read once as an object is made, and never again.
    this.version = null;
    this.bump = null;
    // The same on the wasm kernel: the number of its node.
    this.cell = undefined;
    this.given$ = resolve ? () => this.own() : null;
    // Whether what the property takes from its group, or works out under it,
    // is being worked out: see `base`.
    this.working = false;
    // What the object's type does the moment the property is written, before
    // anything that reads it runs again: a Connections tells what its old
    // target changed before the write (`QtQuick/Connections.ts`).
    this.written = null;
    // One kept apart (`native`) is no one's by name, and given nothing: what
    // the object was given by that name is the property declared over it.
    if (apart) return;
    // A binding is evaluated as it is taken, and may read the property it
    // is for: the slot is there to be found before it is.
    self.$slots[key] = this;
    this.take(self.$props, key);
  }

  // What the object's creator gave the property: `props[key]`.
  take(props: Props, key: string): void {
    const self = this.self;
    const descriptor = Object.getOwnPropertyDescriptor(props, key);
    // A binding: evaluated when first read and again when what it read
    // changes, however many readers there are. An item it makes
    // (`background: Rectangle {}`) is made as a child of this one, or of
    // the content item of a window.
    // What it reads of its own property, itself or through another's
    // binding, is what the property had.
    const kind = this.kind;
    // A kind may make what it is given into its value inside the object
    // (`QtQuick/Templates/parts.js`).
    const given = kind?.made ? () => kind.made!(props[key], self) : () => props[key];
    // One a nonvisual object holds (`property Timer pulse: Timer {}` in a
    // QtObject) is among no items, but still declared in it. So is one a
    // property the QML declares holds (`property Item made: Item {}`): it is
    // the property's, and in no visual list until something puts it in one,
    // as Qt has it. A type's own property (a Control's `background`) makes
    // its item the type's child. What decides it is the property's own
    // declaration, not the name it is given by: an alias of it
    // (`exposed: inner.made`) gives it under the alias's.
    const own = declares(self.$props?.$declare, this.key);
    const make = () =>
      complete(() => {
        const visual = own ? null : (self.$contentItem ?? (self.$node ? self : null));
        return inside(visual, visual ? given : () => declaredIn(self, given));
      }, "value");
    const made = props.$made?.includes(key);
    const compute = descriptor?.get ? guarded(key, made ? apart(make) : make, !made, self) : null;
    this.bound = compute ? ringed(self.$owner, kind ? converted(key, kind, compute, this.given) : compute, undefined, true) : null;
    this.given = descriptor && !descriptor.get ? this.made(descriptor.value, initially.has(props)) : undefined;
    // What makes objects is made once: never asked afresh.
    if (this.bound && !made) this.bound.source = () => this.made(props[key], true);
    this.bound?.start();
  }

  // The same from somewhere else: what an instance binds to an alias is a
  // binding of the property the alias names.
  // A group bound whole this way (`face: root.chosen` for `property alias
  // face: label.font`) is all of what its members are, as one bound
  // whole where it is declared: what the target declared of a member is
  // gone. One the instance gives beside it is bound after, and wins.
  bind(props: Props, key: string): void {
    this.writing();
    this.take(props, key);
    this.assigned = false;
    this.superseded = false;
    this.value = undefined;
    this.changed();
    this.supersede();
  }

  // Has whoever is reading told when the property changes.
  follow(): void {
    if (WASM) {
      if (this.cell === undefined) {
        if (!followed()) return;
        this.cell = cell(this.self.$owner ?? null);
      }
      follow(this.cell, this.self.$owner ?? null);
      return;
    }
    if (!this.version) {
      if (!getObserver()) return;
      // The signal is the object's, not of the computation that happens to
      // be the first to read the property.
      [this.version, this.bump] = runWithOwner(this.self.$owner ?? null, versioned);
    }
    this.version();
  }

  get(): unknown {
    if (reading) reads++;
    // Read by a binding `afresh` evaluates: as fresh as that one.
    if (afreshing && afreshing < AFRESH_DEPTH && this.freshable()) return freshened!.has(this) ? freshened!.get(this) : this.afresh();
    return this.held();
  }

  private held(): unknown {
    this.follow();
    return this.shown ? this.shown() : this.target();
  }

  // Whether what the property is given is its binding's, which can be
  // evaluated again, and, unless `asked`, is what it shows.
  private freshable(asked = false): boolean {
    return !WASM && !!this.bound?.source && !this.assigned && !this.superseded && !this.layers && this.placed === undefined && (asked || (!this.shown && !this.resolve));
  }

  // What the property's binding gives now, read by no one. On the wasm
  // kernel the graph brings the binding up to date as it is read. Solid's
  // memo has what it gave when its flush last ended, so in a flush the
  // expression is evaluated again, and so is each binding it reads
  // (`target: root.selected`), as Qt has them all evaluated at the write.
  // `asked`: what it is given, before its type has its say, a driven one's
  // binding, which the type hears of once the flush is over
  // (Templates/driven.js's `caughtUp`).
  afresh(asked = false): unknown {
    const otherwise = () => (asked ? this.own() : this.held());
    if (!this.freshable(asked)) return untrack(otherwise);
    const outermost = !afreshing;
    if (outermost) freshened = new Map();
    afreshing++;
    try {
      // One that cannot be evaluated now is the memo's to tell of, when it is.
      let value: unknown;
      try {
        value = untrack(this.bound!.source!);
      } catch {}
      if (value === undefined) value = untrack(otherwise);
      freshened!.set(this, value);
      return value;
    } finally {
      afreshing--;
      if (outermost) freshened = null;
    }
  }

  // What the property was given, before its type has its say.
  asked(): unknown {
    this.follow();
    return this.own();
  }

  // The value the property has, whatever is animating towards it.
  target(): unknown {
    return this.resolve ? this.resolve(dynamic(this.self), this.given$!) : this.own();
  }

  own(): unknown {
    if (this.placed !== undefined && !this.over) {
      if (typeof this.placed !== "function") return this.placed;
      // Placed by what something else is, as wide as a share of its box:
      // asked each time, and nothing where it has no say.
      const placed = (this.placed as () => unknown)();
      if (placed !== undefined) return placed;
    }
    if (this.layers) return this.layers.at(-1)!.read();
    return this.base();
  }

  // What the property has of its own, under whatever is over it.
  base(): unknown {
    const back = this.assigned && this.back();
    if (this.assigned && !back) return this.value;
    const none = back || this.superseded;
    const bound = none ? null : this.bound;
    let value = bound ? bound() : none ? undefined : this.given;
    // What an item the binding made into does on hearing of it, once the
    // binding is read (`settledOwed`), can assign the property or bind it
    // anew: that is what it then is.
    if (bound && (this.assigned || this.bound !== bound)) return this.base();
    if (value !== undefined) return value;
    const resolution = resolves(this.initial);
    const resolving = resolution !== undefined;
    // Asked again while it is worked out, with no binding in between to end
    // the loop: an action given its button's `icon` whole, while the button
    // shows its action's icon. It ends there, as a binding's loop does: with
    // what the property works out alone, or, for one `resolving`, what it is
    // with nothing to take it from. Nothing would not do: a colour makes
    // black of it, and the action would hand that back as told.
    if (this.working) return resolving ? resolution.alone : derive$(this.initial, this.self);
    const whole = this.whole !== undefined && !this.alone;
    if (!whole && !resolving) return derive$(this.initial, this.self);
    this.working = true;
    try {
      if (whole) {
        const group = slot(this.self, this.whole!)!.get() as Record<string, unknown> | null | undefined;
        const giver = group?.$self as QObject | undefined;
        if (!resolving || !giver || giver === this.self || slot(giver, this.key)?.told() === true) {
          value = group?.[this.member as string];
        }
      }
      if (value === undefined && resolving) value = derive$(this.initial, this.self);
    } finally {
      this.working = false;
    }
    if (value === undefined && !resolving) value = derive$(this.initial, this.self);
    return value;
  }

  // Whether the property was told what it is: by itself, or by the group it
  // was given whole, as far as that group was told it. What it works out is
  // not told, as Qt keeps of an icon only what was set on it: a button's
  // colour taken from its action is not one that a button given its icon
  // whole passes over its own action (`resolving`).
  told(): boolean {
    if (this.explicit()) return true;
    if (this.whole === undefined || this.alone || this.working) return false;
    this.working = true;
    try {
      const group = slot(this.self, this.whole)!.get() as Record<string, unknown> | null | undefined;
      const giver = group?.$self as QObject | undefined;
      if (!giver) return group?.[this.member as string] !== undefined;
      return giver !== this.self && slot(giver, this.key)?.told() === true;
    } finally {
      this.working = false;
    }
  }

  // Given nothing where nothing is what gives it back: `width = undefined`
  // is no binding any more and no width of its own, so the implicit one.
  back(): boolean {
    return this.value === undefined && this.kind?.any === true;
  }

  // Whether something gave the property a value: a border is drawn only
  // when its width or colour was set.
  explicit(): boolean {
    this.follow();
    if (this.layers) return true;
    if (this.assigned) return !this.back();
    if (this.superseded) return false;
    return (this.bound ? this.bound() : this.given) !== undefined || this.bound?.busy?.() === true;
  }

  changed(): void {
    this.written?.();
    // A Controller that handles `updated` is told its host was written to
    // (Ljos/Core/controller.js); nothing is asked of any other object.
    this.self.$written?.();
    if (WASM) {
      if (this.cell !== undefined) touch(this.cell);
      return;
    }
    this.bump?.(next);
  }

  // Before the property is given anything: what the writes before this one
  // moved, moves now, once each has done all it does (a `parent` written
  // adds the object to its new parent's children after the write) and
  // before this one is seen. Whatever changes a slot calls it first.
  writing(): void {
    if (stirred.size) stir();
  }

  // An assignment: it replaces the binding, as in QML, and what depends on
  // the property is up to date when it returns.
  set(value: unknown): void {
    if (this.write(own(value))) settle();
  }

  // The same without settling what depends on it: for a type's own writes,
  // which an animation makes every frame.
  write(value: unknown): boolean {
    if (isBinding(value)) return this.rebind(value);
    if (this.kind) {
      const made = value === undefined && !this.kind.any ? REFUSED : this.kind(value);
      if (made === KEPT) return false;
      if (made === REFUSED) throw Object.assign(new Error(`Cannot assign ${named(value)} to ${this.kind.type}`), { refused: true });
      value = made;
    }
    this.writing();
    // Only a write that is made takes off what was placed: a NaN size is
    // kept out and leaves the arrangement's, as in Qt.
    const yielded = this.yielded();
    // Where an object was put, it is until what laid it out puts it
    // somewhere else: a row that is dragged stays where it was dragged to
    // until its view lays its rows out again, as in Qt. (Qt puts every row
    // back then, and this only those that are to be elsewhere.) How big it
    // is is not its own to say: a layout that sized it sizes it again.
    if (this.placed !== undefined && !this.over && (this.key === "x" || this.key === "y")) this.over = true;
    // Over what is on top, as in Ljós: what was under it comes back as it
    // was when it is taken off.
    else if (this.layers) return this.layers.at(-1)!.put({ value }), true;
    // The same whole font again still takes what its members were given
    // since (`font.underline = true`) back to what it says.
    else if (this.assigned && Object.is(this.value, value) && !yielded) return this.supersede();
    this.assigned = true;
    this.superseded = false;
    this.value = value;
    this.changed();
    this.supersede();
    return true;
  }

  // A group written whole, `font = other.font`, is all of what its members
  // are: what each had of its own before, written, given or bound, is
  // gone, as Qt's font assigned whole is every member of the new one. A
  // member written after it wins again. What a theme put over a member
  // (`layers`) is not the member's own and stays over it, but what is
  // under it is the new whole, as it is when the layer is taken off.
  // Whether any member had something of its own that is gone now.
  private supersede(): boolean {
    if (this.whole !== undefined) return false;
    const members = this.self.$type?.groups[this.key];
    if (!members) return false;
    let gone = false;
    for (const member of members) {
      const part = slot(this.self, `${this.key}$${member}`);
      if (!part || part.superseded) continue;
      if (!part.assigned && !part.bound && part.given === undefined) continue;
      part.assigned = false;
      part.superseded = true;
      part.value = undefined;
      part.changed();
      gone = true;
    }
    return gone;
  }

  // `x = Qt.binding(f)`: bound again, by an assignment. `this` in `f` is
  // the object.
  rebind(compute: Rebinding): boolean {
    const self = this.self;
    this.writing();
    this.yielded();
    if (this.layers) {
      this.layers.at(-1)!.put({ binding: () => compute.call(self) });
      return true;
    }
    // What it reads of its own property, itself or through another's
    // binding, is what the property had.
    const had = untrack(() => this.own());
    const guard = guarded(this.key, () => compute.call(self), true, self, had);
    this.bound = ringed(self.$owner, this.kind ? converted(this.key, this.kind, guard, had) : guard, had, true);
    this.bound.source = () => this.made(compute.call(self), true);
    this.bound.begin();
    this.assigned = false;
    this.superseded = false;
    this.value = undefined;
    this.changed();
    this.supersede();
    return true;
  }

  // What the property is given without a binding, as its type has it; what
  // cannot be of the type is as good as nothing.
  made(value: unknown, quiet = false): unknown {
    if (!this.kind || value === undefined) return value;
    const made = this.kind(value);
    // `property Rectangle direct: plain`, where `plain` is a QtObject.
    if (made === REFUSED && this.kind.object && !quiet) unable(this.key, this.kind, value);
    return made === REFUSED || made === KEPT ? undefined : made;
  }

  // What a parent or a view gives the object: a default, not an assignment.
  provide(value: unknown): void {
    value = this.made(value);
    if (Object.is(this.given, value)) return;
    this.writing();
    this.given = value;
    this.changed();
  }

  place(value: unknown, yields = false): void {
    if (Object.is(this.placed, value) && this.yields === yields) return;
    this.writing();
    this.placed = value;
    this.over = false;
    this.yields = yields && value !== undefined;
    this.changed();
  }

  // Takes off a placed value that yields to an assignment, as one is made.
  yielded(): boolean {
    if (!this.yields) return false;
    this.placed = undefined;
    this.yields = false;
    return true;
  }

  // Back to the binding, or to the default.
  reset(): void {
    if (!this.assigned) return;
    this.writing();
    this.assigned = false;
    this.value = undefined;
    this.changed();
  }
}

// One layer over a slot: a value, or a binding of its own that may read what
// is under it.
export type { Slot };

// What a layer is given: a value, or a binding that may read what is under it.
export interface LayerContent {
  value?: unknown;
  binding?: ((below: () => unknown) => unknown) | undefined;
}

class Layer {
  declare slot: Slot;
  declare value: unknown;
  declare bound: Bound | null;
  declare end: (() => void) | null;
  // What the property has from a typed binding of this layer, and the root
  // that holds what the evaluation giving it made. That root is the layer's,
  // not the evaluation's: a refused binding put over it keeps the value, and
  // the binding before it ends at once, so what it made must not end with
  // it, nor with its next evaluation.
  declare kept: { value: unknown; end: () => void } | null;
  // Roots a binding moved off, ending after the evaluation that moved off
  // them: until then the layer may take what one holds back.
  declare ending: { value: unknown; end: () => void }[];

  constructor(slot: Slot) {
    this.slot = slot;
    this.value = undefined;
    this.bound = null;
    this.end = null;
    this.kept = null;
    this.ending = [];
  }

  read(): unknown {
    return this.bound ? this.bound() : this.value;
  }

  // What is under this layer, for a binding over it: a variant the theme
  // does not give is the module's own.
  below(): unknown {
    const layers = this.slot.layers!;
    const at = layers.indexOf(this);
    return at > 0 ? layers[at - 1]!.read() : this.slot.base();
  }

  put({ value, binding }: LayerContent): void {
    const slot = this.slot;
    slot.writing();
    // What the property has as the layer is put or changed: what a binding
    // that fails, or gives what the property's type refuses, leaves it with,
    // the first time as after.
    const had = binding ? untrack(() => (this.bound || this.value !== undefined ? this.read() : this.below())) : undefined;
    const made = binding ? undefined : slot.made(value);
    // What a binding before made stays while the property has it, as what a
    // refused binding leaves it or as a plain value that is that object;
    // what came from under the layer, or another value, is held by nothing here.
    const kept = binding
      ? had === undefined
        ? null
        : this.kept?.value === had
          ? this.kept
          : (this.takeBack(had) ?? { value: had, end: () => {} })
      : made === undefined
        ? null
        : this.kept?.value === made
          ? this.kept
          : this.takeBack(made);
    if (kept === this.kept) this.kept = null;
    this.drop();
    this.kept = kept;
    if (binding) {
      const below = () => this.below();
      // Its own root: the layer may be taken off long before the object ends.
      runWithOwner(null, () =>
        createRoot((end) => {
          this.end = end;
          const guard = guarded(slot.key, () => binding(below), true, slot.self, had);
          const typed = slot.kind ? converted(slot.key, slot.kind, guard, had) : guard;
          // Only an object type's binding can make what it gives; a value's
          // pays for no root of its own.
          const compute = slot.kind?.object ? () => this.keeping(typed, end) : typed;
          this.bound = ringed(getOwner(), compute, had, true);
          this.bound.start();
        }),
      );
    } else this.value = made;
    slot.changed();
  }

  // One evaluation of a typed binding, with what it makes held by a root of
  // the layer's. Once it gives something other than what the property has,
  // the root behind that ends; if it gives the same (a value the type
  // refused leaves it), what this evaluation made is no one's. Either ends
  // after the evaluation: what ends may write, and a write inside it would
  // run it again.
  // A binding that took its own layer off as it ran (`ended`, its root, is
  // no longer the layer's) keeps nothing; nor does one that gave nothing.
  keeping(typed: () => unknown, ended: () => void): unknown {
    const { value, end } = madeApart(typed);
    const kept = this.kept;
    if (this.end !== ended || kept?.value === value) {
      queueMicrotask(end);
      return value;
    }
    // The property has something else now: what held what it had ends, and
    // this root holds what it has, unless one about to end already does.
    const holds = value == null ? null : (this.takeBack(value) ?? { value, end });
    if (holds?.end !== end) queueMicrotask(end);
    this.kept = holds;
    if (kept) this.later(kept);
    return value;
  }

  // Ends what `kept` holds after this evaluation, unless the layer takes it
  // back first.
  later(kept: { value: unknown; end: () => void }): void {
    this.ending.push(kept);
    queueMicrotask(() => {
      const at = this.ending.indexOf(kept);
      if (at < 0) return;
      this.ending.splice(at, 1);
      kept.end();
    });
  }

  // What holds `value` among the roots about to end, now the layer's again.
  takeBack(value: unknown): { value: unknown; end: () => void } | null {
    const at = this.ending.findIndex((kept) => kept.value === value);
    return at < 0 ? null : this.ending.splice(at, 1)[0]!;
  }

  drop(): void {
    // The binding ends before what it kept: ending that object may change
    // what the binding reads, and a binding still running would keep anew.
    const kept = this.kept;
    this.kept = null;
    this.end?.();
    this.end = null;
    this.bound = null;
    this.value = undefined;
    kept?.end();
  }
}

// Puts `content` over what the property `key` of `self` has, whatever that
// is: `{ value }`, or `{ binding: (below) => ... }`, which is followed as any
// binding is and may read what is under it. Nothing is made again and the
// object keeps its state; what reads the property follows. Gives what
// changes the layer (`set(content)`) and what takes it off (`remove()`),
// after which the property has what it had under it.
export interface Override {
  set(content: LayerContent): void;
  remove(): void;
}

export function override(self: QObject, key: string, content: LayerContent): Override {
  const at = slot(self, key);
  if (!at) throw new Error(`${self.$type?.typeName ?? "object"} has no property ${key.replaceAll("$", ".")}`);
  const layer = new Layer(at);
  (at.layers ??= []).push(layer);
  layer.put(content);
  settle();
  return {
    set(content) {
      if (!at.layers?.includes(layer)) return;
      layer.put(content);
      settle();
    },
    remove() {
      const index = at.layers?.indexOf(layer) ?? -1;
      if (index < 0) return;
      at.writing();
      layer.drop();
      at.layers!.splice(index, 1);
      if (at.layers!.length === 0) at.layers = null;
      at.changed();
      settle();
    },
  };
}

// The slot of a property (`slot(item, "x")`, `slot(item, "anchors$fill")`):
// for types that animate, place or provide it. A property the object's type
// says it has has one; any other name may not, nor a method or a signal.
type Property<T> = { [K in keyof T]: T[K] extends (...args: never[]) => unknown ? never : K }[keyof T];
export function slot<T extends QObject>(self: T, key: Exclude<Property<T> & string, `$${string}`>): Slot;
export function slot(self: QObject, key: string): Slot | undefined;
export function slot(self: QObject, key: string): Slot | undefined {
  return self.$slots[key] ?? self.$type.slots[key]?.(self);
}

// Whether `key` of an object only its type gives a value: by its type's own
// word, or as an alias of one that is.
export function isReadOnly(object: AliasTarget | null | undefined, key: string): boolean {
  if (!object?.$type) return false;
  if (object.$type.readonly[key]) return true;
  const [target, ...path] = (object as unknown as QObject).$props?.$aliases?.[key] ?? [];
  const last = path.pop();
  return last !== undefined && isReadOnly(path.reduce<Held>((holder, member) => holder?.[member] as Held, target), last);
}

// Gives a read-only property its value as its object is made: `createObject`
// may, as in Qt, where no script may.
function initialize(object: QObject, key: string, value: unknown): void {
  const [target, ...path] = object.$props?.$aliases?.[key] ?? [];
  const last = path.pop();
  if (last === undefined) return slot(object, key)?.set(value);
  const holder = path.reduce<Held>((held, member) => held?.[member] as Held, target);
  if (!holder) return;
  if (isReadOnly(holder as AliasTarget, last)) initialize(holder as unknown as QObject, last, value);
  else holder[last] = value;
}

function writable(self: QObject, name: string): void {
  if (self.$type.readonly[name]) throw new TypeError(`Cannot assign to read-only property "${name}"`);
}

function defineProperty(Type: QmlType, proto: object, name: string, initial: unknown): void {
  const resolve = Type.spec.resolve?.[name];
  // A type that says a property of its base's again says what it is until
  // told otherwise, not what kind of thing it is.
  const kind = (isTyped(initial) ? initial[TYPED] : undefined) ?? Type.slots[name]?.kind;
  if (isTyped(initial)) initial = initial.initial;
  const make: SlotMaker = (self) => (self.$slots[name] = new Slot(self, name, initial, resolve, undefined, undefined, kind));
  make.kind = kind;
  make.apart = (self) => new Slot(self, name, initial, resolve, undefined, undefined, kind, false, true);
  Type.slots[name] = make;
  Object.defineProperty(proto, name, {
    get(this: QObject) {
      return (this.$slots[name] ?? make(this)).get();
    },
    set(this: QObject, value: unknown) {
      writable(this, name);
      (this.$slots[name] ?? make(this)).set(value);
    },
    enumerable: true,
    configurable: true,
  });
  defineChange(proto, name);
}

// One moved out of where it was made is no longer taken out by what made it:
// it goes from wherever it is then, once its owner ends.
export function goes(self: QObject): void {
  if (self.$goes || !self.$owner) return;
  self.$goes = true;
  runWithOwner(self.$owner, () => onCleanup(() => (untrack(() => dynamic(self).parent) as QObject | null | undefined)?.$remove?.(self)));
}

// Takes an object out of where it was and puts it where it is to be, among
// the children of each (`$add`, `$remove`), unless it is there already.
function rehome(self: QObject, old: QObject | null | undefined, parent: QObject | null | undefined): void {
  if (old !== parent) old?.$remove?.(self);
  if (parent?.$add && !(untrack(() => dynamic(parent).children) as QObject[] | undefined)?.includes(self)) parent.$add(self);
  goes(self);
}

// `parent`, of a type whose objects are inside one another: one a program
// gives another parent is from then on among that one's children.
export function parental(Type: QmlType): void {
  const { get } = Object.getOwnPropertyDescriptor(Type.proto, "parent") as { get: (this: QObject) => QObject | null };
  Object.defineProperty(Type.proto, "parent", {
    get,
    set(this: QObject, value: unknown) {
      const old = untrack(() => get.call(this));
      if (!slot(this, "parent")!.write(value)) return;
      rehome(this, old, untrack(() => get.call(this)));
      settle();
    },
    enumerable: true,
    configurable: true,
  });
}

// The same for one whose `parent` is bound, whenever what it is bound to
// changes. `declared` is where it was made, which is where it is until then:
// who made it there puts it there, whether or not it says so itself.
export function parented(self: QObject, props: Props, declared: (self: QObject) => QObject | null | undefined): void {
  if (!("parent" in props)) return;
  let among: QObject | null | undefined;
  effect(
    () => dynamic(self).parent as QObject | null | undefined,
    (parent) => {
      const made = among === undefined;
      const old = made ? declared(self) : among;
      if (!made || old !== parent) rehome(self, old, parent);
      among = parent ?? null;
    },
  );
}

// `widthChanged`: a property's changes are a signal like any other, to emit
// and to connect to.
function defineChange(object: object, name: string): void {
  const changed = `${name}Changed`;
  Object.defineProperty(object, changed, {
    get(this: QObject) {
      return (this.$signals[changed] ??= changes(this, name));
    },
    configurable: true,
  });
}

// The change signal of `name` on an object, made as `${name}Changed` is: for
// a face whose name for a property is no longer the type's own's (`face.js`).
export function changeSignal(self: QObject, name: string): ChangeSignal {
  const changed = `${name}Changed`;
  return (self.$signals[changed] ??= changes(self, name)) as ChangeSignal;
}

function changes(self: QObject, name: string): ChangeSignal {
  const handler = handlerName(`${name}Changed`);
  const emit = signal(handling(self, handler), self) as ChangeSignal;
  const { connect } = emit;
  let watched = false;
  // Nothing watches a property nobody hears of. `first` is told what the
  // property is when the watch begins.
  emit.watch = (first) => {
    if (watched) return;
    watched = true;
    runWithOwner(self.$owner, () => onChange(self, name, emit, first));
  };
  emit.connect = (listener) => {
    emit.watch();
    connect(listener);
  };
  return emit;
}

// A group written whole from another object's (`saved = source`,
// `item.font = other.font`) is a value, as Qt's font is: what it has is
// what the other had then, not what the other is changed to after. A
// binding of it (`font: other.font`) follows the other anyway.
function snapshot(value: unknown): unknown {
  return isGroupView(value) ? untrack(() => membersOf(value)) : value;
}

// A binding of a group whole that only an assignment can carry (an alias
// of an alias, an alias said through another object): what is assigned is
// a copy (`snapshot`), and the group's own view changes with no signal, so
// the binding reads each member, and is worked out again when one changes,
// as `font: other.font` follows the other.
function following(binding: () => unknown): () => unknown {
  return () => {
    const value = binding();
    return isGroupView(value) ? membersOf(value) : value;
  };
}

// `other.font`, as an object's group reads: a view of its members.
const isGroupView = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && Object.hasOwn(value, "$self") && !("$type" in value);

function membersOf(view: Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = {};
  for (const member in view) copy[member] = view[member];
  return copy;
}

function defineGroup(Type: QmlType, proto: object, name: string, properties: PropertySpecs): void {
  const view = {};
  for (let [property, given] of Object.entries(properties)) {
    const key = `${name}$${property}`;
    const resolve = Type.spec.resolve?.[key];
    const byItself = isAlone(given);
    if (byItself) given = (given as Alone)[ALONE];
    const kind = isTyped(given) ? given[TYPED] : undefined;
    const initial = isTyped(given) ? given.initial : given;
    const make = (self: QObject) => (self.$slots[key] = new Slot(self, key, initial, resolve, name, property, kind, byItself));
    Type.slots[key] = make;
    Object.defineProperty(view, property, {
      get(this: { $self: QObject }) {
        return (this.$self.$slots[key] ?? make(this.$self)).get();
      },
      set(this: { $self: QObject }, value: unknown) {
        (this.$self.$slots[key] ?? make(this.$self)).set(value);
      },
      enumerable: true,
    });
  }
  // The group as one value: what `font: other.font` binds, and what
  // assigning to `font` sets.
  const make = (self: QObject) => (self.$slots[name] = new Slot(self, name));
  Type.slots[name] = make;
  Object.defineProperty(proto, name, {
    get(this: QObject) {
      return (this.$groups[name] ??= Object.create(view, { $self: { value: this } }));
    },
    set(this: QObject, value: unknown) {
      writable(this, name);
      (this.$slots[name] ?? make(this)).set(snapshot(value));
    },
    enumerable: true,
    configurable: true,
  });
  Type.groups[name] = Object.keys(properties);
  defineChange(proto, name);
}

const handlerName = (name: string): string => `on${name[0]!.toUpperCase()}${name.slice(1)}`;

// The handler a signal runs: what the object was given, or what a state put
// in its place for as long as the state is the item's.
const handling = (self: QObject, handler: string) => (): Handler | undefined =>
  self.$replaced && handler in self.$replaced ? self.$replaced[handler] : (untrack(() => self.$props[handler]) as Handler | undefined);

// Puts `run` in the place of the handler of a signal, `onClicked`; nothing
// puts the object's own back.
export function replace(self: QObject, handler: string, run?: Handler | null): void {
  if (!self.$replaced) hidden(self, "$replaced", {});
  if (run) self.$replaced![handler] = run;
  else delete self.$replaced![handler];
  // A property's changes are told of from when somebody hears of them.
  (dynamic(self)[handler[2]!.toLowerCase() + handler.slice(3)] as Partial<ChangeSignal>).watch?.();
}

// What a handler throws stops that handler and is told of, as Qt warns of
// it: whoever emitted the signal goes on, and so do the handlers after it.
export function heard(handler: Handler, args: readonly unknown[] = [], self?: QObject): unknown {
  try {
    return handler(...args);
  } catch (error) {
    const boundary = self?.$fault;
    if (boundary) boundary(error, self);
    else reportError(error);
  }
  return undefined;
}

// What objects made now are under: whoever is told when a handler of one
// throws, in place of the page (a ShellLoader, which shows its fallback).
// Objects made under none report to the page, as before.
let fault: Boundary | null = null;
export function bounded<T>(boundary: Boundary, make: () => T): T {
  const outer = fault;
  fault = boundary;
  try {
    return make();
  } finally {
    fault = outer;
  }
}

// A signal is the function that emits it: `clicked(mouse)` runs the handler
// the object was given (`onClicked`) and whatever was connected since.
export function signal(given?: (() => Handler | null | undefined) | null, self?: QObject): Signal {
  const listeners = new Set<Handler>();
  const hear = (args: unknown[]) => {
    const handler = given?.();
    if (handler) heard(handler, args, self);
    for (const listener of [...listeners]) heard(listener, args, self);
  };
  const emit = ((...args: unknown[]) => soon(() => hear(args))) as Signal;
  emit.now = (...args) => void untrack(() => hear(args));
  emit.connect = (listener) => void listeners.add(listener);
  emit.disconnect = (listener) => void listeners.delete(listener);
  return emit;
}

function defineSignal(proto: object, name: string): void {
  const handler = handlerName(name);
  Object.defineProperty(proto, name, {
    get(this: QObject) {
      return (this.$signals[name] ??= signal(handling(this, handler), this));
    },
    enumerable: true,
    configurable: true,
  });
}

// `defineType("Rectangle", Item, { properties, signals, methods, enums,
// resolve, setup, adopt, attached })`.
//
// - `properties`: defaults by name; `derived(self => ...)` for one computed
//   from the object, `group({ ... })` for `anchors`, `font` and the like.
// - `readonly`: which of them, or of its base's, are read-only.
// - `signals`: names. `methods`: functions and accessors, `this` the object.
// - `enums`: `Text.Raised` and friends, set on the type itself.
// - `resolve`: `{ x: (self, own) => ... }` decides a property's value over
//   what it was given, which `own()` returns: anchors over `x`.
// - `setup(self, props)`: runs once per object, base type first, before the
//   object has children. This is where a visual type makes its DOM node
//   (`self.$node`) and its effects, with `effect`. It reads no property: the
//   objects a binding names may not exist yet.
// - `adopt(self, props)`: takes the objects declared inside this one,
//   `contents(props)`. The most derived type's is the one that runs.
// - `lists`: properties that also hold what is declared inside
//   (`resources: [Timer {}]`): `adopt` is given them first, among its
//   children.
// - `held`: those of `lists` that hold what they make without being its
//   parent (`resources`): an item made in one has no parent.
// - `attached`: the type of `Type.attached(object)`, for `ListView.view` or
//   `Layout.fillWidth`. Its props are the object's `Type$name` ones.
// - `changes`: accessors of `methods` whose changes are signals too
//   (`childrenChanged`), heard by `onChildrenChanged` as a property's are.
export function defineType<
  B extends QObject = QObject,
  P extends PropertySpecs = {},
  S extends string = never,
  M extends object = {},
  E extends Enums = {},
  C extends string = never,
>(name: string, base: QmlType<B> | null, spec: TypeSpec<Instance<B, P, S, M, C>, P, S, M, E, C> = {}): QmlType<Instance<B, P, S, M, C>> & E {
  type I = Instance<B, P, S, M, C>;
  const Type = ((props?: Props) => create(Type, props ?? {}) as I) as QmlType<I> & E;
  const proto: object = Object.create(base ? base.proto : Object.prototype);
  Type.enums = { ...base?.enums, ...spec.enums };
  Object.assign(Type, Type.enums);
  Type.typeName = name;
  Type.base = base;
  Type.spec = spec;
  Type.proto = proto;
  Type.slots = Object.create(base ? base.slots : null);
  Type.groups = Object.create(base ? base.groups : null);
  Type.readonly = Object.create(base ? base.readonly : null);
  Type.chain = base ? [...base.chain, Type] : [Type];
  Type.adopt = spec.adopt ?? base?.adopt;
  Type.lists = spec.lists ?? base?.lists ?? [];
  Type.held = spec.held ?? base?.held ?? [];
  for (const [property, initial] of Object.entries(spec.properties ?? {})) {
    if (isGroup(initial)) defineGroup(Type, proto, property, initial[GROUP]);
    else defineProperty(Type, proto, property, initial);
    if (Type.readonly[property]) Type.readonly[property] = false;
  }
  Object.assign(Type.readonly, spec.readonly);
  for (const signalName of spec.signals ?? []) defineSignal(proto, signalName);
  if (spec.methods) defineMethods(proto, spec.methods);
  for (const changed of spec.changes ?? []) defineChange(proto, changed);
  const { attached } = spec;
  if (attached) Type.attached = (self) => attach(name, attached, self);
  Object.defineProperty(Type, Symbol.hasInstance, { value: isA });
  return Type;
}

// A method read off an object is that object's, as in QML: given as a
// value (`Qt.callLater(view.positionViewAtEnd)`, a signal's `connect`) it
// is still called on the object, and reading it again gives the same
// function, so that `callLater` asks for one call. It is bound once, on
// the object, the first time it is read; read off a type, as a type that
// extends it calls what it extends, it is the type's own. A `$` method is
// the runtime's, never read by a file, and stays a plain value: a type that
// extends another takes it by its descriptor (TimelineAnimation's
// `$transition`), and binding it would cost each object for nothing.
// A symbol's method (`[Symbol.iterator]`) is the protocol's, and kept as
// it was given.
function defineMethods(proto: object, methods: object): void {
  for (const [name, descriptor] of Reflect.ownKeys(methods).map((key) => [key, Object.getOwnPropertyDescriptor(methods, key)!] as const)) {
    const method: unknown = descriptor.value;
    if (typeof name === "symbol" || typeof method !== "function" || name.startsWith("$")) {
      Object.defineProperty(proto, name, descriptor);
      continue;
    }
    Object.defineProperty(proto, name, {
      configurable: true,
      enumerable: descriptor.enumerable ?? false,
      get(this: object) {
        if (!Object.hasOwn(this, "$type")) return method;
        const bound = method.bind(this);
        if (Object.isExtensible(this)) hidden(this, name, bound);
        return bound;
      },
      set(this: object, value: unknown) {
        hidden(this, name, value);
      },
    });
  }
}

// `item instanceof Shape`: the object is of the type, or of one that extends
// it. A component (`Tile.qml`) finds this through the type of its root, and
// its objects are the ones it made.
function isA(this: QmlType, object: unknown): boolean {
  const type = (object as Partial<QObject> | null | undefined)?.$type;
  if (!type) return false;
  if (Object.hasOwn(this, "chain")) return type.chain.includes(this.spec.faces ?? this);
  const made = (object as QObject).$props.$is;
  // A block of a page with a live shell is named by what holds it (`$held`
  // in Ljos/Blocks/held.js), and made by the block's own component.
  const self = (this as QmlType & { $held?: QmlType }).$held ?? this;
  return Array.isArray(made) ? made.includes(self) : made === self;
}

// What waits for the tree being created: QML makes every object of a
// component before it evaluates a binding, so that one may name any other.
// `Component.onCompleted` handlers wait for the bindings too.
type Works = (() => unknown)[];
let waiting: Works | null = null;
let watches: ((firsts: Works) => void)[] | null = null;
let completions: (Works & { first?: Works }) | null = null;
// The objects properties hold (`header: ToolBar {}`), still to be made.
let holding: Works | null = null;
// Whether what is being made is a property's value, made by its binding once
// its object was complete: what the binding makes apart from that value, with
// `createObject()`, is not part of it.
let valued = false;
// How many bindings were being evaluated when the objects being completed
// now, and told so now, were made: a value one of them holds is made by its
// own binding one deeper, and is told with them, not once a binding is done.
// None outside such a completion.
let toldAt: number | null = null;
// The item whose children are being created.
let parent: QObject | null | undefined = null;
// Whether the object made now is made by a list that holds it without
// being its parent (`held`): it has none, though it is bounded and
// recorded as what it is made in is. Given to the object made, not to
// what that object makes in turn.
let heldNow = false;
function heldApart<T>(make: () => T): T {
  const outer = heldNow;
  heldNow = true;
  try {
    return make();
  } finally {
    heldNow = outer;
  }
}
// The nonvisual object whose property's value is being created: given to
// the object made, not to what that object makes in turn.
let declaring: QObject | null = null;
function declaredIn<T>(holder: QObject | null, make: () => T): T {
  const outer = declaring;
  declaring = holder;
  try {
    return make();
  } finally {
    declaring = outer;
  }
}
// The last words (`Component.onDestruction`) of the objects one component
// has: a file's, or what a delegate or a loaded component makes. Kept apart
// from the owners, which dispose what is in them as they reach it: all is told
// before any of it goes. As Qt 6.11 tells it: of a component's own objects,
// those in one before it and what its properties hold first of all; then of
// the components made in it, the last made first.
interface Words {
  // The object the component makes.
  of?: QObject;
  up?: Words | null;
  // Where in a component's own what an object's properties hold comes.
  in?: Words;
  own?: ((() => void) | Words)[];
  inner?: Set<Words>;
}
let words: Words | null = null;
// Whether the object made next is what a component made on demand makes.
let fresh = false;
function speaking<T>(as: Words | null, make: () => T): T {
  const outer = words;
  words = as;
  try {
    return make();
  } finally {
    words = outer;
  }
}
const partOf = (at: Words | null): Words | null => at?.in ?? at;
// A place in `at` for what is made later than what comes after it.
function placeIn(at: Words | null): Words | null {
  if (!at) return at;
  const place = { in: partOf(at)!, own: [] };
  (at.own ??= []).push(place);
  return place;
}
// Only a component that has something to tell is known to what it is in, and
// for as long as it is there.
function known(at: Words): void {
  const { of, up } = at;
  if (!up || up.inner?.has(at)) return;
  (up.inner ??= new Set()).add(at);
  runWithOwner(of!.$owner!, () => onCleanup(() => up.inner!.delete(at)));
  known(up);
}
function tellAll({ own = [], inner = [] as unknown as Set<Words> }: Words): void {
  for (const said of own) typeof said === "function" ? said() : tellAll(said);
  for (const at of [...inner].reverse()) tellAll(at);
}
// Tells an object that is to go, and everything in it, while they still have
// their properties: once those are disposed, one that a handler is the first to
// read has no owner, and one read before has the value it had then.
function tellGoing(object: QObject | null | undefined): void {
  if (object?.$words?.of === object) tellAll(object!.$words!);
  else object?.$destruction?.();
}
// Runs `work` as what `self` is in is told, before what was made in `self`.
export function whenGoing(self: QObject, work: () => void): void {
  const at = self.$words;
  if (!at) return;
  (at.own ??= []).push(work);
  known(partOf(at)!);
}
// Tells an object, then disposes it. What a handler ends is told at once, and
// disposed when all that is being told has been: a handler after it still
// reads what it has, as in Qt, which deletes it later.
let going: (() => void)[] | null = null;
function endTold(object: QObject | null | undefined, dispose: () => void): void {
  if (going) {
    going.push(dispose);
    return tellGoing(object);
  }
  const all = (going = [dispose]);
  try {
    tellGoing(object);
  } finally {
    going = null;
    for (const end of all) end();
  }
}

// How many creations are under way, one in the work of another, and the
// bindings that could not be evaluated in them: told of when all are done.
let creating = 0;
let kept: Works = [];

// Runs `work` once the objects being created all exist; now, if none are.
export function whenComplete(work: () => unknown): unknown {
  if (!waiting) return work();
  const owner = getOwner();
  waiting.push(() => runWithOwner(owner, work));
  return undefined;
}

// Runs `work` when the objects being created are told that they are
// complete, and before any `Component.onCompleted` of theirs: so Qt tells
// one that listens to its own completion as to a signal.
export function whenCompleted(work: () => unknown): unknown {
  if (!completions) return untrack(work);
  (completions.first ??= []).push(() => untrack(work));
  return undefined;
}

// Runs `work` as the objects being created are told that they are
// complete, after the `Component.onCompleted` of whatever holds the object
// being made now: a Controller is attached to a host that is complete.
export function whenToldComplete(work: () => unknown): unknown {
  if (!completions) return untrack(work);
  completions.push(() => untrack(work));
  return undefined;
}

// Runs `work` once they exist and before anything that waits for that: what
// an object makes of itself as it is completed (a Loader its item) is there
// for whatever looks at it then, the layout it is in for one.
export function whenMade(work: () => unknown): unknown {
  if (!holding) return work();
  const owner = getOwner();
  holding.push(() => runWithOwner(owner, work));
  return undefined;
}

// Runs `work` once nothing is being made any more, not the object a property
// holds either, which is made as the property is asked for and is not what
// the property has until it is: for what an object makes that may name
// whatever holds it, as the effect of the layer of a control's background
// does the control's `background`. Qt gives a property its object before it
// completes it.
export function whenHeld(work: () => unknown): void {
  if (creating > 0) kept.push(work);
  else after(work);
}

// A render effect that waits likewise: `compute` reads properties, `apply`
// writes what it returned to the DOM.
// What calls back into the scene (a handler, a write, a first read) is an
// effect made here, not Solid's own: `settled` tells `gather` and `flush`
// that the page settles already, and a `Ljos.Design` singleton that is made
// by that first read puts the theme on itself with `gather`.
export function effect<T>(compute: () => T, apply: (value: T, previous?: T) => unknown): void {
  whenComplete(() => createRenderEffect(compute, (...args: [T, T?]) => settled(apply, ...args) as undefined));
}

// What `make` makes, where that is not the objects of a file or those in it:
// a property's `value` as its binding makes it, or an object made `apart`
// from the tree that asks for it.
function complete<T>(make: () => T, making?: "value" | "apart"): T {
  // The objects of a file are complete with those that hold them. A value
  // made inside another (the Loader a control's `contentItem: Component {}`
  // makes) is not: the binding that asked for it reads it next, and must find
  // what it makes of itself (its item), or it keeps what it read too early.
  if (waiting && !(valued && making)) return make();
  // Nothing is settled while a binding is evaluated: what changes would
  // reach the binding as a change it made itself, and it would keep what it
  // read before (the Solid kernel's). An object made as a property's value
  // while another binding reads it (a popup's `contentItem: Component {}`,
  // asked for by the popup's `implicitHeight`) is told once that binding is
  // done, as during a flush. What a binding makes itself, with
  // `createObject()`, is told before the call returns, as in Qt, and so is
  // each value it holds (`property QtObject inner: QtObject {}`), which only
  // its own binding makes.
  const inBinding = bindings > 0;
  const deferred = making === "value" && inBinding && (toldAt === null || bindings - 1 > toldAt);
  const outer = { waiting, watches, completions, holding, valued, toldAt };
  valued = making === "value";
  const works: Works = (waiting = []);
  const watched: ((firsts: Works) => void)[] = (watches = []);
  const handlers: Works & { first?: Works } = (completions = []);
  const held: Works = (holding = []);
  let made: T;
  creating++;
  try {
    try {
      made = make();
    } finally {
      // What was made is completed on its own from here, whatever it was
      // made inside: an object made apart inside a property's value (with
      // `createObject()`) has its held values complete with it, before the
      // call returns, not with the value once the binding is done.
      waiting = watches = completions = holding = null;
      valued = false;
      if (!deferred) toldAt = bindings;
    }
    // Each is complete before what holds it has anything to do with it.
    for (const hold of held) hold();
    for (const work of works) work();
    // What a deferred value tells is told once the binding is done: its
    // first changes as well as its completion, since a handler of either may
    // write what the binding reads. And only while what made the objects
    // lives: a scene ended in the same turn, or a binding evaluated again,
    // has disposed them and told them of their destruction already.
    let ended = false;
    let tied = false;
    const later = (work: () => unknown) => {
      if (!deferred && !settling) return void untrack(work);
      if (!tied && getOwner()) onCleanup(() => (ended = true));
      tied = true;
      after(() => ended || work());
    };
    // What changes from here on is a change: everything is as it was made.
    const firsts: Works = [];
    for (const watch of watched) watch(firsts);
    for (const handler of firsts) later(handler);
    // What the objects make of each other once they are made, as a row of
    // where its items are and how wide that makes it, they have made before
    // any is told that it is complete.
    if (!inBinding && (handlers.length > 0 || handlers.first)) settle();
    for (const handler of handlers.first ?? []) later(handler);
    // `Component.onCompleted`, as Qt tells of it: of the object made last
    // first, so of one before those in it, and of those the last first.
    for (let index = handlers.length - 1; index >= 0; index--) later(handlers[index]!);
  } finally {
    ({ waiting, watches, completions, holding, valued, toldAt } = outer);
    if (--creating === 0) {
      for (const tell of kept) after(tell);
      kept = [];
    }
  }
  return made;
}

// The object what is being made now is made inside.
export const currentParent = (): QObject | null | undefined => parent;

// Creates objects as children of `item`: `parent` is theirs from the start.
// What is made there is another object's work, though a held list's read
// asked for it (a property's item made when first read): not held.
export function inside<T>(item: QObject | null | undefined, make: () => T): T {
  const outer = parent;
  const outerHeld = heldNow;
  parent = item;
  heldNow = false;
  try {
    return make();
  } finally {
    parent = outer;
    heldNow = outerHeld;
  }
}

// A component's root is two things at once: the object its file describes
// and the instance somebody wrote (`Clock { city: "Oslo" }`). `own` is what
// the file binds, `given` what the instance does, which wins; a handler both
// have is run for both, the file's first.
// `groups` says which names are groups of the object's type (`font`, not
// `target`), what the instance gives whole of.
export function inherit(own: Props, given: Props, groups?: (key: string) => boolean): Props {
  // A group may be the type's, or declared by any file on the way to the
  // instance (`property font font`).
  const group = (key: string): boolean => Boolean(groups?.(key)) || declaresGroup(own.$declare, key) || declaresGroup(given.$declare, key);
  if (given.$given) given = inherit(given, given.$given, group);
  const props: Props = {};
  // What the file binds to a member of a group (`font$pixelSize`), if anything.
  let members: string[] | null = null;
  for (const key of Object.keys(own)) {
    if (key !== "$given") Object.defineProperty(props, key, Object.getOwnPropertyDescriptor(own, key)!);
    if (key.indexOf("$") > 0) (members ??= []).push(key);
  }
  for (const key of Object.keys(given)) {
    // Its children are put where the component says, and the object itself
    // is the one the component made.
    // What it finds names in is its own context, not the one it was made in.
    if (key === "children" || key === "$self" || key === "$given" || key === "$context") continue;
    const descriptor = Object.getOwnPropertyDescriptor(given, key)!;
    // What both say is put in place of what the file said, which may be
    // there as something computed (`$attach` of `T.Overlay`) that nothing
    // can be assigned to.
    const put = (value: unknown) => Object.defineProperty(props, key, { value, writable: true, enumerable: true, configurable: true });
    if (!(key in own)) Object.defineProperty(props, key, descriptor);
    else if (key === "$declare") put([own.$declare, given.$declare].flat());
    else if (key === "$is") put([own.$is, given.$is].flat());
    else if (key === "$attach" || key === "$made") put([...new Set([...(own[key] as readonly unknown[]), ...(given[key] as readonly unknown[])])]);
    else if (key === "$functions" || key === "$aliases") put({ ...own[key], ...given[key] });
    else if (HANDLER.test(key)) {
      put((...args: unknown[]) => {
        (own[key] as Handler | undefined)?.(...args);
        return (given[key] as Handler | undefined)?.(...args);
      });
    } else Object.defineProperty(props, key, descriptor);
    // A group the instance gives whole (`font: root.chosen`) is all of what
    // its members are: what the file bound to each (`font.pixelSize:
    // fontSize`) is gone, as Qt drops the bindings of a value's members
    // when the value is bound whole over them. One the instance binds on
    // its own beside the whole still wins. An object property given
    // (`target: other`) is no group: what the file says of the object it
    // holds (`target.onWidthChanged`) stays.
    if (members && !key.includes("$") && !HANDLER.test(key) && group(key)) {
      for (const member of members) {
        if (member.startsWith(`${key}$`) && !(member in given)) delete props[member];
      }
    }
  }
  // `default property list<QtObject> things`: what is written inside an
  // instance is the value of the property, not children of the object.
  if (own.$default && "children" in given && !given.$holding) {
    const [name, list] = own.$default;
    const get = () => {
      const made = untrack(() => flatten(given.children, []));
      return list ? made : (made.at(-1) ?? null);
    };
    Object.defineProperty(props, name, { get, enumerable: true, configurable: true });
    props.$made = [...(props.$made ?? []), name];
  }
  // Who gave what, the component's own file first.
  hidden(props, "$levels", [own, ...(given.$levels ?? [given])]);
  return props;
}

// `onClicked`, `Keys$onPressed`, `Component$onCompleted`.
const HANDLER = /^(\w+\$)?on[A-Z_]/;

// What the object's own type keeps under a property's name, for the code
// that draws or runs it. A file may declare a property its type already
// has (`property real scale: 16667`, as the Observer's Frames page does for
// the length of its bars): then, as in Ljós, the file's is the one read,
// written, bound and animated by that name, and the type's own is kept
// apart, at what the type says it is, and the item is drawn by that.
const keptApart = new WeakMap<QObject, Record<string, Slot>>();
export function native(self: QObject, name: string): unknown {
  // What is not made by a type (a plain `{ x, y, scale }` given where an
  // item is taken) has only the one by that name.
  if (!self.$type?.shadowed?.[name]?.apart) return (self as unknown as Record<string, unknown>)[name];
  return nativeSlot(self, name).get();
}

// The slot of what the object's type keeps under `name`: the one the file's
// property by that name is kept apart from, when it declares one.
export function nativeSlot(self: QObject, name: string): Slot {
  const own = self.$type?.shadowed?.[name];
  if (!own?.apart) return slot(self, name) as Slot;
  let kept = keptApart.get(self);
  if (!kept) keptApart.set(self, (kept = {}));
  let made = kept[name];
  if (!made) {
    made = kept[name] = own.apart(self);
    const as = givenAs.get(self)?.[name];
    if (as) made.take(self.$props, as);
  }
  return made;
}

// A face gives the type's own `name` by a name of its own (Ljos.Ui's `fill`
// is Rectangle's `color`). A file that declares `name` has it for itself
// (a Badge's `color`, daisyUI's word for a semantic colour): what the file
// gave by the face's name is then the one kept apart's, taken the first
// time anything asks for it, as any slot takes what it was given.
const givenAs = new WeakMap<QObject, Record<string, string>>();
export function giveNative(self: QObject, name: string, as: string): void {
  let given = givenAs.get(self);
  if (!given) givenAs.set(self, (given = {}));
  given[name] = as;
}

// Whether a file declares `name` over its type's own: what is drawn of the
// type's own is then not what an animator of that name moves, which moves
// the file's.
export function declaredOver(self: QObject, name: string): boolean {
  return Boolean(self.$type?.shadowed?.[name]?.apart);
}

// The type of an object that declares properties and signals of its own:
// `Item { property int hours; signal ticked }`. One per declaration, however
// many objects are made from it.
const derivations = new WeakMap<QmlType, WeakMap<Declared, QmlType>>();
function derive(Type: QmlType, declared: Declared | readonly Declared[]): QmlType {
  if (isList(declared)) return declared.reduce(derive, Type);
  let derivedTypes = derivations.get(Type);
  if (!derivedTypes) derivations.set(Type, (derivedTypes = new WeakMap()));
  let Derived: QmlType | undefined = derivedTypes.get(declared);
  if (!Derived) {
    const { properties, readonly, signals } = declared;
    const names = Object.keys(properties ?? {});
    Derived = defineType(Type.typeName, Type, {
      properties,
      readonly: typeof readonly === "number" ? Object.fromEntries(names.map((name, at) => [name, ((readonly >>> at) & 1) === 1])) : readonly,
      signals,
    });
    if (Type.attached) Derived.attached = Type.attached;
    let shadowed = Type.shadowed;
    for (const name of names) {
      const own = Type.shadowed?.[name] ?? Type.slots[name];
      if (own) shadowed = { ...shadowed, [name]: own };
    }
    if (shadowed) Derived.shadowed = shadowed;
    derivedTypes.set(declared, Derived);
  }
  return Derived;
}

// Whether the QML declares `key` as a group (`property font face`).
function declaresGroup(declared: unknown, key: string): boolean {
  if (!declared) return false;
  if (isList(declared)) return declared.some((one) => declaresGroup(one, key));
  const properties = (declared as Declared).properties;
  return !!properties && Object.hasOwn(properties, key) && isGroup(properties[key]);
}

// Whether the QML declares `key` (`property Item made`), and not the type.
function declares(declared: Declared | readonly Declared[] | undefined, key: string): boolean {
  if (!declared) return false;
  if (isList(declared)) return declared.some((one) => declares(one, key));
  return !!declared.properties && Object.hasOwn(declared.properties, key);
}

// `property alias text: label.text`: the property is another object's.
// `Array.isArray`, of a list that is read only.
const isList = <T>(value: T | readonly T[]): value is readonly T[] => Array.isArray(value);

type Held = Record<string, unknown> | null | undefined;

// Whether `name` is one of the lists an object holds others in (`data`,
// `children`, `resources`): read only as a property, since what is in
// it is the object's to keep, and changed by adding and taking out.
type Holding = Dynamic & {
  $add(child: QObject): void;
  $hold?: (child: QObject) => void;
  $release?: (child: QObject) => void;
};
function isHeldList(object: Held, name: string): object is Holding {
  return isObject(object) && typeof object.$add === "function" && (name === "children" || object.$type.lists.includes(name));
}

// What an object's list is given through an alias. Qt 6.12: the objects
// declared for it are added to what is in it, and a list written or bound
// to it is the whole of it, in its order, what it no longer has being left
// without a parent. What already starts the list as written stays; from
// the first that differs on, what it has is taken out and the rest given
// again in order, as Qt clears and appends. An item joins by its `parent`,
// as one moved by a program does, and anything else by being added.
// `resources` holds without drawing (`$hold`), so an item given to it keeps
// the parent it has, and one taken out of it (`$release`) stays drawn by
// the item if it was.
function intoHeldList(object: Holding, name: string, value: unknown, declared: boolean): void {
  const hold = name === "resources" ? object.$hold?.bind(object) : undefined;
  const next = flatten(value, []);
  let kept = 0;
  if (!declared) {
    const before = untrack(() => [...((object[name] as readonly QObject[] | undefined) ?? [])]);
    while (kept < before.length && kept < next.length && before[kept] === next[kept]) kept++;
    for (const child of before.slice(kept)) {
      if (child.$node && !hold) (child as Dynamic).parent = null;
      else if (child.$node && object.$release) object.$release(child);
      else object.$remove?.(child);
    }
    // `resources` reads what it holds before what it has without holding
    // (a Timer given to `data`): one of those that starts the list is
    // held, in its place, so what is held after it reads after it.
    if (hold) for (const child of before.slice(0, kept)) hold(child);
  }
  for (const child of next.slice(kept)) {
    if (hold) hold(child);
    else if (child.$node) (child as Dynamic).parent = object;
    else object.$add(child);
  }
}

// Who writes a property that has no slot (an alias): a script, whose
// assignment ends its binding, or a state, which overrides the binding
// while it lasts ("override") and gives it back when it ends ("release"),
// as Qt 6.12 does.
type Writer = "script" | "override" | "release";
let writer: Writer = "script";
export function writtenBy<T>(by: Writer, write: () => T): T {
  const before = writer;
  writer = by;
  try {
    return write();
  } finally {
    writer = before;
  }
}

// The setters of aliases, so that an alias of an alias passes on who writes.
const aliasSetters = new WeakSet<(value: unknown) => void>();
const isAlias = (object: object, name: string): boolean => {
  const set = Object.getOwnPropertyDescriptor(object, name)?.set;
  return Boolean(set && aliasSetters.has(set));
};
// Whether what an alias is given is objects declared for an alias of it:
// added to what the list holds, as its own declared objects are (Qt 6.12).
let adding = false;
function asDeclared(write: () => void): void {
  adding = true;
  try {
    write();
  } finally {
    adding = false;
  }
}

function defineAlias(self: QObject, name: string, [target, ...path]: AliasPath): void {
  const last = path.at(-1) as string;
  const holder = (): Held => path.slice(0, -1).reduce<Held>((object, member) => object?.[member] as Held, target);
  // What the instance gives the alias is the target's once everything is
  // made. A binding read before that reads what was given, as in Qt, where
  // none is read until then.
  const given = path.length > 0 && name in self.$props;
  const [early, setEarly] = given ? counted(true, getOwner()) : [];
  // Whether the target holds the binding yet (`bind()`): from then on a read
  // is the target's at once, though the signal is told it is late only once
  // the flush runs, and the instance's own read of what its properties hold
  // (`props.$made`) comes after the binding but before that. An alias that
  // is assigned instead stays early until the flush, as nothing has reached
  // the target before it.
  let unbound = given;
  // An object declared for the alias (`thing: QtObject {}`) is made once, as
  // Qt makes it, wherever it is first read: early, by the target's binding,
  // or by a state that ends and gives the binding back.
  const declared = given && Boolean(self.$props.$made?.includes(name));
  // What the binding makes is made for the object it is assigned to, as a
  // binding of that object's own would be, whether read early or once all
  // is made: one made in no visual parent is declared in it, and answers to
  // its error boundary.
  const evaluate = (): unknown => {
    const object = holder();
    return object ? declaredIn(object as unknown as QObject, () => self.$props[name]) : self.$props[name];
  };
  let made: { value: unknown } | null = null;
  const give = declared ? () => (made ??= { value: evaluate() }).value : evaluate;
  // A binding like any other: one that cannot be evaluated yet is told of.
  const binding = given ? guarded(name, give) : null;
  // A script's write to the alias ends what was bound to it, as any
  // assignment ends a property's binding (Qt 6.12). A state's only holds it
  // off while the state lasts.
  let written = false;
  let overridden = false;
  const set = (value: unknown): void => {
    writable(self, name);
    const add = adding;
    adding = false;
    const object = holder();
    if (!path.length || !object) return;
    const by = writer;
    if (by === "script") written = true;
    else overridden = by === "override";
    const held = isHeldList(object, last);
    // Qt 6.12: a list with no binding (none given, one declared, or one a
    // script's write ended) keeps what the state gave it once the state
    // ends. Only a binding comes back.
    if (by === "release" && held && (!binding || written || declared)) return;
    // A state that ends gives the binding back: what it gives now, not
    // what it gave as the state began.
    if (by === "release" && binding && !written) {
      const now = untrack(binding);
      if (now !== undefined || !binding.failing) value = now;
    }
    // Only this alias is the state's: what the write runs (a handler
    // writing another alias) writes as a script does. An alias of an
    // alias is this alias, so the state's write goes on to it.
    const through = isAlias(object, last);
    writtenBy(through ? by : "script", () => {
      if (held) intoHeldList(object, last, value, add);
      else if (through && add) asDeclared(() => (object[last] = value));
      else object[last] = value;
    });
  };
  aliasSetters.add(set);
  Object.defineProperty(self, name, {
    get: path.length
      ? () => (early && early() && unbound ? binding!() : holder()?.[last])
      : // A Component is what it is from the start; an object, once made.
        () => (target.$type || !target.$track ? target : (target.$track(), null)),
    set,
    enumerable: true,
    configurable: true,
  });
  defineChange(self, name);
  if (!given) return;
  // What the instance binds to the alias is the target's binding.
  const key = path.join("$");
  const bind = (): boolean => {
    const aliased = target.$type && slot(target as unknown as QObject, key);
    if (!aliased) return false;
    unbound = false;
    setEarly!(false);
    aliased.bind(declared ? Object.create(self.$props, { [name]: { get: give, enumerable: true } }) : self.$props, name);
    return true;
  };
  // A declared object is the target's as the objects properties hold are
  // made, before the instance reads what it holds (`props.$made`): read
  // early, it would be made once here and again by the target's binding.
  let bound = false;
  if (declared) whenMade(() => (bound = bind()));
  whenComplete(() => {
    if (bound || bind()) return;
    setEarly!(false);
    // An alias of an alias, or of an object made later: assigned instead.
    // Assigned when what is bound changes, not whenever it is worked out.
    createRenderEffect(
      createMemo(following(binding!)),
      (value) =>
        settled(() => {
          const object = holder();
          // A binding that could not be evaluated has nothing to assign.
          if (written || overridden || !object || (value === undefined && binding!.failing)) return;
          if (isHeldList(object, last)) return intoHeldList(object, last, value, declared);
          // It is a binding all the same: a value the property cannot hold
          // leaves it what it held, and is told of.
          try {
            // Declared for an alias of an alias: added by the alias it names.
            if (declared && isAlias(object, last)) asDeclared(() => (object[last] = value));
            else object[last] = value;
          } catch (error) {
            if (!(error as { refused?: boolean }).refused) throw error;
            console.warn(`${name}: ${(error as Error).message.replace("Cannot", "Unable to")}`);
          }
        }),
    );
  });
}

// What an object says of the object one of its properties holds is that
// object's: a handler of its signal (`toolbar.onBackClicked: ...`), a binding
// of its property (`stack.initialItem: Home { }`). `name` is the path from
// `holder`, `key` the prop.
function through(holder: QObject, props: Props, key: string, name: string): void {
  const at = name.indexOf("$");
  const head = name.slice(0, at);
  // An alias of a group (`property alias sourceSize: image.sourceSize`):
  // what is said of it is said of the group, of the object that has it.
  const [aliased, ...path] = holder.$props?.$aliases?.[head] ?? [];
  if (path.length) return onto(aliased, props, key, [...path, name.slice(at + 1)].join("$"));
  onto(untrack(() => dynamic(holder)[head]), props, key, name.slice(at + 1));
}

// Whether `value` is an object a type made.
const isObject = (value: unknown): value is Dynamic => Boolean((value as Partial<QObject> | null | undefined)?.$type);

function onto(target: unknown, props: Props, key: string, rest: string): void {
  // A group is the object's own, and its type's to read.
  if (!isObject(target)) return;
  // What the object was made with, it has.
  const given = Object.getOwnPropertyDescriptor(props, key)!;
  const had = Object.getOwnPropertyDescriptor(target.$props, rest);
  // Unless a group bound whole since (`face: root.chosen` for an alias of
  // `label.font`) took it: then it is given again, and wins over that.
  if (had && had.get === given.get && had.value === given.value && !slot(target, rest)?.superseded) return;
  const handled = /^on([A-Z_])(\w*)$/.exec(rest);
  if (handled) {
    connect(target, handled[1]!.toLowerCase() + handled[2]!, (...args: unknown[]) => (props[key] as Handler | undefined)?.(...args));
    return;
  }
  const held = slot(target, rest);
  if (held) return held.bind(props, key);
  if (rest.includes("$")) return through(target, props, key, rest);
  // An alias: assigned.
  if (!(rest in target)) return;
  const binding = guarded(key, () => props[key]);
  createRenderEffect(following(binding), (value) =>
    settled(() => {
      // A binding that could not be evaluated has nothing to assign.
      if (value !== undefined || !binding.failing) target[rest] = value;
    }),
  );
}

// What type is being made now, while its setups run: a prerender
// writes it in an element's hydration key with the making's number,
// and hydration expects it of the same making, so that a page made
// differently is told apart where its elements are all `<div>`s.
// Held where the prerender's document reads it as it makes an
// element (`server/dom.js`), which is not in a page.
const MAKING_KIND = Symbol.for("ljos-web.making-kind");
let makingKind = "";
const kindNow = (kind: string): void => {
  makingKind = kind;
  (globalThis as Record<symbol, unknown>)[MAKING_KIND] = kind;
};

function create(Type: QmlType, props: Props): QObject {
  const outerWords = words;
  // What the instance was given where it is written, whichever files the
  // object is of: it is told of with what is written there.
  let use = props.$given;
  while (use?.$given) use = use.$given;
  if (props.$given) props = inherit(props, props.$given, (key) => Boolean(Type.groups[key]));
  if (props.$declare) Type = derive(Type, props.$declare);
  const self = props.$self ?? $object();
  const outerKind = makingKind;
  const holder = declaring;
  declaring = null;
  const madeApart = heldNow;
  heldNow = false;
  // One a layer's typed binding constructs itself is the layer's, as what it
  // has `instantiate` make is (`madeApart`); what it makes in turn is its own.
  const apart = makerHere();
  const outerMaker = maker;
  if (apart) maker = null;
  if (fresh || (props.$is && outerWords)) {
    fresh = false;
    words = { of: self, up: partOf(outerWords) };
    const children = use && Object.getOwnPropertyDescriptor(use, "children")?.get;
    if (children) Object.defineProperty(use, "children", { get: () => speaking(outerWords, children) });
  }
  hidden(self, "$words", words);
  const ours = props.$made ? placeIn(words) : null;
  const theirs = use && ours && words !== outerWords ? placeIn(outerWords) : ours;
  kindNow(Type.typeName ?? "");
  try {
    const made = (): QObject => complete(() => {
      Object.setPrototypeOf(self, Type.proto);
      hidden(self, "$type", Type);
      hidden(self, "$props", props);
      hidden(self, "$owner", getOwner());
      hidden(self, "$parent", madeApart ? null : parent);
      if (holder && !parent) hidden(self, "$declaredIn", holder);
      else if (madeApart && parent) hidden(self, "$declaredIn", parent);
      // What is made later inside an object bounded (a Repeater's delegate, a
      // Loader's item) is bounded as it is.
      // One a property holds, made in no visual parent, is bounded as the
      // object that holds it.
      const boundary = fault ?? parent?.$fault ?? holder?.$fault;
      if (boundary) hidden(self, "$fault", boundary);
      // A root that may be reloaded knows what was made in what, so that a
      // reload can tell which object of the new tree is which of the old.
      const born = parent ? parent.$born : making;
      if (born) record(self, born, props);
      hidden(self, "$slots", Object.create(null));
      hidden(self, "$groups", Object.create(null));
      hidden(self, "$signals", Object.create(null));
      // `function tick() { }`: what the object's QML declares it can do.
      if (props.$functions) {
        for (const [name, declared] of Object.entries(props.$functions)) hidden(self, name, declared);
      }
      for (const type of Type.chain) type.spec.setup?.(self, props);
      if (props.$aliases) {
        for (const [name, path] of Object.entries(props.$aliases)) defineAlias(self, name, path);
      }
      // `toolbar.onBackClicked`, `stack.initialItem`: said of the object a
      // property holds, and done before that object's own work on completion.
      for (const key of Object.keys(props)) {
        const at = key.indexOf("$");
        if (at > 0 && key[0]! >= "a" && key[0]! <= "z" && !(key in Type.slots)) whenComplete(() => through(self, props, key, key));
      }
      if (Type.adopt) {
        const listed = Type.lists.filter((name) => name in props);
        if (listed.length) Type.adopt(self, withLists(props, listed, Type.held));
        else if ("children" in props) Type.adopt(self, props);
      }
      for (const key of Object.keys(props)) {
        // `onWidthChanged`: a handler of a property's changes, not of a signal.
        const property = /^on([A-Z]\w*)Changed$/.exec(key)?.[1];
        if (!property) continue;
        const name = property[0]!.toLowerCase() + property.slice(1);
        const changed = () => dynamic(self)[`${name}Changed`] as ChangeSignal;
        if (name in Type.slots) changed().watch((value, firsts) => first(self, name, key, value, firsts));
        else if (props.$aliases?.[name] || computed(self, name)) changed().watch();
      }
      // `Keys.onPressed`, `Layout.fillWidth`: the attached object is what does
      // something about them, so it has to exist.
      if (props.$attach) {
        whenComplete(() => {
          for (const type of props.$attach!) type.attached?.(self);
        });
      }
      const completed = props.Component$onCompleted;
      if (completed) completions!.push(() => heard(() => untrack(completed), undefined, self));
      // An object a property holds is made with the rest, whoever reads it:
      // a state entered from the start may change what is in it.
      if (props.$made) {
        const owner = getOwner();
        holding!.push(() =>
          runWithOwner(owner, () => {
            for (const name of props.$made!) {
              const place = use && name in use ? theirs : ours;
              const before = place?.own!.length;
              speaking(place, () => untrack(() => dynamic(self)[name]));
              // Told of the last first.
              place?.own!.unshift(...place.own!.splice(before!));
            }
          }),
        );
      }
      const destruction = props.Component$onDestruction;
      if (destruction) {
        // Told once: when `destroy()` ends the object, or what owns it ends.
        const tell = () => {
          if (self.$gone) return;
          hidden(self, "$gone", true);
          heard(() => untrack(destruction), undefined, self);
        };
        hidden(self, "$destruction", tell);
        onCleanup(tell);
        whenGoing(self, tell);
      }
      // Whoever read the object before it existed reads it again.
      if (props.$self) self.$touch(next);
      return self;
    });
    return apart ? runWithOwner(apart, () => untrack(made)) : made();
  } finally {
    kindNow(outerKind);
    declaring = holder;
    heldNow = madeApart;
    maker = outerMaker;
    words = outerWords;
  }
}

// What a reloadable root has made, in the order it was made, under what it
// was made in: what goes is taken out, so a view scrolled a long way holds
// only the delegates it shows.
let making: QObject[] | null = null;
// What each was declared with, as a reload compares it. Kept apart from the
// object, where any name may be one its type or the app already has.
export const asWritten = new WeakMap<QObject, Map<string, { value: object; copy: Copy }>>();
function record(self: QObject, born: QObject[], props: Props): void {
  hidden(self, "$born", []);
  const declared = untrack(() => copies(props));
  if (declared) asWritten.set(self, declared);
  born.push(self);
  if (getOwner()) onCleanup(() => born.splice(born.indexOf(self) >>> 0, 1));
}

// A list or an object of plain data as it was written. Each build makes one
// anew and the app may change it in place, so what a reload compares is the
// copy taken as the object is recorded, before the app's code has it.
export class Copy {
  readonly kind: object | null;
  readonly keys: PropertyKey[];
  readonly values: unknown[];
  readonly height: number;
  constructor(kind: object | null, keys: PropertyKey[], values: unknown[]) {
    this.kind = kind;
    this.keys = keys;
    this.values = values;
    let height = 0;
    for (const value of values) if (value instanceof Copy && value.height >= height) height = value.height + 1;
    this.height = height;
  }
}

// How deep a value is copied. One that is deeper, or that holds itself, is
// only itself, whole.
const DEEPEST = 256;

// What is not plain data is itself: a function, an instance, an object with
// something computed in it, which is not run to be copied.
function copied(value: unknown, seen: Map<object, unknown>, depth = 0): unknown {
  if (typeof value !== "object" || value === null) return value;
  if (seen.has(value)) {
    const known = seen.get(value);
    if (known === null) throw new RangeError("it holds itself");
    return known;
  }
  const kind: object | null = Object.getPrototypeOf(value);
  if (Array.isArray(value) ? kind !== Array.prototype : kind !== null && kind !== Object.prototype) return value;
  if (depth >= DEEPEST) throw new RangeError("it is too deep");
  const keys = Reflect.ownKeys(value);
  const parts: unknown[] = [];
  for (const key of keys) {
    const part = Object.getOwnPropertyDescriptor(value, key)!;
    if (part.get || part.set) {
      seen.set(value, value);
      return value;
    }
    parts.push(part.value);
  }
  seen.set(value, null);
  const copy = new Copy(kind, keys, parts.map((part) => copied(part, seen, depth + 1)));
  if (copy.height >= DEEPEST) throw new RangeError("it is too deep");
  seen.set(value, copy);
  return copy;
}

function copies(props: Props): Map<string, { value: object; copy: Copy }> | undefined {
  let all: Map<string, { value: object; copy: Copy }> | undefined;
  for (const key of Object.keys(props)) {
    if (key[0] === "$" || key === "children") continue;
    const value: unknown = Object.getOwnPropertyDescriptor(props, key)?.value;
    if (typeof value !== "object" || value === null) continue;
    try {
      const copy = copied(value, new Map());
      if (copy instanceof Copy) (all ??= new Map()).set(key, { value, copy });
    } catch {
      // With no copy it is compared as itself.
    }
  }
  return all;
}

// The objects declared inside one, created now: its `children` prop,
// flattened. With `item`, they are created as its children.
export function contents(props: Props, item?: QObject | null): QObject[] {
  const made = untrack(() => (item ? inside(item, () => flatten(props.children, [])) : flatten(props.children, [])));
  return made;
}

// `props` whose children are first what its lists hold, then what is
// declared in it: read as the type's `adopt` reads them, not before. A
// list both levels of a component give (`resources:` in its file and in
// its instance) holds what each does, the file's first, each made once.
// `$list(name)` is what one list held, once the children are read.
function withLists(props: Props, listed: readonly string[], held: readonly string[]): Props {
  const levels = (props.$levels as readonly Props[] | undefined) ?? [props];
  const made = new Map<string, QObject[]>();
  const list = (name: string): QObject[] => {
    let objects = made.get(name);
    if (!objects) {
      const read = () => flatten(levels.filter((level) => Object.hasOwn(level, name)).map((level) => level[name]), []);
      made.set(name, (objects = held.includes(name) ? heldApart(read) : read()));
    }
    return objects;
  };
  return Object.create(props, {
    children: { get: () => [...listed.map(list), props.children] },
    $list: { value: (name: string) => made.get(name) ?? [] },
  }) as Props;
}

// A component puts its instance's children among its own
// (`{$props.children}`), which Solid hands over as a function.
function flatten(made: unknown, into: QObject[]): QObject[] {
  if (made == null) return into;
  if (Array.isArray(made)) for (const child of made) flatten(child, into);
  else if (typeof made === "function" && !(made as { $component?: unknown }).$component && !(made as { proto?: unknown }).proto) flatten((made as () => unknown)(), into);
  else into.push(made as QObject);
  return into;
}

// Every index, holes too: `every` skips a hole, and `Array(1)` is not `[42]`.
function sameItems(value: unknown, last: unknown): boolean {
  if (!Array.isArray(value) || !Array.isArray(last) || value.length !== last.length) return false;
  for (let index = 0; index < value.length; index++) if (!Object.is(value[index], last[index])) return false;
  return true;
}

// Whether the type computes `name` afresh at each read and says when it
// changes (`children`): no slot holds it, not even one a type deriving from
// it declares under the same name.
const computed = (self: QObject, name: string): boolean =>
  !self.$type?.slots[name] && Boolean(self.$type?.chain.some((type) => type.spec.changes?.includes(name)));

// What a computed list is read as again is a new array, though it holds the
// same objects: a Timer made in an item is none of its children.
const alike = (value: unknown, last: unknown): boolean => Object.is(value, last) || sameItems(value, last);

// Runs `handler` when the property changes from what it is now, or from what
// it is once the objects being created all are. What it returns tells of a
// change the flush has made and not told yet, now: for one who stops
// listening in that flush, because of that change, and was still to hear it.
// `connect` comes here only for a property with no signal of its own.
export function onChange(self: QObject, name: string, handler: Handler, first?: First): () => void {
  const owner = getOwner();
  // `fontChanged`: a group is the one object whatever is in it, and changes
  // when anything in it does.
  const members = self.$type?.groups[name];
  const read = members
    ? () => members.map((member) => (dynamic(self)[name] as Record<string, unknown>)[member])
    : () => dynamic(self)[name];
  const same = members
    ? (value: unknown, last: unknown) => (value as unknown[]).every((member, index) => Object.is(member, (last as unknown[])[index]))
    : computed(self, name)
      ? alike
      : Object.is;
  let settle = () => {};
  const watch = (firsts?: Works) => {
    let last = untrack(read);
    let fresh = true;
    first?.(last, firsts);
    settle = () => {
      const value = untrack(read);
      if (same(value, last) || sameItems(value, last)) return;
      last = value;
      after(() => heard(handler, undefined, self));
    };
    runWithOwner(owner, () =>
      createEffect(
        read,
        (value) => {
          // Reading it again is not a change: what it was computed from may
          // have changed and left it as it was. The effect's first read is
          // the second of all, after `last`, with nothing changed between
          // unless the objects being made changed it; a list (`children`)
          // is a new array each read, and the same items in it are no change.
          const unchanged = same(value, last) || (fresh && sameItems(value, last));
          fresh = false;
          // The next change is from this array, not from the one read before.
          last = value;
          if (unchanged) return;
          after(() => heard(handler, undefined, self));
        },
      ),
    );
  };
  if (watches) watches.push(watch);
  else watch();
  return () => settle();
}

// What an object is given as it is made is a change to whoever heard of the
// property already: the handlers of the component it is made from, not one
// written next to the value. A binding is evaluated when all of them hear.
// Qt tells of every step from the default to the value; this of the last.
function first(self: QObject, name: string, key: string, value: unknown, firsts: Works | undefined): void {
  const levels = self.$props.$levels ?? [self.$props];
  const top = levels.findLastIndex((level) => Object.hasOwn(level, name));
  if (top < 0) return;
  const given = Object.getOwnPropertyDescriptor(levels[top]!, name)!;
  // An object declared for the property (`footer: ToolBar {}`) is there as a
  // value is, and no binding.
  const bound = given.get && !levels[top]!.$made?.includes(name);
  const initial = slot(self, name)!.initial;
  let before = isDerived(initial) ? untrack(() => derive$(initial, self)) : initial;
  levels.forEach((level, index) => {
    const descriptor = Object.getOwnPropertyDescriptor(level, name);
    if (descriptor && !descriptor.get) before = descriptor.value;
    const handler = (Object.hasOwn(level, key) ? level[key] : null) as (() => unknown) | null;
    if (!handler || (!bound && top <= index)) return;
    if (Object.is(given.get ? value : given.value, before)) return;
    const run = () => heard(handler, undefined, self);
    if (firsts) firsts.push(run);
    else soon(run);
  });
}

// `target.onSignal` from outside the object: a signal it emits, or the change
// of one of its properties (`widthChanged`). What it returns is `onChange`'s:
// a signal is the signal's to tell, to whoever is connected when it is
// emitted, so there is nothing here for it to settle; a computed list's
// change is the listener's own, and is. `signalled` is what settles
// nothing, so a listener can tell the two apart.
export const signalled = (): void => {};

// The signal `name` of `target`. One whose name is a property's too (a
// Popup's `opened`, a MouseArea's `pressed`) is kept apart from it, as
// `$name`.
export function signalOf(target: QObject, name: string): Signal | undefined {
  const object = dynamic(target);
  for (const emitted of [object[name], object[`$${name}`]] as (Partial<Signal> | null | undefined)[]) {
    if (typeof emitted?.connect === "function" && typeof emitted.disconnect === "function") return emitted as Signal;
  }
  return undefined;
}

export function connect(target: QObject, name: string, listener: Handler): () => void {
  const property = /^(\w+)Changed$/.exec(name)?.[1];
  // A list the type computes (`children`) has a change signal, which it
  // emits once the flush has settled: by then a listener that stopped
  // listening in the flush would not hear it. Heard as its own change, it
  // can be told it as it stops.
  if (property && computed(target, property)) return onChange(target, property, listener);
  const emitted = signalOf(target, name);
  if (emitted) {
    emitted.connect(listener);
    onCleanup(() => emitted.disconnect(listener));
    return signalled;
  }
  if (property && property in target) return onChange(target, property, listener);
  return signalled;
}

function attach(name: string, Attached: QmlType, self: QObject | null | undefined): QObject | undefined {
  if (!self?.$props) return undefined;
  if (!self.$attached) hidden(self, "$attached", Object.create(null));
  const all = self.$attached!;
  if (all[name]) return all[name];
  // The object's `ListView$onAdd` is the attached object's `onAdd`.
  const prefix = `${name}$`;
  const props: Props = {};
  for (const key of Object.keys(self.$props)) {
    if (!key.startsWith(prefix)) continue;
    Object.defineProperty(props, key.slice(prefix.length), Object.getOwnPropertyDescriptor(self.$props, key)!);
  }
  hidden(props, "$attachee", self);
  // It is the object's before it is made: what it tells of once it is, as
  // `Layout.onRowChanged` of a `Layout.row` that is bound, may ask for it.
  hidden(props, "$self", (all[name] = $object()));
  runWithOwner(self.$owner, () => untrack(() => Attached(props)));
  return all[name];
}

// `onGo: NumberAnimation { }`: the handler that starts what `make` makes, an
// animation or a list of them. They are made once, with the object whose
// handler it is (its `$attach`), and are among nobody's children. A signal
// that comes before that, as a Loader's `loaded` does, has them made then.
// They end with that object, not with the binding that makes it: a layer's
// may leave the object to the property it is over (`madeApart`). A use of a
// block of a live shell has no owner of its own but the block's, which stays
// (Ljos/Blocks/held.js): there they end with what makes the use.
export function $starts(self: QObject, make: () => unknown): (() => void) & Pick<QmlType, "attached"> {
  type Startable = { start(): void };
  const owner = getOwner();
  let made: Startable[] | undefined;
  // Known before they are told that they are complete: a handler of that
  // may give the signal.
  const animations = () => {
    if (!made) {
      const making = () => inside(null, () => declaredIn(self, () => (made = [make()].flat() as Startable[])));
      runWithOwner(Object.hasOwn(self, "$owner") ? self.$owner : owner, () => untrack(() => complete(making, "apart")));
    }
    return made!;
  };
  return Object.assign(
    () => {
      for (const animation of animations()) animation.start();
    },
    { attached: () => void animations() },
  );
}

// What a `Component` is at run time: a function from what its object is
// given (a delegate's `index` and roles) to the object.
// A `Component`: what makes an object, and what QML asks of one.
export interface Component {
  (props?: Props): QObject | null;
  $component: true;
  status: number;
  progress: number;
  errorString(): string;
  statusChanged: Signal;
  progressChanged: Signal;
  createObject(item?: QObject | null, properties?: Record<string, unknown> | null): QObject | null;
  $file?: File;
}

// What a QML file's module exports: its root's type.
export type File = (props?: Props) => QObject | null;

// What `createObject` is given: a value refused there is told of as the
// object not being made, not as the property's own refusal.
const initially = new WeakSet<Props>();

export function $component(file: File): Component {
  const make = file as Component;
  make.$component = true;
  // `Component.Ready`: it was compiled before the program ran, so there is
  // nothing to wait for and nothing to tell of.
  make.status = 1;
  make.progress = 1;
  make.errorString = () => "";
  make.statusChanged = make.progressChanged = silent;
  make.createObject = (item, properties) => {
    // What it is given it has before it is complete: a Behavior on one of
    // them starts from there, and animates nothing to get there.
    // One it refuses is not made, and says so, as `createObject` fails in
    // Qt: `Could not set initial property n`.
    const given = (data?: Props) => {
      const object = make(data) as Dynamic;
      for (const [name, value] of Object.entries(properties ?? {})) {
        if (!(name in object)) continue;
        try {
          if (isReadOnly(object, name)) initialize(object, name, value);
          else object[name] = value;
        } catch (error) {
          if ((error as { refused?: boolean } | null)?.refused) throw Object.assign(error as object, { initial: name });
          throw error;
        }
      }
      return object;
    };
    const data: Props = { ...properties };
    initially.add(data);
    let made: Instantiated;
    // What a binding asks for is made where the call says, not declared in
    // the property the binding is given to (an alias's target, #149).
    try {
      made = declaredIn(null, () => instantiate(given, data, item));
    } catch (error) {
      const initial = (error as { initial?: string } | null)?.initial;
      if (initial === undefined) throw error;
      console.warn(`Could not set initial property ${initial}`);
      return null;
    }
    const { object, dispose } = made;
    hidden(object as QObject, "$dispose", dispose);
    item?.$add?.(object as QObject);
    // The parent has heard of its new child (`onChildrenChanged`) when the
    // call returns, as when a `parent` is assigned; one made by a binding,
    // when the binding is read (`settledOwed`).
    if (item?.$add) {
      if (deep === 0) settle();
      else owed = true;
    }
    return object;
  };
  return make;
}

// A signal nothing ever emits.
const silent: Signal = Object.assign(() => {}, { now() {}, connect() {}, disconnect() {} });

// A QML file as a `Component`: what `Qt.createComponent("Block.qml")` and
// `source: "Block.qml"` are, the compiler having imported the file. `File` is
// what the file's module exports.
// What it makes finds names in `context`, the one of the object that named
// the file, when the compiler gives one.
const files = new WeakMap<File, WeakMap<object, Component>>();
const nowhere = {};
export function $file(File: File, context?: Context | null): Component {
  let made = files.get(File);
  if (!made) files.set(File, (made = new WeakMap()));
  let component = made.get(context ?? nowhere);
  if (!component) {
    const make = context ? (properties?: Props) => File(within(properties, context)) : (properties?: Props) => File(properties);
    made.set(context ?? nowhere, (component = $component(make)));
    // Whose file it is, for what says where a fault in it is.
    component.$file = File;
  }
  return component;
}

// What a component is given, and the context it is made in.
function within(properties: Props | undefined, context: Context): Props {
  const props: Props = { $context: context };
  if (properties && initially.has(properties)) initially.add(props);
  for (const key of Object.keys(properties ?? {})) {
    if (key !== "$context") Object.defineProperty(props, key, Object.getOwnPropertyDescriptor(properties!, key)!);
  }
  return props;
}

// A path that is only known when the program runs, looked up among the files
// the compiler found it could name: `table` has, for each path from the
// directory of the module at `base`, a function that gives what the file
// exports. The result is `find(path, required)`: the file's component, and
// for a path that names none of them the path as it is, or with `required`
// (`Qt.createComponent`) a component that says so. `context` as for `$file`.
export function $files(
  table: Readonly<Record<string, () => File>>,
  base: string | URL,
): (path: unknown, required?: boolean, context?: Context | null) => unknown {
  const directory = new URL(".", base).href;
  return (path, required, context) => {
    // A component already: a path the compiler knew.
    if (typeof path !== "string") return path;
    let key = path.startsWith(directory) ? path.slice(directory.length) : path;
    while (key.startsWith("./")) key = key.slice(2);
    if (Object.hasOwn(table, key)) return $file(table[key]!(), context);
    return required ? missing($url(path, base)) : path;
  };
}

// `Component.Error`: what Qt makes of a file that is not there.
function missing(url: string): Component {
  return failed(`${url}: No such file or directory\n`);
}

// And of anything else it can make no component of, which is what `said`
// tells.
export function failed(said: string): Component {
  const component = $component(() => null);
  component.status = 3;
  component.progress = 0;
  component.errorString = () => said;
  component.createObject = () => {
    console.warn(`QQmlComponent: Component is not ready: ${said.trimEnd()}`);
    return null;
  };
  return component;
}

// QML finds a name by walking contexts: a component's own, then the one of
// whatever made it. The compiler does the first part; where a project uses
// an id of another component, the rest is done here. A context is a
// component's ids and its root, and the context it was made in.
export interface Context {
  readonly outer: Context | null | undefined;
  readonly root: object;
  readonly ids: (() => Record<string, unknown>) | undefined;
}

export function $context(outer: Context | null | undefined, root: object, ids?: () => Record<string, unknown>): Context {
  return { outer, root, ids };
}

// What `name` is to an object made in `context`: an id or a property of the
// root of the nearest component around it that has one, or something the
// program was given for every context.
export function $lookup(context: Context, name: string): unknown {
  for (let around = context.outer; around; around = around.outer) {
    const ids = around.ids?.();
    if (ids && name in ids) return ids[name];
    if (name in around.root) return (around.root as Record<string, unknown>)[name];
  }
  return globals[name];
}

// What every context has: the context properties a host sets.
export const globals: Record<string, unknown> = Object.create(null);

// What there is one of for the page is under the root that is never ended, and
// in no component, whichever is being made as it is first asked for: that one's
// end is not its own. The first to ask may be an effect's callback (a
// Behavior's animation reading `Motion.moveSmall` as a Switch is first
// toggled), where a root under no owner at all is refused.
export const ofPage = <T>(make: () => T): T => runWithOwner(PARKED, () => createRoot(() => untrack(() => speaking(null, make))));

// `pragma Singleton`: the one object of a file, made the first time anything
// asks for it and kept for as long as the page. It is nobody's child, and
// nothing that ends takes it along. `keys` are the enums the file declares.
export function $singleton<K extends object>(Component: (props: Props) => unknown, keys: K, name?: string): (() => QObject) & K {
  let object: QObject | undefined;
  const get = () => {
    if (object) return object;
    // There before it is filled in: what is in the file may name it.
    const filled = (object = $object());
    ofPage(() => complete(() => inside(null, () => Component({ $self: filled }))));
    if (name) {
      singletons.set(name, object);
      for (const listener of watchers) listener(name, object);
    }
    return object;
  };
  return Object.assign(get, keys);
}

// A singleton of QML as its module has it: compiled QML that imports a
// module reads `Spacing.md`, as it does a singleton the runtime has,
// where the file it is in is read through its getter (`Spacing().md`).
// The one object, made the first time anything of it is asked for, and
// the same one the file's getter gives; the file's enums are its own.
export function $shared(get: (() => QObject) & object): QObject {
  const enumed = (key: PropertyKey) => Object.prototype.propertyIsEnumerable.call(get, key);
  const target = (key: PropertyKey): object => (enumed(key) ? get : get());
  return new Proxy(Object.create(null) as QObject, {
    get: (_, key) => Reflect.get(target(key), key),
    set: (_, key, value) => Reflect.set(target(key), key, value),
    has: (_, key) => enumed(key) || key in get(),
    ownKeys: () => [...new Set([...Object.keys(get), ...Reflect.ownKeys(get())])],
    getOwnPropertyDescriptor: (_, key) => {
      const found = Reflect.getOwnPropertyDescriptor(target(key), key);
      return found && { ...found, configurable: true };
    },
  });
}

// The singletons whose module names them (`Ljos.Design.Colors`), once made:
// what a page reaches from outside its QML. A file that is loaded again
// makes its singleton again, and is told again.
const singletons = new Map<string, QObject>();
const watchers = new Set<(name: string, object: QObject) => void>();
// Tells `listener(name, object)` of each made so far and each made later.
export function watchSingletons(listener: (name: string, object: QObject) => void): () => boolean {
  watchers.add(listener);
  for (const [name, object] of singletons) listener(name, object);
  return () => watchers.delete(listener);
}

// `source: path`, where the path is not known until the program runs: taken
// from the file it is written in, as a literal is when it is compiled. What
// the compiler keeps as it is written is kept so here too: a path from the
// root (`/pictures/a.png`, a `//host` one) or a part of no file (`#Cube`)
// names no place beside the file. Resolved against the module's own address,
// a path from the root would name the root of wherever the module was read
// from: a prerender reads it from a file (`file:///pictures/a.png`, which no
// page served over HTTP may load), the page from its site.
export function $url<T>(value: T, base?: string | URL): T | string {
  if (typeof value !== "string" || value === "" || value.startsWith("/") || value.startsWith("#")) return value;
  try {
    return new URL(value, base).href;
  } catch {
    return value;
  }
}

// A type of Qt's that this runtime does not have yet. It is there to be
// named, since a style of Qt's names every control there is, and says what
// it is when something is made of it or read off it. One that is QML of
// Qt's own is absent where that module of Qt's is not `installed`: the build
// reads such a type out of Qt.
export function absent(module: string, name: string, installed = true): () => never {
  const fail = (): never => {
    throw new Error(
      installed ? `${module}: ${name} is not in ljos-web yet` : `${module}: ${name} is QML of Qt's own, and Qt's ${module} is not installed here`,
    );
  };
  fail.typeName = name;
  return new Proxy(fail, {
    // What is asked of any function, and what the runtime asks of any value
    // to learn what it is, is answered as a function answers.
    get: (target, key) =>
      typeof key === "symbol" || key in Function.prototype || key === "then" || key[0] === "$" ? (Reflect.get(target, key) as unknown) : fail(),
  });
}

// Which of the modules a module of Qt's can be the build chose: for
// `QtQuick.Controls` the style, `QtQuick.Controls.Material`. The build says.
export const chosen = new Map<string, string>();

// `qrc:/…`: a file Qt keeps inside a program or one of its plugins, as the
// pictures of a style of Qt Quick Controls are. A build says which there are
// and where the browser has them; `located` is what a type loads a source by.
export const resources = new Map<string, string>();

// What a module that names one says: the file `address` is, is at `url`.
export function $resource(address: string, url: string): void {
  resources.set(address, url);
}

// `file:pictures/one.png`, which does not say from where: a file beside the
// program as it runs, in the directory it was started in. A program that
// names one has put it there itself, downloaded or written, and what stands
// in for that part of it says where the files of `directory` are instead.
const places: [directory: string, url: string][] = [];
export function beside(directory: string, url: string | URL): void {
  const whole = (name: string) => (name.endsWith("/") ? name : `${name}/`);
  places.push([whole(directory.replace(/^file:/, "")), whole(String(url))]);
  // The directory furthest in is the one a file is of.
  places.sort(([one], [other]) => other.length - one.length);
}

export function located(url: string): string {
  if (/^(qrc)?:\//.test(url)) return resources.get(url.replace(/^(qrc)?:\/+/, "qrc:/")) ?? url;
  const path = /^file:(?!\/)(.*)$/s.exec(url)?.[1];
  const place = path === undefined ? undefined : places.find(([directory]) => path.startsWith(directory));
  return place ? place[1] + (path as string).slice(place[0].length) : url;
}

// What a scene still waits for, a file being read or a picture decoded, is
// not on the page yet. `busy()` is how many of those there are, for a host
// that wants the scene as it will be: what takes a picture of it.
let awaiting = 0;
export const busy = (): number => awaiting;

export function awaited<T>(promise: Promise<T>): Promise<T> {
  awaiting++;
  const over = () => void awaiting--;
  promise.then(over, over);
  return promise;
}

// Whether what is being made was asked for while the page runs, not written
// in the tree: a delegate, a loaded item, what `createObject` makes.
let instantiating = 0;
export const madeOnDemand = (): boolean => instantiating > 0;

// Creates a component's object apart from the tree that asked for it: a
// delegate, a loaded item. `dispose` destroys it; so does the end of `owner`.
export interface Instantiated {
  object: QObject | null;
  dispose: () => void;
}

// Who owns the objects being made, in place of the current owner, and the
// owner it stands in for: set while a layer's typed binding is evaluated
// (`madeApart`). Only what the evaluation makes itself: a computation it starts
// on the way owns what it makes as before.
let maker: Owner | null = null;
let makerFor: Owner | null = null;

// The maker, for what is made where this is called; null where nothing is
// evaluated, or deeper down. Solid's development build puts an owner of each
// component's between (`observedComponent`), which its production build, where
// `createComponent` is the call itself, has not: those are looked past.
function makerHere(): Owner | null {
  let owner = getOwner();
  if (DEV) while (owner !== makerFor && (owner as { _component?: unknown } | null)?._component) owner = owner!._parent;
  return owner === makerFor ? maker : null;
}

// Runs `compute` with what it makes owned by a root of its own, not by the
// computation it runs in: given back with what it gave.
function madeApart<T>(compute: () => T): { value: T; end: () => void } {
  const [owner, end] = runWithOwner(null, () => createRoot((end) => [getOwner(), end] as const));
  const [before, beforeFor] = [maker, makerFor];
  [maker, makerFor] = [owner, getOwner()];
  try {
    return { value: compute(), end };
  } catch (error) {
    end();
    throw error;
  } finally {
    [maker, makerFor] = [before, beforeFor];
  }
}

export function instantiate(
  component: (data?: Props) => QObject | null,
  data?: Props,
  item?: QObject | null,
  // Whose it is, and so what it goes with: the item's it is made in, unless
  // told. With `null` it is no one's.
  by?: QObject | null,
): Instantiated {
  // What a layer's typed binding makes is its own even with a parent (`item`),
  // which is still where it is shown: the layer ends it once nothing holds it,
  // and then it is no longer in that parent, as one `destroy()` ends is not.
  const layer = by === undefined ? makerHere() : null;
  const under = by !== undefined ? (by?.$owner ?? null) : (layer ?? item?.$owner ?? getOwner());
  // What the object makes as it is made is its own, not the maker's.
  const before = maker;
  maker = null;
  try {
    const made = speaking((by ?? item)?.$words ?? null, () => instantiateUnder(component, data, item, under));
    const object = made.object;
    if (layer && item && object)
      runWithOwner(layer, () =>
        onCleanup(() => {
          if (object.$destroyed) return;
          ((dynamic(object).parent as QObject | null | undefined) ?? object.$parent)?.$remove?.(object);
        }),
      );
    return made;
  } finally {
    maker = before;
  }
}

function instantiateUnder(component: (data?: Props) => QObject | null, data: Props | undefined, item: QObject | null | undefined, owner: Owner | null): Instantiated {
  return runWithOwner(owner, () =>
    createRoot((dispose) => {
      try {
        instantiating++;
        let object: QObject | null;
        const outer = fresh;
        fresh = true;
        try {
          object = untrack(() => complete(() => inside(item ?? null, () => component(data)), "apart"));
        } finally {
          instantiating--;
          fresh = outer;
        }
        // A view's row is what a reload knows its delegate by.
        if (object?.$born && typeof data?.$index === "number") hidden(object, "$row", data.$index);
        return { object, dispose: () => endTold(object, dispose) };
      } catch (error) {
        // What was made before it threw has no one else to end it.
        dispose();
        throw error;
      }
    }),
  );
}

// The roots in the page that a reload may carry state across, and whether
// a root is one unless `mount` is told: in a dev server, once a compiled
// file has said it can be reloaded (`$hot`).
// What a page's root is made from: a component's module, and the theme the
// build found for it.
export type Mountable = ((props: Props) => QObject) & { $theme?: { apply(): void } };

export interface Root {
  object: QObject;
  dispose: () => void;
  within: <T>(act: () => T) => T;
}

// A root `reload` may give a new component.
export interface Mounted {
  object: QObject;
  Component: Mountable;
  element: Element;
  props: Props;
  options: MountOptions;
  root: Root;
  dispose: () => void;
}

export const mounted = new Set<Mounted>();
let hot = false;
export const $hot = (): void => void (hot = true);

// A component's object, apart from the page: `reload.js` makes the new root
// with it before the old one goes.
export function made(Component: Mountable, props: Props, reloadable?: boolean): Root {
  // The theme the build found for the entry, or none: the page's theme is
  // the last mounted entry's.
  Component?.$theme?.apply();
  return createRoot((dispose) => {
    const outer = making;
    making = reloadable ? [] : null;
    fresh = true;
    try {
      const declared = untrack(() => complete(() => Component(props)));
      // A shell whose root is a held block shows the block, not the note of
      // where it is placed.
      const object = declared?.$block ?? declared;
      // What is done with the object once it is in the page (a Window
      // told where it is, the keyboard given back) is the root's too.
      const owner = getOwner();
      return { object, dispose: () => endTold(declared, dispose), within: <T>(act: () => T) => runWithOwner(owner, act) };
    } catch (error) {
      dispose();
      throw error;
    } finally {
      making = outer;
      fresh = false;
    }
  });
}

// Puts a component's object in the page. A Window is told what it was put
// in and with what `options`: it fills the element, or with
// `{ fill: false }` gives it the size its QML says. Any other root keeps the
// size its QML says unless `{ fill: true }` lays it out at the element's,
// following the element from then on. With
// `{ reloadable: true }` (the default in a dev server) `reload` can give it
// a new component and keep its state.
export function mount(Component: Mountable, element: Element, props: Props = {}, options: MountOptions = {}): Root | Mounted {
  // A plain mount makes its own: nothing it asks for is a page's still
  // being hydrated (`hydrate`).
  if (mounting === undefined && taking.length > 0) return mountAs(null, () => mount(Component, element, props, options));
  hosts.add(element);
  const reloadable = options.reloadable ?? hot;
  let root!: Root;
  asMaking(() => {
    root = made(Component, props, reloadable);
    element.classList.add("q-scene");
    // The element's room, read before the object is in it: read after,
    // the browser would lay the whole object out to answer, in the middle
    // of making it, and again once it is made (#264).
    const room = { width: element.clientWidth, height: element.clientHeight };
    if (root.object.$node) element.append(root.object.$node);
    try {
      root.within(() => root.object.$mounted?.(element, options, room));
    } catch (error) {
      root.object.$node?.remove();
      root.dispose();
      throw error;
    }
  });
  if (!reloadable) return root;
  const handle: Mounted = {
    object: root.object,
    Component,
    element,
    props,
    options,
    root,
    dispose: () => {
      mounted.delete(handle);
      handle.root.dispose();
    },
  };
  mounted.add(handle);
  return handle;
}

// What is no making in hydration's count, on either side (server/dom.js
// numbers the same way): a canvas, whose measuring one is made at
// whatever making first measures; a picture, film or sound, which a
// type loads through an element made per load — one a prerender, which
// is given none of them, makes again for each item that asks, and a
// reader's browser, which has the first, does not; and what belongs in
// a document's head, which no type makes but the bundler does,
// mid-mount, as it preloads a chunk a type imports (a
// `<link rel="modulepreload">`) — a prerender, which imports no chunk
// that way, makes none.
const UNNUMBERED = new Set(["canvas", "img", "video", "audio", "link", "script", "style", "meta"]);
//
// Nor is anything made outside a type's setup (`makingKind` is then
// empty): no type asked for it, so it is no part of the page's making —
// a script of the page's own, or a library's, making an element while
// a hydration is still taking the page over gets a new one, and every
// prerendered element stays the page's.
function unnumbered(tag: string): boolean {
  return UNNUMBERED.has(String(tag).toLowerCase()) || marks[OUTSIDE_THE_COUNT] === true || makingKind === "";
}

// Nor is what the runtime makes for its own ends rather than a type's:
// the copy of a text's markup, and what markup is measured in. Those are
// made as often as a cache misses, which a prerender that has made other
// pages before and a reader's fresh page do not agree on, and none of it
// is ever taken over (a text's markup is its content's, kept or set again
// whole). Held where the prerender's document reads it (`server/dom.js`).
const OUTSIDE_THE_COUNT = Symbol.for("ljos-web.outside-the-count");
const marks = globalThis as Record<symbol, unknown>;
export function outsideTheCount<T>(make: () => T): T {
  const was = marks[OUTSIDE_THE_COUNT];
  marks[OUTSIDE_THE_COUNT] = true;
  try {
    return make();
  } finally {
    marks[OUTSIDE_THE_COUNT] = was;
  }
}

// What a page's making set going and settles in microtasks (a
// ShellLoader putting its fallback in, a completion's promise): the
// rounds a prerender lets it settle in before the page is written, and
// so the rounds a hydration keeps taking the prerendered elements over
// in. Both sides settle through this one function, so what one wrote
// the other asks for; `done` ends the rounds early once there is
// nothing left to take.
export const SETTLING_ROUNDS = 10;
export async function settleMaking(done: () => boolean = () => false): Promise<void> {
  const rounds = async (): Promise<void> => {
    asMaking(flush);
    for (let round = 0; round < SETTLING_ROUNDS && !done(); round++) {
      await null;
      asMaking(flush);
    }
  };
  await rounds();
  // A module the making asked for comes in its own time (`awaitedLoad`):
  // the page is written once it has come and what it made has settled,
  // and a hydration takes the page over through the same wait, so a
  // part a page loads by route is in the page as written and is taken
  // over as the prerender made it.
  while (loads.size > 0 && !done()) {
    await Promise.allSettled([...loads]);
    await rounds();
  }
}

// The modules a page's making is waiting for: asked for while a root
// was being mounted, or as what that set going settled. What the
// reader's input or a timer asks for later is no part of the page as
// written, and nothing waits for it.
const loads = new Set<Promise<unknown>>();
let makingNow = 0;
function asMaking(work: () => void): void {
  makingNow++;
  try {
    work();
  } finally {
    makingNow--;
  }
}
const awaitedLoads = new WeakSet<Promise<unknown>>();
export function awaitedLoad(pending: Promise<unknown>): void {
  if (makingNow === 0) return;
  awaitedLoads.add(pending);
  loads.add(pending);
  const gone = (): void => void loads.delete(pending);
  pending.then(gone, gone);
}
// What a load the making awaited makes once it has come (a router's page,
// a loader's item) is the making's too: what that asks for in turn, a
// part the page loads by route, holds the page as well.
export function whenAwaited(pending: Promise<unknown>, work: () => void): void {
  if (awaitedLoads.has(pending)) asMaking(work);
  else work();
}

// One hydration taking its root's prerendered elements over: offered a
// making, it answers with the prerendered element of that making's
// number, or null.
interface Taking {
  element: Element;
  take(tag: string): Element | null;
  // What waits for this hydration to be done (`whenTakenOver`).
  after: (() => void)[];
}
// The hydrations still taking over: each keeps its own count and
// finishes on its own rounds, so one page hydrated while another is
// still settling (prerendered parts of one document, each hydrated
// into its own element) takes nothing of the other's over and ends
// nothing of it.
const taking: Taking[] = [];
// The mount under way: a hydration's, whose makings are its own while
// it makes its root, or a plain mount's (null), whose makings are new
// whatever is still settling. Undefined between mounts.
let mounting: Taking | null | undefined;
// Every element a root was mounted into, hydrated or not: a making
// whose item stands in one of them is that page's, wherever the page
// is (in a detached element, or inside another page's).
const hosts = new WeakSet<Element>();

function answer(document: Document, tag: string): Element | null {
  if (unnumbered(tag)) return null;
  return takerOf(document)?.take(tag) ?? null;
}

// The hydration a making now is of, in `document`: none in a plain
// mount, the one mounting its root, or the page it is made into.
function takerOf(document: Document): Taking | null {
  if (mounting === null) return null;
  if (mounting) return mounting.element.ownerDocument === document ? mounting : null;
  return pageOf(takingIn(document));
}

// The hydrations still taking over in `document`: while there is one,
// the document's `createElement` answers for them (`answering`).
function takingIn(document: Document): Taking[] {
  return taking.filter((one) => one.element.ownerDocument === document);
}

// Runs `work` once the hydration taking `node`'s page over is done, its
// prerendered elements taken over or found not to match; now, when none
// is. What would change an element taken over while the making settles
// (a heading's level settling, tags.js) waits for it, so the prerendered
// element is kept, not swapped and swapped back. The page is the one
// whose host `node` stands in: a page already live beside one still
// hydrating changes its own at once. A node in no host is the making's
// while it is not yet placed, and no page's once it is.
export function whenTakenOver(node: Element, work: () => void): void {
  const taker = hostOf(node, taking);
  // `push` gives a length, never nullish.
  (taker === undefined ? takerOf(node.ownerDocument) : taker)?.after.push(work) ?? work();
}

// Which page still settling a making between mounts is of: the page
// whose host the item it is made into stands in, the nearest host up
// from the item's element (a ShellLoader's fallback is made into the
// loader, whose element was the page's; taking an element over leaves
// it where it was). The nearest host being another's — a page mounted
// beside them, into a detached element, inside a hydrating page, or
// one already hydrated — the making is that page's, and new. An item
// whose element stands in no host is skipped while it is not placed
// (made, not yet put in), and is none's once it is. Made into no item
// with an element, it is the page's alone settling, or, with several,
// none's: no page's count is moved by it.
function pageOf(settling: Taking[]): Taking | null {
  for (let at = parent; at; at = at.$parent ?? at.$declaredIn) {
    const node = at.$node;
    if (!node) continue;
    const page = hostOf(node, settling);
    if (page !== undefined) return page;
  }
  return settling.length === 1 ? (settling[0] ?? null) : null;
}

// The page of `settling` whose host `node` stands in, up to the nearest
// host: null where that host is another page's, or where `node` stands
// in no host but is in the document; undefined where it is in neither,
// not yet placed.
function hostOf(node: Node, settling: Taking[]): Taking | null | undefined {
  for (let up: Node | null = node; up; up = up.parentNode) {
    const page = settling.find((one) => one.element === up);
    if (page) return page;
    if (hosts.has(up as Element)) return null;
  }
  return node.isConnected ? null : undefined;
}

function answering(taker: Taking): void {
  const document = taker.element.ownerDocument;
  taking.push(taker);
  if (takingIn(document).length > 1) return;
  const createElement = document.createElement.bind(document);
  const createElementNS = document.createElementNS.bind(document);
  document.createElement = ((tag: string, given?: ElementCreationOptions) => answer(document, tag) ?? createElement(tag, given)) as Document["createElement"];
  document.createElementNS = ((namespace: string | null, tag: string, given?: ElementCreationOptions) =>
    answer(document, tag) ?? createElementNS(namespace, tag, given)) as Document["createElementNS"];
}

function doneAnswering(taker: Taking): void {
  const at = taking.indexOf(taker);
  if (at >= 0) taking.splice(at, 1);
  const document = taker.element.ownerDocument;
  if (takingIn(document).length > 0) return;
  delete (document as Partial<Document>).createElement;
  delete (document as Partial<Document>).createElementNS;
}

// Makes a root as `mount` does, with what is made while it is made
// offered to `taker` alone — or, with none, to no hydration at all.
function mountAs(taker: Taking | null, make: () => Root | Mounted): Root | Mounted {
  const was = mounting;
  mounting = taker;
  try {
    return make();
  } finally {
    mounting = was;
  }
}

// Puts a component's object in the page over what a prerender of it
// wrote there (`renderToString` of `ljos-web/server`), taking the
// prerendered elements over instead of making the page again: while
// the root is made, each element a type asks the document for is the
// prerendered one of that making's number and type (its key is
// `number:Type`, since most elements are `<div>`s and a count alone
// cannot tell a shifted one from its own), and the effects that then
// run write to it as they always did. A reader who was reading the
// page keeps the very nodes they had; only what the browser measures
// or paints differently is settled, in place.
//
// An element whose number the making never asks for, or asks for by
// another tag or for another type — the page made differently here
// than it was prerendered — is a mismatch: it is told of once, no
// element after it is taken over either (from there no number can
// be trusted to name the same making), what was not taken over is
// taken out and told of, and the page goes on as a mount would have
// made it. Nothing prerendered in `element` is a plain mount.
//
// What the making sets going is still the making until it has settled
// as the prerender let it (`settleMaking`): the prerendered elements
// are taken over through those rounds too, and only then is what no
// one asked for told of. That the page was hydrated, `element` says
// (`data-ljos-hydrated`), and the root's `hydrated` once it has, so
// that what waits for the live page need not guess. Pages hydrated at
// once each take their own over: while one makes its root, what is
// made is its own; as they settle, what a type makes is the page's it
// is made into (`pageOf`); none ends another's rounds.
export function hydrate(Component: Mountable, element: Element, props: Props = {}, options: MountOptions = {}): Hydrated {
  const marked = element.querySelectorAll("[data-hk]");
  if (marked.length === 0) return Object.assign(mount(Component, element, props, options), { hydrated: Promise.resolve() });
  // `number:Type`, the type everything after the first colon.
  const waiting = new Map(
    [...marked].map((node): [number, { kind: string; node: Element }] => {
      const [number, kind = ""] = (node.getAttribute("data-hk") ?? "").split(/:(.*)/s);
      return [Number(number), { kind, node }];
    }),
  );
  // A canvas is no making in the count, on either side (dom.js): the
  // measuring canvas is made at whatever making first measures, which
  // an anchored text's layout read decides differently here than the
  // prerender decided it. The prerendered ones are taken out below;
  // what paints into a canvas paints when the page runs.
  const staleCanvases = element.querySelectorAll("canvas");
  let made = 0;
  let told = false;
  const taker: Taking = {
    element,
    after: [],
    take(tag) {
      // Once the makings have parted, no later number can be trusted to
      // name the same making: the rest is made again, and what was
      // prerendered of it is taken out below.
      const { kind, node } = (!told && waiting.get(++made)) || {};
      if (!node) return null;
      // An item made a `div` where it was put after it was made (`placed` in
      // QtQuick/tags.js) is one wherever it is made again: the making's own.
      if (node.localName === "div" && /^(a|button|h[1-6]|form|li)$/.test(tag)) tag = "div";
      const asked = String(tag).toLowerCase();
      // Every making is a type's (`unnumbered`), and its type is the
      // one the key names, however alike the tags are: where they
      // differ, the counts have parted. A heading is the element of its
      // level, which may settle after the heading is made (tags.js,
      // `leveled`): the prerender wrote it at the level it settled at,
      // so a heading of any level is the heading asked for.
      const same = node.localName === asked || /^h[1-6]h[1-6]$/.test(node.localName + asked);
      const off = !same ? `a <${asked}> where the prerendered page has a <${node.localName}>` : kind && kind !== makingKind ? `an element for ${makingKind} where the prerendered page has one for ${kind}` : null;
      if (off) {
        told = true;
        console.warn(`ljos-web: hydration mismatch: the page asks for ${off} (element ${made}); what does not match is made again`);
        return null;
      }
      waiting.delete(made);
      node.removeAttribute("data-hk");
      return node;
    },
  };
  answering(taker);
  let root: Root | Mounted;
  try {
    root = mountAs(taker, () => mount(Component, element, props, options));
  } catch (error) {
    doneAnswering(taker);
    throw error;
  }
  const finish = (): void => {
    doneAnswering(taker);
    // What no type took over is not the page's: a part the prerender
    // had and this making does not. It is told of, as a mismatch is,
    // unless that parting was already told of.
    if (waiting.size > 0 && !told) console.warn(`ljos-web: hydration mismatch: the page did not ask for ${waiting.size} of the prerendered elements; what does not match is made again`);
    for (const { node } of waiting.values()) node.remove();
    for (const node of staleCanvases) node.remove();
    for (const work of taker.after) work();
    element.setAttribute("data-ljos-hydrated", "true");
  };
  const hydrated = settleMaking(() => told || waiting.size === 0).then(finish, (error: unknown) => {
    finish();
    throw error;
  });
  return Object.assign(root, { hydrated });
}

// What `hydrate` gives: the root, and when it has taken over what the
// prerender wrote and the page is live.
export type Hydrated = (Root | Mounted) & { hydrated: Promise<void> };

// What a component declares, put on its root object so that it can be
// reached through it: `{ name: [get, set] }` for a property, a function for
// a function or a signal. The properties' names are kept, as the type's
// are, for a Controller that follows its host (Ljos/Core/controller.js).
export function $define(self: QObject, members: Readonly<Record<string, unknown>>): QObject {
  for (const [name, member] of Object.entries(members)) {
    const property = Array.isArray(member);
    const accessors = member as [get: () => unknown, set: (value: unknown) => void];
    const descriptor = property
      ? { get: accessors[0], set: accessors[1], enumerable: true, configurable: true }
      : { value: member, enumerable: true, configurable: true };
    Object.defineProperty(self, name, descriptor);
    if (property) {
      if (!Object.hasOwn(self, "$declares")) hidden(self, "$declares", []);
      self.$declares!.push(name);
    }
  }
  return self;
}

// A declared property that something assigns to. Like a slot: the assignment
// replaces the binding, a read right after it sees the new value, and so
// does everything that depends on it.
export function $signal(initial: unknown): [get: () => unknown, set: (given: unknown) => unknown] {
  const binding = typeof initial === "function";
  const owner = getOwner();
  const [version, bump] = counted(0, owner);
  let assigned = !binding;
  let value = binding ? undefined : initial;
  // Made when first read: by then what the binding names exists.
  let bound: Bound | undefined;
  const get = (): unknown => {
    version();
    if (assigned) return value;
    bound ??= ringed(owner, initial as () => unknown, undefined, true);
    return bound();
  };
  const set = (given: unknown): unknown => {
    if (assigned && Object.is(value, given)) return given;
    if (isBinding(given)) {
      // `count = Qt.binding(f)`: the binding is replaced, not the value.
      bound = ringed(owner, () => given(), untrack(get), true);
      bound.begin();
      assigned = false;
      value = undefined;
    } else {
      assigned = true;
      value = given;
    }
    bump(next);
    settle();
    return given;
  };
  return [get, set];
}

// What holds an object without being its parent (an Item's `resources`):
// told, as its parent is, when the object is destroyed. A holder that ends
// first lets go, so what outlives it (a shared object held by items a
// Loader or `createObject` makes again and again) does not keep it.
const holders = new WeakMap<QObject, Set<QObject>>();
export function heldBy(holder: QObject, objects: readonly QObject[]): void {
  for (const object of objects) {
    let held = holders.get(object);
    if (!held) holders.set(object, (held = new Set()));
    held.add(holder);
  }
  if (getOwner()) onCleanup(() => letGo(holder, objects));
}

export function letGo(holder: QObject, objects: readonly QObject[]): void {
  for (const object of objects) holders.get(object)?.delete(holder);
}

// How many hold `object` through their `resources`: what a test asks.
export const holdersOf = (object: QObject): number => holders.get(object)?.size ?? 0;

export const QtObject = defineType("QtObject", null, {
  properties: { objectName: "" },
  methods: {
    // Gone once what asked is done, or `delay` milliseconds on: out of what
    // it is in, and told of its destruction. One that a component made by
    // `createObject` stops there; what one written in a file does goes on
    // until what the file made ends.
    destroy(delay = 0): void {
      if (this.$destroyed) return;
      hidden(this, "$destroyed", true);
      setTimeout(() => {
        const parent = (dynamic(this).parent as QObject | null | undefined) ?? this.$parent;
        parent?.$remove?.(this);
        for (const holder of holders.get(this) ?? []) if (holder !== parent) holder.$remove?.(this);
        holders.delete(this);
        letGo(this, this.$held ?? []);
        if (this.$dispose) this.$dispose();
        else this.$destruction?.();
        flush();
      }, delay);
    },
    // True of everything the object has, as in Qt: a property of its type's
    // is its own, and so is the handler of a signal.
    hasOwnProperty(name: unknown): boolean {
      if (typeof name !== "string" || name[0] === "$") return false;
      if (name in this) return true;
      const signal = /^on([A-Z])(\w*)$/.exec(name);
      return (
        signal !== null &&
        typeof (dynamic(this)[signal[1]!.toLowerCase() + signal[2]!] as Partial<Signal> | undefined)?.connect === "function"
      );
    },
  },
});

// What `import LocalModule as X` names: a table of the module's files, each
// read when it is used, as a file of the module may be loading this one.
// A module of the package imported under the same name gives its exports
// too, a later one's over an earlier one's; a file is over them all, the
// compiler leaving out any a module imported after it also has.
export function $namespace(
  members: Readonly<Record<string, () => unknown>>,
  ...modules: readonly Readonly<Record<string, unknown>>[]
): Record<string, unknown> {
  const table: Record<string, unknown> = {};
  const define = (name: string, get: () => unknown) =>
    Object.defineProperty(table, name, { get, enumerable: true, configurable: true });
  for (const module of modules) for (const name of Object.keys(module)) define(name, () => module[name]);
  for (const [name, member] of Object.entries(members)) define(name, member);
  return table;
}
