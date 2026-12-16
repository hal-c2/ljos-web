import { signal } from "#kernel";
import { declaredOver, native, type QObject } from "../object.ts";
// What is drawn of an object while an animator has it. Qt's animators move
// an item where the scene is drawn and tell the property where it got to
// only when they end, so whatever draws one of these properties asks here
// first: an item's place, scale, turn and opacity, a shader's uniforms.

const next = (version: number): number => version + 1;

type Values = Record<string, unknown>;
interface Drawn {
  values: Values | null;
  track: () => unknown;
  touch: (next: (version: number) => number) => unknown;
}
type Drawable = QObject & { $drawn?: Drawn };

// All that is drawn otherwise than the properties say, or nothing.
export function drawing(self: Drawable): Values | null {
  self.$track();
  const drawn = self.$drawn;
  if (!drawn) return null;
  drawn.track();
  return drawn.values;
}

// What is drawn for a property: what an animator shows, or what it says.
export function drawn(self: Drawable, key: string): unknown {
  // A file's own property by that name is what its animator moves: the
  // item is drawn by the type's own, which no animator has.
  if (declaredOver(self as unknown as QObject, key)) return native(self as unknown as QObject, key);
  const value = drawing(self)?.[key];
  return value === undefined ? native(self as unknown as QObject, key) : value;
}

// What is drawn for the property a file reads by `key`: its own where it
// declares one over its type's, what an animator shows of it, or what it
// says. A shader reads its uniforms so: a `scale` uniform is the shader's
// `scale`, as in Ljós, where the file's declaration shadows the item's,
// while the item itself is still drawn by its own (`drawn`).
export function drawnAsNamed(self: Drawable, key: string): unknown {
  const value = drawing(self)?.[key];
  return value === undefined ? (self as unknown as Record<string, unknown>)[key] : value;
}

// Draws `value` for a property, or with none what the property says again.
export function draw(self: Drawable, key: string, value: unknown): void {
  let drawn = self.$drawn;
  if (!drawn) {
    if (value === undefined) return;
    const [track, touch] = signal(0, self.$owner);
    drawn = self.$drawn = { values: null, track, touch };
    self.$touch(next);
  }
  // Several animators may have the object in one frame, so what they say is
  // kept here and the signal only says that it changed.
  const values = drawn.values;
  if (value !== undefined) {
    if (values?.[key] === value) return;
    drawn.values = { ...values, [key]: value };
  } else {
    if (!values || !(key in values)) return;
    const { [key]: gone, ...rest } = values;
    drawn.values = Object.keys(rest).length ? rest : null;
  }
  drawn.touch(next);
}
