// `ViewTransition`, attached to a Transition that a view or a positioner
// uses: which item the transition is being run for, and which items the
// change was of. Read by its animations as they are made, once an item, and
// by their scripts.
import { defineType, QtObject } from "../object.ts";
import { signal } from "#kernel";

const NOWHERE = Object.freeze({ x: 0, y: 0 });

// What the engine (viewtransitions.js) last told the Transition.
const told = (key, none) => (self) => {
  self.$version();
  return self.$transition.$told?.[key] ?? none;
};

const ViewTransitionAttached = /* @__PURE__ */ defineType("ViewTransitionAttached", QtObject, {
  readonly: ["index", "item", "destination", "targetIndexes", "targetItems"],
  properties: { index: -1, item: null, destination: undefined, targetIndexes: undefined, targetItems: undefined },
  resolve: {
    index: told("index", -1),
    item: told("item", null),
    destination: told("destination", NOWHERE),
    targetIndexes: told("targetIndexes", Object.freeze([])),
    targetItems: told("targetItems", Object.freeze([])),
  },
  setup(self, props) {
    self.$transition = props.$attachee;
    const [version, bump] = signal(0, self.$owner);
    self.$version = version;
    self.$tell = () => bump((version) => version + 1);
  },
});

export const ViewTransition = /* @__PURE__ */ defineType("ViewTransition", QtObject, { attached: ViewTransitionAttached });
