// What a TreeView shows of a tree model: the rows that are shown, one under
// another, as the rows of a table. A row is shown when it is under the
// view's root and every row above it is expanded.
//
// A row is named by its path, the rows above it from the model's root and
// its own, so that what is expanded stays expanded as rows come and go
// around it, as Qt's persistent indexes keep it.
import { EVERYWHERE, Table } from "./cells.js";
import { modelIndex, touch, track } from "./model.js";
import { untrack } from "#kernel";

const NOWHERE = modelIndex(null, -1);

// What a delegate is told of its row by a tree. A delegate that does not
// require them does not see them, as in Qt: they are not roles of the
// model, nor names in the delegate's scope.
const TREE = new Set(["treeView", "isTreeNode", "hasChildren", "expanded", "depth"]);

const named = (path) => path.join("/");

const under = (path, above) => path.length > above.length && above.every((row, at) => path[at] === row);

// A cell's data, with what the tree says of its row.
const TRAPS = {
  has: (cell, name) => !TREE.has(name) && name in cell,
  get(cell, name, receiver) {
    // A delegate that has no property of the name did not require it:
    // the name is nothing to it. One that is still being made reads it
    // only for a property it declares.
    if (TREE.has(name)) {
      const item = cell.$item;
      return item && !(name in item) ? undefined : cell.$of.told(cell, name);
    }
    // `model` is the cell's roles alone.
    if (name === "model") return cell;
    return Reflect.get(cell, name, receiver);
  },
};

export class TreeTable extends Table {
  constructor(view, source, root) {
    super(view, source);
    this.root = root?.valid ? root : NOWHERE;
    // The rows shown, each `{ index, parent, depth, path, name }`, and the
    // row each is by its name.
    this.shown = [];
    this.rowOf = new Map();
    // The paths of the rows that are expanded, by name: also those that are
    // not shown, under a row that is collapsed.
    this.open = new Map();
    this.listener = null;
    this.build();
  }

  // The rows above an index from the model's root, and its own.
  pathOf(index) {
    const path = [];
    const source = this.source;
    untrack(() => {
      for (let at = index; at?.valid; at = at.parent ?? source.parent?.(at)) path.unshift(at.row);
    });
    return path;
  }

  build() {
    const source = this.source;
    const shown = [];
    const rowOf = new Map();
    const walk = (parent, path, depth) => {
      const count = Number(source.rowCount(parent)) || 0;
      for (let row = 0; row < count; row++) {
        const index = source.index(row, 0, parent);
        const at = [...path, row];
        const name = named(at);
        rowOf.set(name, shown.length);
        shown.push({ index, parent, depth, path: at, name });
        if (this.open.has(name)) walk(index, at, depth + 1);
      }
    };
    untrack(() => walk(this.root, this.pathOf(this.root), 0));
    this.shown = shown;
    this.rowOf = rowOf;
  }

  // Builds the rows again after `move` has said where each row now is in
  // the model, by its path, or that it is gone (null), and tells the view
  // where each row it had now is.
  rebuild(move = (path) => path) {
    const open = new Map();
    for (const path of this.open.values()) {
      const now = move(path);
      if (now) open.set(named(now), now);
    }
    this.open = open;
    const before = this.shown.map((entry) => {
      const now = move(entry.path);
      return now ? named(now) : null;
    });
    this.build();
    touch(this, "tree");
    this.listener?.rows((row) => {
      const name = before[row];
      return name == null ? -1 : (this.rowOf.get(name) ?? -1);
    });
  }

  // Rows under `parent` that came, went or moved: `shift` gives where a
  // row under it now is, or -1.
  shifted(parent, shift) {
    const above = this.pathOf(parent);
    const at = above.length;
    this.rebuild((path) => {
      if (!under(path, above)) return path;
      const row = shift(path[at]);
      if (row < 0) return null;
      if (row === path[at]) return path;
      const now = path.slice();
      now[at] = row;
      return now;
    });
  }

  rows() {
    return this.shown.length;
  }

  at(row, column) {
    const entry = this.shown[row];
    if (!entry) return NOWHERE;
    if (column === 0) return entry.index;
    const source = this.source;
    return untrack(() => source.index(entry.path[entry.path.length - 1], column, entry.parent));
  }

  index(row, column) {
    return this.at(row, column);
  }

  // The row an index of the model is shown at, or -1.
  rowAt(index) {
    if (!index?.valid || index.model !== this.source) return -1;
    return this.rowOf.get(named(this.pathOf(index))) ?? -1;
  }

  hasChildren(index) {
    const source = this.source;
    return untrack(() => (typeof source.hasChildren === "function" ? Boolean(source.hasChildren(index)) : Number(source.rowCount(index)) > 0));
  }

  // A row's rows are asked for when it is expanded, of a model that reads
  // them only then.
  readUnder(index) {
    const source = this.source;
    untrack(() => {
      if (source.canFetchMore?.(index)) source.fetchMore?.(index);
    });
  }

  // What the tree says of a cell's row.
  told(cell, name) {
    if (name === "treeView") return cell.$view;
    track(cell, "at");
    track(this, "tree");
    if (name === "isTreeNode") return cell.$column === 0;
    const entry = this.shown[cell.$row];
    if (name === "depth") return entry?.depth ?? 0;
    if (!entry) return false;
    return name === "expanded" ? this.open.has(entry.name) : this.hasChildren(entry.index);
  }

  cell(row, column) {
    return new Proxy(super.cell(row, column), TRAPS);
  }

  isExpanded(row) {
    const entry = this.shown[row];
    return Boolean(entry) && this.open.has(entry.name);
  }

  depth(row) {
    return this.shown[row]?.depth ?? -1;
  }

  // Whether the row was not expanded before.
  expand(row) {
    const entry = this.shown[row];
    if (!entry || this.open.has(entry.name)) return false;
    this.open.set(entry.name, entry.path);
    this.readUnder(entry.index);
    this.rebuild();
    return true;
  }

  collapse(row) {
    const entry = this.shown[row];
    if (!entry || !this.open.delete(entry.name)) return false;
    this.rebuild();
    return true;
  }

  // Expands the rows under `index` that have rows under them, `depth`
  // levels down (all of them when it is negative).
  deepen(index, path, depth) {
    if (depth === 0) return;
    const source = this.source;
    const count = untrack(() => Number(source.rowCount(index)) || 0);
    for (let row = 0; row < count; row++) {
      const child = untrack(() => source.index(row, 0, index));
      if (!this.hasChildren(child)) continue;
      const at = [...path, row];
      this.open.set(named(at), at);
      this.readUnder(child);
      this.deepen(child, at, depth - 1);
    }
  }

  // Qt's `expandRecursively(row, depth)`: row -1 is every row at the top.
  expandRecursively(row, depth) {
    if (row < 0) this.deepen(this.root, this.pathOf(this.root), depth < 0 ? -1 : depth);
    else {
      const entry = this.shown[row];
      if (!entry || !this.hasChildren(entry.index)) return false;
      this.open.set(entry.name, entry.path);
      this.readUnder(entry.index);
      this.deepen(entry.index, entry.path, depth < 0 ? -1 : depth - 1);
    }
    this.rebuild();
    return true;
  }

  collapseRecursively(row) {
    if (row < 0) this.open.clear();
    else {
      const entry = this.shown[row];
      if (!entry) return false;
      for (const [name, path] of [...this.open]) if (name === entry.name || under(path, entry.path)) this.open.delete(name);
    }
    this.rebuild();
    return true;
  }

  // Expands every row above an index, under the root. Gives the row of the
  // first of them, and how many there are, or null when there are none.
  expandTo(index) {
    if (!index?.valid || index.model !== this.source) return null;
    const root = this.pathOf(this.root);
    const path = this.pathOf(index);
    if (!under(path, root)) return null;
    const source = this.source;
    let parent = this.root;
    let count = 0;
    for (let at = root.length + 1; at < path.length; at++) {
      const above = path.slice(0, at);
      parent = untrack(() => source.index(above[above.length - 1], 0, parent));
      this.open.set(named(above), above);
      this.readUnder(parent);
      count++;
    }
    if (!count) return null;
    this.rebuild();
    return [this.rowOf.get(named(path.slice(0, root.length + 1))) ?? -1, count];
  }

  // Another root: the rows under it, from the top.
  reroot(index) {
    this.root = index?.valid ? index : NOWHERE;
    this.build();
    touch(this, "tree");
    this.listener?.reset();
  }

  heard(listener) {
    this.listener = listener;
    const plain = super.heard(listener);
    const count = (first, last) => last - first + 1;
    return {
      ...plain,
      modelReset: () => {
        this.learn();
        this.open.clear();
        this.build();
        touch(this, "tree");
        listener.reset();
      },
      rowsInserted: (parent, first, last) => {
        this.learn();
        this.shifted(parent, (row) => (row >= first ? row + count(first, last) : row));
      },
      rowsRemoved: (parent, first, last) => this.shifted(parent, (row) => (row < first ? row : row <= last ? -1 : row - count(first, last))),
      rowsMoved: (parent, first, last, destination, before) => {
        // Rows that went under another row are found again where they
        // now are; what was expanded under them is not.
        if (this.pathOf(parent).join("/") !== this.pathOf(destination).join("/")) return this.layout();
        const to = before > first ? before - count(first, last) : before;
        this.shifted(parent, (row) => {
          if (row >= first && row <= last) return to + row - first;
          if (row > last && row < before) return row - count(first, last);
          if (row >= before && row < first) return row + count(first, last);
          return row;
        });
      },
      layoutChanged: () => this.layout(),
      dataChanged: (from, to, roles) => {
        if (!from?.valid || !to?.valid) return listener.data(EVERYWHERE);
        const above = named(this.pathOf(from).slice(0, -1));
        const within = (row, column) => {
          const entry = this.shown[row];
          if (!entry || named(entry.path.slice(0, -1)) !== above) return false;
          const at = entry.path[entry.path.length - 1];
          return at >= from.row && at <= to.row && column >= from.column && column <= to.column;
        };
        listener.data(within, this.rolesNamed(roles));
      },
    };
  }

  // Anything may be anywhere.
  layout() {
    this.build();
    touch(this, "tree");
    this.listener?.moved();
  }
}
