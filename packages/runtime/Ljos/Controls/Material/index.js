// What the web has of Ljos.Controls.Material in code, beside its QML:
// `Material`, the attached object an item gives Material's light or dark
// look, its seed and its surface colours with, and whose `scheme` is the
// MaterialScheme the look's controls draw it with (ljos-ui's
// `ljos_controls::material_scope`). `dark`, `seed`, `surface` and
// `onSurface` are `Appearance`'s members by Material's names; an item that
// gives any of them, or `surfaceContainer`, has a scheme of its own, whose
// seed and theme are those given on the way up, else `MaterialTheme`'s.
// What an item does not give it reads back from its scheme.
import { defineType, derived, QtObject } from "../../../object.ts";
import { lazy } from "../../../QtQuick/compute.ts";
import { said } from "../../../QtQuick/Controls/attached.js";
import { above, materialOf, resolveGiven, setsAny } from "../../Design/appearance.js";
import { ownScheme, schemeAbove } from "../look.js";
import { MaterialScheme, MaterialTheme } from "ljos-web/Ljos/Controls/Material";

const DEPTH = 256;
const READ_BACK = ["dark", "seed", "surface", "onSurface", "surfaceContainer"];

const containerGiven = (item) => {
  const material = materialOf(item);
  return material ? said(material, "surfaceContainer") : undefined;
};
const isScope = (item) => setsAny(item) || containerGiven(item) !== undefined;

// The surface container the nearest item that gives one gave.
function container(item) {
  let at = item;
  for (let depth = 0; at && depth < DEPTH; depth++) {
    const given = containerGiven(at);
    if (given !== undefined) return given;
    at = above(at);
  }
  return undefined;
}

const MaterialScope = defineType("MaterialScope", QtObject, {
  properties: {
    dark: false,
    seed: undefined,
    surface: undefined,
    onSurface: undefined,
    surfaceContainer: undefined,
    elevation: 0,
    scheme: derived((self) => self.$scheme()),
  },
  resolve: Object.fromEntries(READ_BACK.map((name) => [name, (self, own) => (said(self, name) !== undefined ? own() : self.scheme?.[name])])),
  setup(self, props) {
    const item = props.$attachee;
    const given = lazy(self, () => ({ ...resolveGiven(item), surfaceContainer: container(item) }));
    const own = ownScheme(
      self,
      () => MaterialScheme,
      {
        dark: () => given().dark ?? MaterialTheme.dark,
        seed: () => given().accent ?? MaterialTheme.seed,
        dense: () => MaterialTheme.dense,
      },
      { surface: "surface", onSurface: "onSurface", surfaceContainer: "surfaceContainer" },
      given,
    );
    self.$scheme = lazy(self, () => (isScope(item) ? own() : (schemeAbove(Material, item, isScope) ?? MaterialTheme)));
  },
});

export const Material = defineType("Material", QtObject, { attached: MaterialScope });
