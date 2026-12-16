// The scheme a look of Ljós's API draws an item with (`IOSLook.scheme`,
// `MacOSLook.scheme`, `FluentLook.scheme`, `WindowsLook.scheme`), as
// ljos-ui's `ljos_controls::look_scope` makes it: an item that gives a
// member of `Appearance` (or of Ljós's `Material`, its other names) has a
// scheme of its own, made of the look's scheme type, whose light or dark,
// contrast and accent are the ones given on the way up, else the theme's,
// and whose surface and text on it are the ones given over its own. Any
// other item has the scheme of the nearest item above it that has one of
// its own, else the look's theme, the application's.
import { defineType, derived, instantiate, override, QtObject } from "../../object.ts";
import { lazy } from "../../QtQuick/compute.ts";
import { above, resolveGiven, setsAny } from "../Design/appearance.js";

const DEPTH = 256;

// Props for a scheme made of `Scheme`: each of `bound` a binding.
function bindings(bound) {
  const props = {};
  for (const [key, get] of Object.entries(bound)) Object.defineProperty(props, key, { get, enumerable: true });
  return props;
}

// Lays over each of `roles` (the scheme's role by the member of `given` that
// says it) what the item gives, and what the scheme has where it gives none.
function layRoles(scheme, given, roles) {
  for (const [member, role] of Object.entries(roles)) {
    if (!(role in scheme)) continue;
    override(scheme, role, { binding: (below) => given()[member] ?? below() });
  }
}

// The scheme of the nearest item above `item` that is a scope (`isScope`),
// as its attached object of `Type` has it.
export function schemeAbove(Type, item, isScope) {
  let at = above(item);
  for (let depth = 0; at && depth < DEPTH; depth++) {
    if (isScope(at)) return Type.attached(at)?.scheme ?? null;
    at = above(at);
  }
  return null;
}

// The scheme an item's own scheme is made of: `make()` its type's props,
// bound to what the item gives; `roles` laid over it. Made once, the first
// time the item is a scope.
export function ownScheme(self, Scheme, bound, roles, given) {
  let own = null;
  return () => {
    if (own && !own.$destroyed) return own;
    own = instantiate(Scheme(), bindings(bound), null, self.$owner).object;
    if (own) layRoles(own, given, roles);
    return own;
  };
}

// An attached type `name` of a look: `look` is `{ theme(), Scheme(),
// accent, surface, onSurface }`, the theme singleton and scheme type of the
// look and the names of its accent, surface and text-on-surface roles.
export function lookScope(name, look) {
  let Type;
  const Scope = defineType(`${name}Scope`, QtObject, {
    properties: { scheme: derived((self) => self.$scheme()) },
    setup(self, props) {
      const item = props.$attachee;
      const given = lazy(self, () => resolveGiven(item));
      const own = ownScheme(
        self,
        look.Scheme,
        {
          dark: () => given().dark ?? look.theme().dark,
          highContrast: () => given().highContrast ?? look.theme().highContrast,
          [look.accent]: () => given().accent ?? look.theme()[look.accent],
        },
        { surface: look.surface, onSurface: look.onSurface },
        given,
      );
      self.$scheme = lazy(self, () => (setsAny(item) ? own() : (schemeAbove(Type, item, setsAny) ?? look.theme())));
    },
  });
  Type = defineType(name, QtObject, { attached: Scope });
  return Type;
}
