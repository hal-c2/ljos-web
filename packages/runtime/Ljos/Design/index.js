// What the web has of Ljos.Design in code, beside its QML (`controls/Ljos/
// Design`): `Appearance`, the attached object an item gives a light or dark
// look, an accent, a contrast and the colours of its surface with, for
// itself and what is in it (docs/DIALECT.md §4.16). What it does not give it
// reads from the item it is in, and at the top from `Colors`.
import { defineType, QtObject } from "../../object.ts";
import { lazy } from "../../QtQuick/compute.ts";
import { said } from "../../QtQuick/Controls/attached.js";
import { MEMBERS, resolved } from "./appearance.js";
// The module itself: the attached object reads `Colors`, its QML singleton,
// only once one is made.
import { Colors } from "ljos-web/Ljos/Design";

const AppearanceScope = defineType("AppearanceScope", QtObject, {
  properties: { dark: false, accent: undefined, highContrast: false, surface: undefined, onSurface: undefined },
  resolve: Object.fromEntries(MEMBERS.map((member) => [member, (self, own) => (said(self, member) !== undefined ? own() : self.$resolved()[member])])),
  setup(self, props) {
    const item = props.$attachee;
    self.$resolved = lazy(self, () => resolved(item, Colors));
  },
});

export const Appearance = defineType("Appearance", QtObject, { attached: AppearanceScope });
