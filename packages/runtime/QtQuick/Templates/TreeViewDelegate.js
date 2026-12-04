// The delegate a style has for the rows of a TreeView: a TableViewDelegate
// that knows how deep its row is and whether it is expanded, for a style to
// indent it and to show an indicator that expands it.
import { defineType, derived } from "../../object.ts";
import { TableViewDelegate } from "./TableViewDelegate.js";

export const TreeViewDelegate = defineType("TreeViewDelegate", TableViewDelegate, {
  properties: {
    treeView: derived((self) => self.$cell?.$view ?? null),
    isTreeNode: derived((self) => self.$cell?.isTreeNode ?? false),
    hasChildren: derived((self) => self.$cell?.hasChildren ?? false),
    expanded: derived((self) => self.$cell?.expanded ?? false),
    depth: derived((self) => self.$cell?.depth ?? 0),
    // A style says how far a level moves a row, and the room either side.
    indentation: 0,
    leftMargin: 0,
    rightMargin: 0,
  },
});
