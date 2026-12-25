// A face of Ljos.Ui (index.js says what a face is), in a module of its own
// so that only a page that names it loads the type it faces.
import { GridView as GridViewBase } from "../../QtQuick/GridView.js";
import { ListView as ListViewBase } from "../../QtQuick/ListView.js";
import { face } from "./face.js";

// What the views have for a row that comes into them and one that goes:
// Qt's `add` and `remove` transitions.
const PASSAGES = { enter: "add", exit: "remove" };

export const ListView = /* @__PURE__ */ face("ListView", ListViewBase, PASSAGES);
export const GridView = /* @__PURE__ */ face("GridView", GridViewBase, PASSAGES);
