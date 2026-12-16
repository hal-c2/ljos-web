// What an item gives of `Appearance` (`Appearance.dark`, `.accent`,
// `.highContrast`, `.surface`, `.onSurface`: docs/DIALECT.md §4.16), as
// ljos-ui's `ljos_controls::appearance` reads it: each member is the one the
// nearest item that gives it gave, on the way up from the item. Ljós's
// Material says four of them under its own names (`Material.dark`, `.seed`,
// `.surface`, `.onSurface`), which count as the same.
//
// What gives them is what the looks (`IOSLook`, `Material` and the rest)
// draw a scheme of an item's own from (`../Controls/look.js`).
import { said } from "../../QtQuick/Controls/attached.js";
import { color } from "../../QtQuick/color.ts";
import { Item } from "../../QtQuick/Item.js";

// How far up a walk goes before it gives up: ljos-ui's `util::DEPTH`.
const DEPTH = 256;

export const MEMBERS = ["dark", "accent", "highContrast", "surface", "onSurface"];
// The name Ljós's Material gives each, where it gives one.
const MATERIAL = { dark: "dark", accent: "seed", surface: "surface", onSurface: "onSurface" };

// What `object` is in, as ljos-ui's `style::above` has it: an item in a
// popup is in what the popup is shown over, any other item in its parent,
// else its window; a popup is in its parent, a window in the window it
// belongs to.
export function above(object) {
  if (!object) return null;
  if (Item.proto.isPrototypeOf(object)) {
    if (object.$popup) return object.$popup.parent ?? null;
    return object.parent ?? object.$window ?? null;
  }
  return ("transientParent" in object ? object.transientParent : object.parent) ?? null;
}

// The attached object of Ljós's Material on `item`, if it has one: Qt's
// Material keeps its own under the same name, and gives none of these.
export function materialOf(item) {
  const found = item?.$attached?.Material;
  return found?.$type?.typeName === "MaterialScope" ? found : null;
}

// What `item` itself gives, by member; a member it does not give is absent.
export function givenOn(item, found = {}) {
  const own = item?.$attached?.Appearance;
  const material = materialOf(item);
  for (const member of MEMBERS) {
    if (member in found) continue;
    const given = own ? said(own, member) : undefined;
    if (given !== undefined) {
      found[member] = given;
      continue;
    }
    const alias = MATERIAL[member];
    const aliased = material && alias ? said(material, alias) : undefined;
    if (aliased !== undefined) found[member] = aliased;
  }
  return found;
}

export const setsAny = (item) => Object.keys(givenOn(item)).length > 0;

// Each member as the nearest item that gives it gave, from `item` up.
export function resolveGiven(item) {
  const found = {};
  let at = item;
  for (let depth = 0; at && depth < DEPTH; depth++) {
    givenOn(at, found);
    if (Object.keys(found).length === MEMBERS.length) break;
    at = above(at);
  }
  return found;
}

// The nearest of `item` and those it is in that gives any member.
export function nearestScope(item) {
  let at = item;
  for (let depth = 0; at && depth < DEPTH; depth++) {
    if (setsAny(at)) return at;
    at = above(at);
  }
  return null;
}

// Every member: the one given, else what Ljos.Design's `Colors` say. Where
// an item gives the scheme's inputs (dark, the accent, the contrast) and no
// surface, the surface and the text on it are the canvas and text of the
// palette those inputs make, as ljos-ui's `appearance::resolved_from` has
// them; that palette is read off `Colors`'s table, one every 30° of hue,
// at the hue of the given accent.
export function resolved(item, colors) {
  const given = resolveGiven(item);
  const dark = given.dark ?? Boolean(colors.dark);
  const highContrast = given.highContrast ?? Boolean(colors.highContrast);
  const accent = given.accent ?? colors.accent;
  let surface = colors.canvas;
  let onSurface = colors.text;
  if ("dark" in given || "accent" in given || "highContrast" in given) {
    const hue = "accent" in given ? hueOf(given.accent) : Number(colors.seedHue);
    const roles = colors.table?.[Math.round((((hue % 360) + 360) % 360) / 30) % 12]?.[(dark ? "dark" : "light") + (highContrast ? "High" : "")];
    if (roles) [surface, onSurface] = [color(roles[0]), color(roles[14])];
  }
  return { dark, highContrast, accent, surface: given.surface ?? surface, onSurface: given.onSurface ?? onSurface };
}

// A colour's OKLCH hue, in degrees.
function hueOf(value) {
  const c = color(value);
  const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [linear(c.r), linear(c.g), linear(c.b)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360;
}
