// DelegateChooser: a delegate that is one of several, chosen for each row by
// the first of its choices the row matches. As ljos-ui's
// features/models/delegate-chooser.feature has Qt 6.11 do it: a choice
// matches by the row's index and by the value of the chooser's `role`; a
// row is given the choice's delegate when it is made, and again when that
// role is written (model.js's `Rows.changed`), but not when it moves.
//
// A view takes one where it takes a component: what it makes a row with is
// the chooser's `$chooses` (model.js's `componentOf`).
import { contents, defineType, QtObject, slot } from "../object.ts";
import { componentOf } from "./model.js";
import { untrack } from "#kernel";

// `row` and `index` are one: the row a choice is for, -1 for any. A table's
// `column` is 0 in a list.
export const DelegateChoice = defineType("DelegateChoice", QtObject, {
  properties: { roleValue: undefined, row: -1, index: -1, column: -1, delegate: null },
});

const isObject = (value) => value !== null && typeof value === "object";

// Qt compares a role's value as variants, which convert a number and the
// text of it into one another.
const same = (one, other) => one === other || (!isObject(one) && !isObject(other) && one != null && other != null && one == other);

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

export const DelegateChooser = defineType("DelegateChooser", QtObject, {
  properties: { role: "", choices: [] },
  setup(self) {
    // One function for as long as the chooser lasts: a view that is given
    // the chooser again does not start its rows again.
    const chooses = (row) => {
      const component = choose(self, row);
      return typeof component === "function" ? component(row) : null;
    };
    chooses.$chooser = self;
    self.$chooses = chooses;
  },
  // Its children are its choices.
  adopt(self, props) {
    slot(self, "choices").provide(contents(props).filter((child) => child?.$type?.chain.includes(DelegateChoice)));
  },
});
