// What several types ask of an object beyond its properties.
import { looped, slot } from "../object.ts";
import type { Bound, QObject } from "../object.ts";

// What says where an item is besides its own size.
export interface Anchored extends QObject {
  anchors: { fill?: unknown; left?: unknown; right?: unknown; top?: unknown; bottom?: unknown };
}

// A value computed from the object's properties when first asked for, and
// again only when one of them changes: a text's layout, an image's size.
// Not made in `setup`, which may not read a property. A property it reads may
// be bound to what it gives: a loop, ended as a binding's is, in which it
// gives `first` until it is computed.
export function lazy<T>(self: QObject, compute: () => T, first?: T): Bound<T> {
  return looped(self.$owner, compute, first);
}

// Whether a property of a group was given: object.ts's, which its fonts ask.
export { given } from "../object.ts";

// Whether something decides the item's width (or height): what it was given,
// a layout, its anchors. Qt's `widthValid`: text wraps and elides only then.
export function sized(self: Anchored, name: string): boolean {
  const own = slot(self, name)!;
  if (own.explicit() || own.placed !== undefined) return true;
  const anchors = self.anchors;
  if (anchors.fill) return true;
  return name === "width" ? Boolean(anchors.left && anchors.right) : Boolean(anchors.top && anchors.bottom);
}

// Adds rules to the page, as `style.js` does for items.
export function rules(text: string): void {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(text);
  document.adoptedStyleSheets.push(sheet);
}
