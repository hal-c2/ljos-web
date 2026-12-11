// Instantiator: an object for every row of a model, of any type and with no
// place in the scene. It is QtQml's, which `import QtQuick` brings with it.
import { defineType, effect, QtObject, slot } from "../object.ts";
import { componentOf, Rows, size } from "./model.js";
import { signal, untrack } from "#kernel";

const next = (version) => version + 1;

export const Instantiator = defineType("Instantiator", QtObject, {
  properties: { model: 1, delegate: undefined, active: true, count: 0, object: null },
  signals: ["objectAdded", "objectRemoved"],
  methods: {
    // What calls it runs again when the objects change, as natively.
    objectAt(index) {
      this.$version();
      return this.$rows.live.get(index)?.$item ?? null;
    },
  },
  setup(self) {
    const [version, bump] = signal(0, self.$owner);
    self.$version = version;
    const changed = () => {
      slot(self, "count").write(rows.count);
      slot(self, "object").write(rows.live.get(0)?.$item ?? null);
      bump(next);
    };
    const rows = (self.$rows = new Rows({
      self,
      owner: self.$owner,
      parent: () => null,
      inserted(index, count) {
        if (rows.ready) for (let at = index; at < index + count; at++) rows.row(at);
        changed();
      },
      // As a Repeater's, though all of them at once go the first first.
      removed(index, count, gone, reset) {
        changed();
        if (!reset) for (const row of gone) self.objectRemoved(row.$index, row.$item);
      },
      moved: changed,
      created: (row) => self.objectAdded(row.$index, row.$item),
      destroyed(row, reset) {
        if (reset) self.objectRemoved.now(row.$index, row.$item);
      },
      // A DelegateChooser chose again.
      remade(row, old) {
        changed();
        self.objectRemoved(row.$index, old);
        // What was told of the old one can take the row away.
        if (row.$index >= 0) self.objectAdded(row.$index, row.$item);
      },
    }));
    effect(
      () => [self.active ? self.model : 0, componentOf(self.delegate), size(self.model)],
      ([model, delegate]) => void untrack(() => rows.set(model, delegate)),
    );
  },
});
