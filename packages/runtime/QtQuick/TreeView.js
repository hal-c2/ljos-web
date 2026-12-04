// `TreeView`: a TableView of the rows of a tree model that are shown, a
// row under the one it is in when that one is expanded. The keys move
// through the rows and expand and collapse them, and a double tap expands
// or collapses a row.
import { defineType, effect, memo } from "../object.ts";
import { tabular } from "./cells.js";
import { Key, ShiftModifier } from "./keycodes.ts";
import { modelIndex, track } from "./model.js";
import { TableView } from "./TableView.js";
import { TreeTable } from "./tree.js";
import { untrack } from "#kernel";

const NOWHERE = modelIndex(null, -1);

// QQuickTableView's EditTriggers.
const EditKeyPressed = 8;
const { SelectionDisabled, SelectRows, SelectColumns, SingleSelection, AlignTop, AlignBottom, Contain } = TableView.enums;

// What an ItemSelectionModel is told.
const ClearAndSelect = 3;
const Rows = 32;
const Columns = 64;

const tree = (self) => {
  const table = self.$table.table;
  return table instanceof TreeTable ? table : null;
};

// The current cell is another one: the selection is what Shift has made of
// it since it began, or nothing.
function go(self, row, column, extend) {
  const model = self.selectionModel;
  const t = self.$table;
  const previous = model.currentIndex;
  const index = self.index(row, column);
  const behavior = self.selectionBehavior;
  if (extend && behavior !== SelectionDisabled) {
    if (!t.anchor?.valid) t.anchor = previous?.valid ? previous : index;
    model.setCurrentIndex(index, 0);
    const from = self.rowAtIndex(t.anchor);
    const first = self.selectionMode === SingleSelection ? from : Math.min(from, row);
    const last = self.selectionMode === SingleSelection ? from : Math.max(from, row);
    const cells = [];
    for (let at = first; at <= last; at++) cells.push(self.index(at, column));
    const whole = behavior === SelectRows ? Rows : behavior === SelectColumns ? Columns : 0;
    model.select(cells, ClearAndSelect | whole);
  } else {
    t.anchor = null;
    if (behavior !== SelectionDisabled) model.clearSelection();
    model.setCurrentIndex(index, 0);
  }
}

export const TreeView = defineType("TreeView", TableView, {
  properties: {
    rootIndex: NOWHERE,
    editTriggers: EditKeyPressed,
    selectionBehavior: SelectRows,
  },
  signals: ["expanded", "collapsed"],
  methods: {
    $tabulate(source) {
      if (!tabular(source)) return TableView.proto.$tabulate.call(this, source);
      return new TreeTable(
        this,
        source,
        untrack(() => this.rootIndex),
      );
    },
    $selected(row, column) {
      return this.$table.picked().has(`${row} ${column}`);
    },
    $current(row, column) {
      const index = this.selectionModel?.currentIndex;
      if (!index?.valid) return false;
      const [at, of] = this.$table.cellOf(index);
      return at === column && of === row;
    },
    depth(row) {
      return tree(this)?.depth(row) ?? -1;
    },
    isExpanded(row) {
      return tree(this)?.isExpanded(row) ?? false;
    },
    expand(row) {
      if (tree(this)?.expand(row)) this.expanded(row, 1);
    },
    collapse(row) {
      if (tree(this)?.collapse(row)) this.collapsed(row, false);
    },
    toggleExpanded(row) {
      if (this.isExpanded(row)) this.collapse(row);
      else this.expand(row);
    },
    expandRecursively(row = -1, depth = -1) {
      if (tree(this)?.expandRecursively(row, depth)) this.expanded(row, depth);
    },
    collapseRecursively(row = -1) {
      if (tree(this)?.collapseRecursively(row)) this.collapsed(row, true);
    },
    expandToIndex(index) {
      const reached = tree(this)?.expandTo(index);
      if (reached) this.expanded(...reached);
    },
    $keyPressed(event) {
      const table = tree(this);
      const model = this.selectionModel;
      if (!table || !model || !this.keyNavigationEnabled) return;
      const index = model.currentIndex;
      const [column, row] = index?.valid ? this.$table.cellOf(index) : [-1, -1];
      const rows = table.rows();
      const extend = (event.modifiers & ShiftModifier) !== 0;
      const to = (next) => {
        go(this, next, Math.max(column, 0), extend);
        this.positionViewAtRow(next, Contain);
      };
      switch (event.key) {
        case Key.Key_Up:
        case Key.Key_Down:
          if (!rows) return;
          to(row < 0 ? 0 : Math.max(0, Math.min(rows - 1, row + (event.key === Key.Key_Up ? -1 : 1))));
          break;
        // A page is the rows in sight: the first key goes to the row at the
        // edge, the next brings the page after it into sight first.
        case Key.Key_PageDown:
          if (!rows) return;
          if (row >= 0 && row === this.bottomRow) this.positionViewAtRow(row, AlignTop);
          go(this, Math.max(this.bottomRow, 0), Math.max(column, 0), extend);
          break;
        case Key.Key_PageUp:
          if (!rows) return;
          if (row >= 0 && row === this.topRow) this.positionViewAtRow(row, AlignBottom);
          go(this, Math.max(this.topRow, 0), Math.max(column, 0), extend);
          break;
        case Key.Key_Right:
          if (row >= 0 && !table.isExpanded(row) && table.hasChildren(table.at(row, 0))) this.expand(row);
          break;
        // A row under another does not go up to it.
        case Key.Key_Left:
          if (row >= 0 && table.isExpanded(row)) this.collapse(row);
          break;
        default:
          return;
      }
      event.accepted = true;
      return true;
    },
  },
  setup(self) {
    const t = self.$table;
    t.anchor = null;
    const plain = t.cellOf;
    // An index's cell is where its row is shown, if it is.
    t.cellOf = (index) => {
      const table = tree(self);
      if (!table) return plain(index);
      track(table, "tree");
      if (!index?.valid || index.model !== t.source) return [-1, -1];
      const row = table.rowAt(index);
      return row < 0 ? [-1, -1] : [index.column, row];
    };
    t.picked = memo(() => {
      const cells = new Set();
      for (const index of self.selectionModel?.selectedIndexes ?? []) {
        const [column, row] = t.cellOf(index);
        if (row >= 0) cells.add(`${row} ${column}`);
      }
      return cells;
    }, {});
    effect(
      () => self.rootIndex,
      (index) =>
        untrack(() => {
          const table = tree(self);
          if (table && table.root !== (index?.valid ? index : NOWHERE)) table.reroot(index);
        }),
    );
    // Qt's TreeView expands or collapses a row tapped twice.
    t.tap.doubleTapped.connect((point) =>
      untrack(() => {
        if (!self.pointerNavigationEnabled) return;
        const cell = self.cellAtPosition(point.position.x, point.position.y);
        if (cell.y >= 0) self.toggleExpanded(cell.y);
      }),
    );
  },
});
