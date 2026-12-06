// DelegateChooser: a delegate that is one of several, chosen for each row by
// the first of its choices the row matches. As ljos-ui's
// features/models/delegate-chooser.feature has Qt 6.11 do it: a choice
// matches by the row's index and by the value of the chooser's `role`; a
// row is given the choice's delegate when it is made, and again when that
// role is written (`remake`, which model.js's `Rows.changed` asks), but not
// when it moves.
//
// A view takes one where it takes a component: what it makes a row with is
// the chooser's `$chooses` (model.js's `componentOf`).
import { contents, defineType, instantiate, QtObject, slot } from "../object.ts";
import { componentOf } from "./model.js";
import { untrack } from "#kernel";

// `row` and `index` are one: the row a choice is for, -1 for any. A table's
// `column` is 0 in a list.
export const DelegateChoice = defineType("DelegateChoice", QtObject, {
  properties: { roleValue: undefined, row: -1, index: -1, column: -1, delegate: null },
});

const isObject = (value) => value !== null && typeof value === "object";

// Qt 6.11: a choice's value and a row's are compared as variants, as
// qml6 shows it: the two are one when both read as the same whole number,
// or as the same text. A number reads as a whole number only when it is
// one, a bool as 0 or 1, a text only when it is an integer's digits with
// spaces around them (never "2.0" or "true"); as text, a bool reads as
// "true" or "false" and null as nothing. An object is only itself.
//
// A text's integer is read exactly, as the 64-bit integer Qt reads it as,
// and one past that range reads as text only: two texts past 2^53 that a
// double would round to one stay two. A number and a text's integer are
// compared as doubles, as Qt compares them.
const integer = /^\s*[+-]?\d+\s*$/;
const least = -(2n ** 63n);
const most = 2n ** 63n - 1n;
const exact = (digits) => {
  const value = BigInt(digits.trim());
  return value >= least && value <= most ? value : undefined;
};
const whole = (value) =>
  typeof value === "number" ? (Number.isInteger(value) ? value : undefined)
  : typeof value === "boolean" ? Number(value)
  : typeof value === "string" && integer.test(value) ? exact(value)
  : undefined;
const sameWhole = (one, other) => {
  const first = whole(one);
  const second = whole(other);
  if (first === undefined || second === undefined) return false;
  return typeof first === typeof second ? first === second : Number(first) === Number(second);
};
const text = (value) => (value == null ? "" : isObject(value) ? undefined : String(value));
const sameText = (one, other) => {
  const first = text(one);
  return first !== undefined && first === text(other);
};
const same = (one, other) => one === other || (!isObject(one) && !isObject(other) && (sameWhole(one, other) || sameText(one, other)));

// What a row has for `role`: one of its roles, a property of its modelData,
// or, with no role, the modelData itself.
function valueOf(row, role) {
  if (!role) return row.modelData;
  if (role in row) return row[role];
  const data = row.modelData;
  return isObject(data) ? data[role] : data;
}

function matches(choice, row, value) {
  const at = choice.row >= 0 ? choice.row : choice.index;
  if (at >= 0 && at !== row.$index) return false;
  if (choice.column > 0) return false;
  const wanted = choice.roleValue;
  return wanted === undefined || same(wanted, value);
}

function choose(self, row) {
  return untrack(() => {
    const value = valueOf(row, self.role);
    const choice = self.choices.find((each) => matches(each, row, value));
    return componentOf(choice?.delegate) ?? null;
  });
}

// A row's roles were written. A chooser that chooses by one of them chooses
// again, and the row's object is made anew, the same choice or not, as
// Qt 6.11 does; one with no role, or another role, keeps it, and the
// index a row moves to it does not choose by. A view
// that cannot put a new object in an old one's place (`remade`) keeps the
// old.
function remake(self, rows, index, names) {
  if (!rows.view.remade) return;
  const row = rows.live.get(index);
  if (!row) return;
  const role = untrack(() => self.role);
  if (!names.includes(role)) return;
  const old = row.$item;
  const dispose = row.$dispose;
  const made = instantiate(rows.make, row, rows.view.parent(), rows.view.owner);
  // Making it can run what takes the row away (a Component.onCompleted
  // outside a flush): the old object went with the row, and the new one
  // has no row to be in.
  if (row.$index < 0) return void made.dispose();
  row.$item = made.object;
  row.$dispose = made.dispose;
  rows.view.remade(row, old);
  dispose?.();
}

export const DelegateChooser = defineType("DelegateChooser", QtObject, {
  properties: { role: "", choices: [] },
  setup(self) {
    // One function for as long as the chooser lasts: a view that is given
    // the chooser again does not start its rows again.
    const chooses = (row) => {
      const component = choose(self, row);
      return typeof component === "function" ? component(row) : null;
    };
    chooses.$remake = (rows, index, names) => remake(self, rows, index, names);
    self.$chooses = chooses;
  },
  // Its children are its choices.
  adopt(self, props) {
    slot(self, "choices").provide(contents(props).filter((child) => child?.$type?.chain.includes(DelegateChoice)));
  },
});
