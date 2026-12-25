// `ListView.delayRemove` and `GridView.delayRemove`: a delegate whose row
// was removed is there, in its place, for as long as its is true.
//
// The model has no such row any more, and neither has the view: its `count`,
// its current index and what `indexAt` says go by the rows there are. The
// layout alone sees the held ones as well, as rows between the others
// (`Shown`): it is run as it is without them, on more rows.
//
// Only a page that names `delayRemove` loads this module (vite.js): it gives
// the attached objects the property, and the views what it takes to keep it.
import { createRoot, onCleanup, runWithOwner } from "solid-js";
import { defineType, effect, heldBy } from "../object.ts";
import { later } from "./animation/clock.js";
import { GridView } from "./GridView.js";
import { Item } from "./Item.js";
import { clamp, place } from "./ItemView.js";
import { ListView } from "./ListView.js";
import { Rows, touch } from "./model.js";
import { untrack } from "#kernel";

const next = (version) => version + 1;

// A row as the layout sees it: numbered among those shown. What the layout
// notes of it is noted on the row.
class Stand {
  constructor(row, index) {
    this.row = row;
    this.$index = index;
  }
  get $item() {
    return this.row.$item;
  }
}
for (const name of ["$stamp", "$block", "$label", "$head", "$size"]) {
  Object.defineProperty(Stand.prototype, name, {
    get() {
      return this.row[name];
    },
    set(value) {
      this.row[name] = value;
    },
  });
}

// A held one is needed by every layout, wherever the view is.
class HeldStand extends Stand {
  constructor(row, index, state) {
    super(row, index);
    this.state = state;
  }
  get $stamp() {
    return this.state.pass;
  }
  set $stamp(pass) {}
}

// The rows of the model and the held ones between them, as `Rows` gives the
// layout its rows.
class Shown {
  constructor(held) {
    const { rows, state } = held;
    this.rows = rows;
    this.kept = held.kept;
    this.count = rows.count + this.kept.length;
    this.live = new Map();
    for (const row of rows.live.values()) {
      const index = held.placeOf(row.$index);
      this.live.set(index, new Stand(row, index));
    }
    this.stands = this.kept.map((mark, before) => new HeldStand(mark.row, mark.at + before, state));
    for (const stand of this.stands) this.live.set(stand.$index, stand);
  }

  // The model's row that is shown at `index`, or -1 for a held one.
  own(index) {
    if (this.live.get(index) instanceof HeldStand) return -1;
    return index - this.stands.filter((stand) => stand.$index < index).length;
  }

  row(index) {
    let stand = this.live.get(index);
    if (!stand) this.live.set(index, (stand = new Stand(this.rows.row(this.own(index)), index)));
    return stand;
  }

  release(stand) {
    this.live.delete(stand.$index);
    this.rows.release(stand.row);
  }

  read(index, role) {
    const stand = this.live.get(index);
    return stand instanceof HeldStand ? stand.row.$value?.[role] : this.rows.read(this.own(index), role);
  }
}

// The held rows of a view, first to last: `{ row, at, held }`, each before
// the model's row at `at`. One that was removed and has not been asked yet
// whether it stays is among them, and is not `held`.
class Held {
  constructor(rows) {
    this.rows = rows;
    this.self = rows.view.self;
    this.marks = [];
    // The view's state as its layout is given it: with other rows, and
    // the same in everything else, read and written.
    const state = this.self.$v;
    this.shown = null;
    const through = Object.keys(state).map((name) => [name, { get: () => state[name], set: (value) => (state[name] = value) }]);
    this.state = Object.defineProperties({}, { ...Object.fromEntries(through), rows: { get: () => this.shown } });
  }

  get kept() {
    return this.marks.filter(({ held }) => held);
  }

  // Where the model's row at `index` is shown, and where a held one is.
  placeOf(index) {
    return index + this.kept.filter(({ at }) => at <= index).length;
  }
  place(mark) {
    return mark.at + this.kept.indexOf(mark);
  }

  // How many of the model's rows are before the first one laid out.
  before() {
    const { first } = this.self.$v;
    return first - this.kept.filter((mark) => this.place(mark) < first).length;
  }

  removing(index, count) {
    const { marks, rows } = this;
    const state = this.self.$v;
    const { first } = state;
    const before = this.before();
    const going = [];
    for (const [at, row] of rows.live) {
      if (at < index || at >= index + count || !row.$item?.$node) continue;
      going.push({ row, at: index, was: at + 0.5, early: this.placeOf(at) < first, pass: state.pass, held: false, end: null });
    }
    for (const mark of marks) {
      mark.was = mark.at;
      mark.at -= clamp(mark.at - index, 0, count);
    }
    marks.push(...going);
    marks.sort((one, other) => one.was - other.was);
    // Where a grid's rows are follows from their index.
    if (!state.grid) state.first -= clamp(before - index, 0, count);
  }

  // What is put where a held row is comes after it.
  inserting(index, count) {
    // An ObjectModel's object that is put back is a row's again.
    const { $objects: objects } = this.rows.source;
    if (objects) for (const mark of this.marks.slice()) if (objects.includes(mark.row.$item)) this.free(mark, true);
    const state = this.self.$v;
    if (!state.grid && state.laidOut && this.placeOf(index) < state.first) state.first += count;
    for (const mark of this.marks) if (mark.at > index) mark.at += count;
  }

  moving(from, to, count) {
    for (const mark of this.marks) {
      const at = mark.at - clamp(mark.at - from, 0, count);
      mark.at = at > to ? at + count : at;
    }
  }

  // Every row goes at once, those that are held too.
  drop() {
    const { kept, rows } = this;
    for (const { end } of this.marks) end?.();
    this.marks = [];
    for (const { row } of kept) discard.call(rows, row, true);
    const state = this.self.$v;
    if (!state.grid) state.first = 0;
    if (!kept.length) return;
    // The model may have had no row to lose: the view is as long as what is
    // left all the same.
    state.last = -1;
    state.fix = true;
    state.bump(next);
  }

  // Whether a row that was removed is held; asked once.
  hold(row) {
    const mark = this.marks.find((mark) => mark.row === row && !mark.held);
    if (!mark) return false;
    const { $owner: owner, $v: state } = this.self;
    const item = row.$item;
    // By the name QML has for it, whatever a type made of the view is called.
    const attached = item.$attached?.[state.grid ? "GridView" : "ListView"];
    // An object of an ObjectModel that another view shows by now is not this
    // one's to keep: it would be moved about there. (Qt's view does that.)
    if (item.$delegate !== row || !attached || !untrack(() => attached.delayRemove)) {
      this.marks.splice(this.marks.indexOf(mark), 1);
      return false;
    }
    mark.held = true;
    this.self.$shift?.stays(row);
    row.$index = -1;
    touch(row, "index");
    if (!state.grid) {
      const at = this.place(mark);
      // One right before the first is not the first, unless what heard of
      // the removal had the view laid out without it.
      if (at < state.first || (at === state.first && mark.early && mark.pass === state.pass)) state.first++;
    }
    state.last = -1;
    state.bump(next);
    runWithOwner(owner, () =>
      createRoot((dispose) => {
        mark.end = dispose;
        // An ObjectModel's object that is shown again ends it, and so does
        // one that is destroyed.
        const end = () => this.free(mark, true);
        item.$kept = end;
        onCleanup(() => (item.$kept = null));
        heldBy({ $remove: end }, [item]);
        effect(
          () => attached.delayRemove,
          // The handlers of the change have the item still, and may have it
          // stay after all.
          (stays) => {
            if (!stays) later(() => untrack(() => !attached.delayRemove && this.free(mark)));
          },
        );
      }),
    );
    return true;
  }

  // The others close up, and the item goes, or its `remove` begins if it
  // is not back.
  free(mark, back = false) {
    const { marks, self } = this;
    if (!marks.includes(mark)) return;
    const { row } = mark;
    const state = self.$v;
    if (mark.held && !state.grid && this.place(mark) < state.first) state.first--;
    marks.splice(marks.indexOf(mark), 1);
    mark.end?.();
    if (!mark.held) return;
    state.last = -1;
    state.fix = true;
    if (!back) self.$shift?.leaves(row);
    discard.call(this.rows, row);
    state.bump(next);
  }

  // The view's state with what is shown now for its rows.
  survey() {
    this.shown = new Shown(this);
    return this.state;
  }
}

const { insert, remove, row, move, discard } = Rows.prototype;

Rows.prototype.insert = function (index, count, values) {
  if (count > 0) this.$held?.inserting(index, count);
  insert.call(this, index, count, values);
};
Rows.prototype.remove = function (index, count, reset = false, told = false) {
  if (reset) this.$held?.drop();
  // A Repeater's rows are laid out by what is around it.
  else if (count > 0 && this.view.self?.$arrange) (this.$held ??= new Held(this)).removing(index, count);
  remove.call(this, index, count, reset, told);
};
// An object of an ObjectModel that another view still holds is no longer
// that one's.
Rows.prototype.row = function (index) {
  if (!this.live.has(index)) this.source?.$objects?.[index]?.$kept?.();
  return row.call(this, index);
};
Rows.prototype.move = function (from, to, count) {
  this.$held?.moving(from, to, count);
  move.call(this, from, to, count);
};
Rows.prototype.discard = function (row, reset = false) {
  if (reset || !this.$held?.hold(row)) discard.call(this, row, reset);
};

// What a type has besides, from here on: as if it had been defined with it.
function extend(Type, spec) {
  const { proto, slots } = defineType(Type.typeName, Type, spec);
  Object.defineProperties(Type.proto, Object.getOwnPropertyDescriptors(proto));
  Object.assign(Type.slots, slots);
}

// The rows of `self` that are held, if any is.
const heldOf = (self) => {
  const held = self.$v.rows.$held;
  return held?.kept.length ? held : null;
};

for (const View of [ListView, GridView]) {
  extend(View.spec.attached, { properties: { delayRemove: false } });
  const { $arrange, $watch, $rowAt, $locate, $seek, $inserted, $removed, indexAt } = View.proto;
  extend(View, {
    methods: {
      $watch(state) {
        // The held ones may grow, or shrink to nothing.
        $watch.call(this, heldOf(this)?.survey() ?? state);
      },
      $inserted(state, index, count) {
        if (!state.rows.$held) $inserted?.call(this, state, index, count);
      },
      $removed(state, index, count) {
        if (!state.rows.$held) $removed?.call(this, state, index, count);
      },
      $arrange(state, count, current) {
        const held = heldOf(this);
        if (!held) return $arrange.call(this, state, count, current);
        const shown = held.survey();
        const { stands } = shown.rows;
        $arrange.call(this, shown, count + stands.length, current < 0 ? current : held.placeOf(current));
        if (state.grid) return;
        // Where a held one is that is not among those laid out is an
        // estimate, as it is of the current one.
        const { first, firstPos, last, lastEnd, avg, axis } = state;
        const step = avg + this.spacing;
        for (const stand of stands) {
          const { $index: index, $head: head, $size: size } = stand;
          if (index >= first && index <= last) continue;
          stand.$block =
            index < first
              ? firstPos - (first - index - 1) * step - this.spacing - head - size
              : lastEnd + this.spacing + (index - last - 1) * step;
          place(stand.$item, axis, stand.$block + head);
          place(stand.$label?.item, axis, stand.$block);
        }
      },
      $rowAt(state, position) {
        const held = heldOf(this);
        if (!held) return $rowAt.call(this, state, position);
        const shown = held.survey();
        const index = $rowAt.call(this, shown, position);
        return index < 0 ? index : shown.rows.own(index);
      },
      $locate(state, index) {
        const held = heldOf(this);
        return held ? $locate.call(this, held.survey(), held.placeOf(index)) : $locate.call(this, state, index);
      },
      $seek(state, index, home) {
        const held = heldOf(this);
        if (held) $seek.call(this, held.survey(), held.placeOf(index), home);
        else $seek.call(this, state, index, home);
      },
      // A held item is found, and is no row.
      indexAt(x, y) {
        return this.$at(x, y)[0];
      },
      itemAt(x, y) {
        return this.$at(x, y)[1];
      },
      $at(x, y) {
        const held = heldOf(this);
        if (!held) {
          const index = indexAt.call(this, x, y);
          return [index, this.itemAtIndex(index)];
        }
        const state = held.survey();
        const index = indexAt.call(Object.create(this, { $v: { value: state } }), x, y);
        return [index < 0 ? index : state.rows.own(index), state.rows.live.get(index)?.$item ?? null];
      },
    },
  });
  // `property: "ListView.delayRemove"` of an animation is of what the item
  // has attached.
  Object.defineProperty(Item.proto, View.typeName, {
    get() {
      return View.attached(this);
    },
    configurable: true,
  });
}
