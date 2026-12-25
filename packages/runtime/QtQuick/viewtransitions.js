// The transitions of views and of positioners: `add`, `move`, `remove` and
// the rest, of ListView, GridView, Row, Column, Grid and Flow, and of
// Ljos.Layout's arrangements.
//
// A view or a positioner says where its items go, and an item is there at
// once. With a transition it is there too, but is shown where it was, and
// goes the way the transition's animations take it: `slot.place` has the
// place, and what is shown over it (animation/property.js) the way there.
//
// Only a page with such a transition loads this module (vite.js): it gives
// every item the `$placing` that views and positioners call before they put
// their items in place, and what that gives after.
import { flush, native, slot } from "../object.ts";
import { later } from "./animation/clock.js";
import { DrawnJob, RUNNING, SmoothedJob, SpringJob, STOPPED } from "./animation/jobs.js";
import { display, Property } from "./animation/property.js";
import { draw } from "./drawn.ts";
import { Item } from "./Item.js";
import { Rows } from "./model.js";
import { onCleanup, runWithOwner } from "solid-js";
import { untrack } from "#kernel";

const AXES = ["x", "y"];

const shownAt = (item) => [item.x, item.y];
const placedAt = (item) => AXES.map((axis) => slot(item, axis).target());
const elsewhere = (one, other) => one[0] !== other[0] || one[1] !== other[1];

// The first of the transitions `names` name that is there and enabled: the
// type's own, whatever the file declares by the name.
function wanted(self, ...names) {
  for (const name of names) {
    const transition = native(self, name);
    if (transition?.$prepare && transition.enabled) return transition;
  }
  return null;
}

// What is under way for an item, whoever moves it: one run at a time.
//   by          the view or the positioner's `Shift`
//   changes     where it goes, `x` and `y`, as an animation takes them
//   job         what animates it, once it has begun
//   rests       it ended where an animation left it, not at its place
//   gone        ends the item, for one whose row is no more
const runs = new WeakMap();
const watched = new WeakSet();

const shownOf = (change) => display(change.property.slot);

// Has the item shown at `from`, whatever its place: until its transition
// begins, and from then where that takes it.
function hold(by, item, from) {
  let run = runs.get(item);
  if (run) {
    run.by = by;
    // Where the last transition had no animation for, it was let go of.
    run.changes.forEach((change, index) => {
      const shown = shownOf(change);
      if (shown.held) return;
      shown.hold();
      shown.show(from[index]);
    });
    return run;
  }
  run = { by, item, changes: null, job: null, transition: null, moved: false, rests: false, gone: null };
  run.changes = AXES.map((axis, index) => {
    const property = new Property(item, axis);
    const shown = display(property.slot);
    shown.hold();
    shown.show(from[index]);
    return { property, from: undefined, to: property.slot.target(), shown: true, kind: 0, a: null, b: null };
  });
  runs.set(item, run);
  if (!watched.has(item)) {
    watched.add(item);
    // An item that is destroyed takes what moves it along.
    runWithOwner(item.$owner, () =>
      onCleanup(() => {
        const run = runs.get(item);
        if (!run) return;
        runs.delete(item);
        run.by.going?.delete(run);
        halt(run);
      }),
    );
  }
  return run;
}

function halt(run) {
  const { job, transition } = run;
  if (!job) return;
  run.job = run.transition = null;
  job.stop();
  transition.$ran(false);
}

// The item is where it is placed.
function letGo(run) {
  runs.delete(run.item);
  halt(run);
  for (const change of run.changes) shownOf(change).release(false);
}

// The item's transition is over.
function over(run) {
  halt(run);
  if (run.gone) {
    runs.delete(run.item);
    run.gone();
    return;
  }
  // An animation with a `to` of its own leaves the item there, until it is
  // placed anew. One that was placed anew on the way goes to that place.
  if (!run.moved && run.changes.some((change) => shownOf(change).held && !Object.is(shownOf(change).value, change.to))) run.rests = true;
  else letGo(run);
}

// What is left of the way to an item's place changes with the place: `by`
// further, in the time the animation has left. Says whether one does that.
function bend(job, property, by) {
  if (job.children) return job.children.filter((child) => bend(child, property, by)).length > 0;
  if (job instanceof SpringJob || job instanceof SmoothedJob) {
    // It keeps its velocity, as with any new destination.
    if (job.action.property !== property || (job.state === STOPPED && job.finishTime >= 0)) return false;
    job.to += by;
    job.action.to += by;
    if (job.state !== RUNNING) return true;
    if (job.length >= 0) job.length = job.lastTime + (Math.abs(job.to - job.value) * 1000) / job.maxVelocity;
    if (job instanceof SmoothedJob) {
      job.initialVelocity = job.trackVelocity;
      job.init();
    }
    return true;
  }
  const action = job.actions?.find((action) => action.property === property);
  if (!action) return false;
  if (job.state === STOPPED) {
    // Still to come, and it starts from where the item is then.
    action.to += by;
    return !job.sourced;
  }
  // The rest is added evenly to what its curve says: a curve begun anew
  // would stop the item on its way.
  if (!job.bent) {
    const update = job.updateTime;
    let last = job.time;
    job.bent = new Map();
    job.updateTime = (time) => {
      for (const [action, bent] of job.bent) {
        if (time < last || time >= job.length) {
          action.from = bent.from;
          action.to = bent.to;
          job.bent.delete(action);
        } else {
          action.from += bent.rate * (time - last);
          action.to += bent.rate * (time - last);
        }
      }
      last = time;
      update.call(job, time);
    };
  }
  let bent = job.bent.get(action);
  if (!bent) job.bent.set(action, (bent = { from: action.from, to: action.to, rate: 0 }));
  bent.to += by;
  bent.rate = (bent.to - action.to) / (job.length - job.time);
  return true;
}

// An animator draws the item, whatever the item says: no more on this axis.
function undraw(job, { object, key }) {
  job.children?.forEach((child) => undraw(child, { object, key }));
  if (!(job instanceof DrawnJob)) return;
  const index = job.actions.findIndex((action) => action.property.is(object, key));
  if (index < 0) return;
  job.actions.splice(index, 1);
  job.at?.splice(index, 1);
  draw(object, key, undefined);
}

// The place of an item is another, and no transition is for that. As in
// Qt, one on its way is there `atOnce` where that is a change of the rows or
// of what a positioner arranges; the rest of its transition goes on. Where
// the view laid the same rows out anew, it goes there in the time it has
// left.
function sendTo(item, to, atOnce) {
  const run = runs.get(item);
  if (!run) return;
  if (run.rests) {
    if (run.changes.some((change, index) => change.to !== to[index])) letGo(run);
    return;
  }
  run.changes.forEach((change, index) => {
    if (change.to === to[index]) return;
    const shown = shownOf(change);
    const arrived = shown.value === change.to;
    const by = to[index] - change.to;
    change.to = to[index];
    if (!shown.held) return;
    if (atOnce && run.job) {
      undraw(run.job, change.property);
      shown.release(false);
      return;
    }
    run.moved = true;
    if (!(run.job && bend(run.job, change.property, by)) && arrived) shown.show(change.to);
  });
}

function begin(run, transition, told) {
  try {
    start(run, transition, told);
  } catch (error) {
    // The item is at its place at once, or gone, and the others go on.
    reportError(error);
    if (runs.get(run.item) !== run) return;
    run.moved = true;
    over(run);
  }
}

function start(run, transition, told) {
  const item = run.item;
  // The script of one before it may have ended this one's item.
  if (runs.get(item) !== run) return;
  halt(run);
  run.rests = run.moved = false;
  const [x, y] = placedAt(item);
  run.changes = run.changes.map(({ property }, index) => {
    return { property, from: undefined, to: index ? y : x, shown: true, kind: 0, a: null, b: null };
  });
  transition.$told = { ...told, item, destination: { x, y } };
  // What its animations bind to it (a pause as long as the item's index)
  // is up to date as they are made.
  transition.$attached?.ViewTransition?.$tell();
  flush();
  const claimed = [];
  const job = transition.$prepare(run.changes, claimed, false, item);
  run.job = job;
  run.transition = transition;
  job.listener = {
    finished: () => {
      if (run.job === job) untrack(() => over(run));
    },
  };
  transition.$ran(true);
  job.start();
  if (run.job === job) for (const change of run.changes) if (!claimed.includes(change)) shownOf(change).release(false);
}

// What a view and a positioner have alike. The changes of one handler are
// one change, whichever of them was laid out by itself: the transitions
// begin after it, for where each item was before and is now.
class Shift {
  constructor(self) {
    this.self = self;
    // Where each item was put, before what is changing now.
    this.put = new Map();
    // Where each item was shown as this change came, once there is one.
    this.from = new Map();
    this.held = new Set();
    this.asked = false;
    // Nothing was placed yet: what is, was there from the start.
    this.populating = true;
    this.ended = false;
    runWithOwner(self.$owner, () => onCleanup(() => (this.ended = true)));
  }

  // The items to be moved by a transition are kept where they were.
  keep(planned) {
    for (const [item] of planned) {
      const from = this.from.get(item);
      if (from) this.held.add(hold(this, item, from));
    }
    if (this.asked) return;
    this.asked = true;
    later(() => untrack(() => this.settle()));
  }

  settle() {
    this.asked = false;
    if (this.ended) return;
    const { from, held } = this;
    const planned = this.plan();
    this.held = new Set();
    this.from = new Map();
    this.done();
    const going = [];
    for (const [item, transition, told] of planned) {
      // A transition may be there only since the items were placed.
      const run = runs.get(item) ?? (from.has(item) && hold(this, item, from.get(item)));
      if (!run || run.by !== this) continue;
      held.delete(run);
      going.push([run, transition, told]);
    }
    // Kept for a transition that is no longer for it.
    for (const run of held) if (runs.get(run.item) === run && !run.job) letGo(run);
    for (const [run, transition, told] of going) begin(run, transition, told);
    flush();
  }
}

// `targets` is `[item, index]` for each item the change was of.
const tell = (index, targets) => ({ index, targetIndexes: targets.map(([, index]) => index), targetItems: targets.map(([item]) => item) });

// --- Positioners and arrangements.

class Placed extends Shift {
  constructor(self) {
    super(self);
    this.items = [];
  }

  before(items) {
    for (const item of items) if (!this.from.has(item)) this.from.set(item, shownAt(item));
    // One of another positioner's is this one's now.
    for (const item of items) {
      const run = runs.get(item);
      if (run && run.by !== this) letGo(run);
    }
  }

  after(items) {
    this.items = items;
    const present = new Set(items);
    for (const item of this.put.keys()) {
      if (present.has(item)) continue;
      // One that comes back is a new one.
      this.put.delete(item);
      const run = runs.get(item);
      if (run?.by !== this) continue;
      // One that left on its way stays where it got to.
      if (item.parent !== this.self) for (const { property } of run.changes) property.slot.place(display(property.slot).value);
      letGo(run);
    }
    const planned = this.plan();
    const moving = new Set(planned.map(([item]) => item));
    for (const item of items) if (!moving.has(item)) sendTo(item, placedAt(item), true);
    // Those a Repeater makes at the start are there from the start.
    if (planned.length || this.populating) this.keep(planned);
    else if (!this.asked) {
      this.done();
      this.from = new Map();
    }
  }

  plan() {
    const { self, items, put } = this;
    const added = [];
    items.forEach((item, index) => {
      if (this.populating || !put.has(item)) added.push([item, index]);
    });
    const come = wanted(self, this.populating ? "populate" : "add");
    const move = wanted(self, "move");
    const planned = [];
    items.forEach((item, index) => {
      const was = this.populating ? undefined : put.get(item);
      const transition = was ? elsewhere(was, placedAt(item)) && move : come;
      if (transition) planned.push([item, transition, tell(index, added)]);
    });
    return planned;
  }

  done() {
    this.populating = false;
    this.put = new Map(this.items.map((item) => [item, placedAt(item)]));
  }
}

// --- Views.

// What a view's rows are to those it had before the change: runs of rows,
// each `{ at, count, moved }`, `at` the index its first row had, or -1 for
// rows that are new.
function cut(rows, index) {
  let at = 0;
  for (let run = 0; run < rows.length; run++) {
    if (at === index) return run;
    const one = rows[run];
    const head = index - at;
    if (head < one.count) {
      rows.splice(run + 1, 0, { ...one, at: one.at < 0 ? -1 : one.at + head, count: one.count - head });
      one.count = head;
      return run + 1;
    }
    at += one.count;
  }
  return rows.length;
}

function take(rows, index, count) {
  const from = cut(rows, index);
  return rows.splice(from, cut(rows, index + count) - from);
}

const isNew = (run) => run.at < 0;

// Whether the row's item is shown as the row's: an ObjectModel's object that
// another view shows by now is that one's to move.
const shows = (row) => row.$item?.$node && row.$item.$delegate === row;

class Viewed extends Shift {
  constructor(self) {
    super(self);
    this.state = self.$v;
    this.source = this.state.rows.source;
    // The runs of those whose row is no more.
    this.going = new Set();
    this.forget();
    this.listen(this.state.rows);
  }

  // Nothing has changed since the rows were last put in place.
  forget() {
    this.rows = null;
    // The runs of rows that went, and `{ item, at, from, gone }` for each
    // that had an item to take away.
    this.went = [];
    this.leaving = [];
  }

  changed(count) {
    return (this.rows ??= [{ at: 0, count, moved: false }]);
  }

  // The view's rows tell the view what the model does. This hears it too.
  listen(rows) {
    const view = rows.view;
    const { inserted, removed, moved, created, destroyed } = view;
    const content = this.self.$contentItem;
    let took = null;
    // Another model or delegate: what the last one's rows left behind goes,
    // whether or not there is a row still.
    const { remove } = rows;
    rows.remove = (index, count, reset, told) => {
      if (reset) {
        took = null;
        this.end();
        this.forget();
      }
      remove.call(rows, index, count, reset, told);
    };
    // The model was reset: as another one, where it had no rows too.
    const { cleared } = rows;
    rows.cleared = () => {
      this.source = undefined;
      cleared.call(rows);
    };
    view.inserted = (index, count) => {
      // Another model, where there were no rows of the last one.
      if (!this.rows && rows.count === count && rows.source !== this.source) this.populating = true;
      this.source = rows.source;
      if (!this.populating) {
        const all = this.changed(rows.count - count);
        all.splice(cut(all, index), 0, { at: -1, count, moved: false });
      }
      inserted(index, count);
    };
    view.moved = (from, to, count) => {
      if (!this.populating) {
        const all = this.changed(rows.count);
        const taken = take(all, from, count);
        for (const run of taken) run.moved = true;
        all.splice(cut(all, to), 0, ...taken);
      }
      moved(from, to, count);
    };
    view.removed = (index, count, gone, reset) => {
      if (reset) {
        took = null;
        this.populating = true;
      } else if (!this.populating) {
        const all = this.changed(rows.count + count);
        const taken = take(all, index, count);
        this.went.push(...taken.filter((run) => !isNew(run)));
        if (wanted(this.self, "remove")) {
          took ??= new Map();
          for (const row of gone) {
            const item = row.$item;
            if (!shows(row) || !this.inView(this.from.get(item) ?? shownAt(item), item)) continue;
            let at = row.$at - index;
            const run = taken.find((run) => at < run.count || ((at -= run.count), false));
            if (run && !isNew(run)) took.set(row, run.at + at);
          }
        }
      }
      removed(index, count, gone, reset);
    };
    view.destroyed = (row, reset) => {
      const at = took?.get(row);
      if (at === undefined) return destroyed(row, reset);
      // It is no row any more, and its item is there until its transition
      // has taken it away.
      took.delete(row);
      const item = row.$item;
      const dispose = row.$dispose;
      row.$dispose = null;
      // Where it was before the change: what changed first may have been
      // laid out by itself.
      const from = this.from.get(item) ?? shownAt(item);
      const put = this.put.get(item);
      if (put) AXES.forEach((axis, index) => slot(item, axis).place(put[index]));
      this.leaving.push({
        row,
        item,
        at,
        from,
        gone: () => {
          content.$remove(item);
          dispose?.();
        },
      });
      this.self.$released?.(this.state, row);
      this.state.dirty = true;
    };
    // One that is held where it was (delayremove.js) does not go yet.
    this.stays = (row) => took?.delete(row);
    // It goes only now.
    this.leaves = (row) => {
      took = null;
      if (this.populating) return;
      this.changed(rows.count);
      if (wanted(this.self, "remove") && this.inView(shownAt(row.$item), row.$item)) took = new Map([[row, -1]]);
    };
    view.created = (row) => {
      const item = row.$item;
      if (item?.$node && (this.populating || this.rows)) this.from.set(item, shownAt(item));
      created(row);
    };
  }

  // An ObjectModel's object may be another row's by now, of this view or of
  // another.
  own() {
    this.leaving = this.leaving.filter(({ item, row }) => item.$delegate === row);
    return this.leaving;
  }

  // Those that were to be taken away are, at once, and those on their way.
  end() {
    for (const { item, gone } of this.own()) {
      const run = runs.get(item);
      if (run) letGo(run);
      gone();
    }
    this.leaving = [];
    for (const run of [...this.going]) {
      letGo(run);
      run.gone();
    }
  }

  // Whether the item is seen where it is at `at`.
  inView([x, y], item) {
    const self = this.self;
    const left = x - self.contentX;
    const top = y - self.contentY;
    return left < self.width && left + item.width > 0 && top < self.height && top + item.height > 0;
  }

  // The rows there are items for, first to last.
  live() {
    return [...this.state.rows.live.values()].filter(shows).sort((one, other) => one.$index - other.$index);
  }

  before() {
    if (!this.populating && !this.rows) return;
    for (const { $item: item } of this.live()) if (!this.from.has(item)) this.from.set(item, shownAt(item));
  }

  after() {
    // It is laid out once more, now.
    if (this.state.dirty) return;
    // One whose row came into view as others went is on its way with them.
    if (this.rows && !this.state.grid) {
      let by = null;
      for (const { $item: item } of this.live()) {
        const to = placedAt(item);
        const was = this.put.get(item);
        const run = this.runAt(item.$delegate.$index);
        if (isNew(run) || run.moved) continue;
        if (was) by = [was[0] - to[0], was[1] - to[1]];
        else if (by) {
          const from = [to[0] + by[0], to[1] + by[1]];
          this.put.set(item, from);
          this.from.set(item, from);
        }
      }
    }
    const planned = this.plan();
    const moving = new Set(planned.map(([item]) => item));
    const held = this.state.rows.$held?.kept.map(({ row }) => row) ?? [];
    for (const { $item: item } of [...this.live(), ...held]) if (!moving.has(item)) sendTo(item, placedAt(item), this.rows !== null);
    // One that starts with no rows is given its first as any others.
    if (planned.length || this.rows || (this.populating && this.state.rows.count)) this.keep(planned);
    else this.done();
  }

  // The run of rows that the one at `index` is in.
  runAt(index) {
    return this.rows.find((run) => index < run.count || ((index -= run.count), false));
  }

  plan() {
    const { self, put } = this;
    const live = this.live();
    if (this.populating) {
      const populate = wanted(self, "populate");
      const targets = live.filter(({ $item: item }) => this.inView(placedAt(item), item)).map((row) => [row.$item, row.$index]);
      return populate ? targets.map(([item, index]) => [item, populate, tell(index, targets)]) : [];
    }
    if (!this.rows) return [];
    const added = [];
    const moved = [];
    const others = [];
    for (const row of live) {
      const item = row.$item;
      const run = this.runAt(row.$index);
      const was = put.get(item);
      // Qt moves what is seen where it goes, or was where it comes from.
      if (!this.inView(placedAt(item), item) && !(was && this.inView(was, item))) continue;
      if (isNew(run)) added.push([item, row.$index]);
      else if (was && elsewhere(was, placedAt(item))) (run.moved ? moved : others).push([item, row.$index]);
    }
    const lost = this.lost();
    // What the others make room for: one that moved before one that came,
    // and that before one that went.
    const [cause, targets] = this.rows.some((run) => run.moved && !isNew(run)) ? ["move", moved] : this.rows.some(isNew) ? ["add", added] : ["remove", lost];
    const planned = [];
    const plan = (items, transition, targets) => {
      if (transition) for (const [item, index] of items) planned.push([item, transition, tell(index, targets)]);
    };
    plan(added, wanted(self, "add"), added);
    plan(moved, wanted(self, "move"), moved);
    plan(others, wanted(self, `${cause}Displaced`, "displaced"), targets);
    planned.sort((one, other) => one[2].index - other[2].index);
    plan(lost, wanted(self, "remove"), lost);
    return planned;
  }

  // The items of the rows that went, the last first, each with the index
  // it had less the rows that went in the runs before its own.
  lost() {
    const went = this.went.slice().sort((one, other) => one.at - other.at);
    const index = (at) => {
      let before = 0;
      let run = 0;
      let end = -1;
      for (const { at: first, count } of went) {
        if (first > at) break;
        if (first !== end) {
          before += run;
          run = 0;
        }
        run += count;
        end = first + count;
      }
      return at - before;
    };
    return this.own().map(({ item, at }) => [item, at]).sort((one, other) => other[1] - one[1]).map(([item, at]) => [item, index(at)]);
  }

  done() {
    this.populating = false;
    this.source = this.state.rows.source;
    this.put = new Map(this.live().map(({ $item: item }) => [item, placedAt(item)]));
    const leaving = this.own();
    this.forget();
    if (!leaving.length) return;
    const taken = wanted(this.self, "remove");
    for (const { item, from, gone } of leaving) {
      if (!taken) {
        gone();
        continue;
      }
      const run = hold(this, item, from);
      this.going.add(run);
      run.gone = () => {
        this.going.delete(run);
        gone();
      };
    }
  }
}

// An ObjectModel's object that is shown, again or by another view, is
// where that has it: what moved it, or was taking it away, stops, as in Qt.
const { row } = Rows.prototype;
Rows.prototype.row = function (index) {
  const item = this.live.has(index) ? null : this.source?.$objects?.[index];
  const run = item && runs.get(item);
  if (run) {
    letGo(run);
    run.gone?.();
  }
  return row.call(this, index);
};

// Called on a view with nothing, on a positioner with its items, and on an
// arrangement with what it puts where, each with its `item`.
Item.proto.$placing = function (placed) {
  const items = placed?.map((one) => (one.$type ? one : one.item));
  const shift = (this.$shift ??= items ? new Placed(this) : new Viewed(this));
  untrack(() => shift.before(items));
  return () => untrack(() => shift.after(items));
};
