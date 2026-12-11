// Repeater: an item for every row of a model, as children of its own parent.
// What it does is what Qt Quick 3D's Repeater3D does with nodes, so both are
// made here.
import { signal, untrack } from "#kernel";
import { defineType, effect, slot } from "../object.ts";
import { Item } from "./Item.js";
import { delegateOf, modelOf, Rows, size } from "./model.js";

const next = (version) => version + 1;

// The items in the order of their rows: what `Item` puts in the parent's
// `children` before the Repeater.
function ordered(self) {
  const { rows } = self.$repeat;
  const items = [];
  for (let index = 0; index < rows.count; index++) {
    const item = rows.live.get(index)?.$item;
    if (item?.$node) items.push(item);
  }
  return items;
}

// What makes one of its delegate for every row of a model. QtQuick's puts
// them in its own parent (`own` false) and Qt Quick 3D's in itself; each
// names what it made in its own words: the method that gives one of them,
// and the signals of one made and one gone.
export function repeating(name, base, { at, added, removed, own = false }) {
  return defineType(name, base, {
    properties: { model: undefined, delegate: undefined, count: 0 },
    signals: [added, removed],
    methods: {
      [at](index) {
        return this.$repeat.rows.live.get(index)?.$item ?? null;
      },
      ...(!own && {
        $siblings() {
          const state = this.$repeat;
          state.version();
          return (state.items ??= ordered(this));
        },
      }),
    },
    setup(self) {
      const [version, bump] = signal(0, self.$owner);
      const changed = () => {
        state.items = null;
        slot(self, "count").write(rows.count);
        bump(next);
      };
      const rows = new Rows({
        self,
        owner: self.$owner,
        parent: () => (own ? self : self.$parent),
        // Every row has its item, whether or not it can be seen.
        inserted(index, count) {
          if (rows.ready) for (let at = index; at < index + count; at++) rows.row(at);
          changed();
        },
        // Rows a model removes are all told of, and then destroyed; all of
        // them at once go the last first, each told of just before it is
        // destroyed, as in Qt.
        removed(index, count, gone, reset) {
          changed();
          if (!reset) for (const row of gone) told(row, false);
        },
        moved: changed,
        last: true,
        destroyed(row, reset) {
          if (reset) told(row, true);
        },
        // A row no DelegateChoice matches has no object, and is in it as
        // nothing.
        created(row) {
          if (own && row.$item) self.$add(row.$item);
          self[added](row.$index, row.$item);
        },
        // A DelegateChooser chose again: the old item is gone and the new
        // one made, in the row's place.
        remade(row, old) {
          changed();
          if (own) self.$remove(old);
          self[removed](row.$index, old);
          // What was told of the old one can take the row away, and the
          // new one with it.
          if (row.$index < 0) return;
          if (own && row.$item) self.$add(row.$item);
          self[added](row.$index, row.$item);
        },
      });
      const state = (self.$repeat = { rows, version, items: null });
      effect(
        () => {
          const model = modelOf(self.model);
          return [model, delegateOf(self.model, self.delegate), size(model)];
        },
        ([model, delegate]) =>
          void untrack(() => rows.set(model, delegate)),
      );
      function told(row, now) {
        if (own) self.$remove(row.$item);
        const emit = self[removed];
        (now ? emit.now : emit)(row.$index, row.$item);
      }
    },
  });
}

export const Repeater = repeating("Repeater", Item, { at: "itemAt", added: "itemAdded", removed: "itemRemoved" });
