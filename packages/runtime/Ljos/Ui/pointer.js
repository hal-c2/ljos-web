// A face of Ljos.Ui (index.js says what a face is), in a module of its own,
// apart from the other gestures, so that only a page that names it loads
// PointHandler.
import { PointHandler } from "../../QtQuick/PointHandler.js";
import { gesture } from "./face.js";

// `PointHandler`, called `Pointer`.
export const Pointer = /* @__PURE__ */ gesture("Pointer", PointHandler);
