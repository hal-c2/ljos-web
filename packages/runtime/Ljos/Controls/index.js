// What Ljos.Controls has that draws nothing, the same types in every look
// (ljos-ui's `ljos_controls::ljos::TEMPLATES` and the dialogs it names a
// second time): its QML, Ljós's own and Basic's, is in `controls/Ljos`,
// which the Vite plugin puts together with these. `Overlay` is what a
// popup attaches to reach its window's overlay (`parent: Overlay.overlay`).
// `AbstractControl` is Templates' `Control`: `Control` is the drawn one.
// `AbstractButton` and `Container` are Basic's files, which size them by
// their parts.
// `Appearance` is Ljos.Design's: every look's module has it, so a file
// names it by the look it imports alone.
import { absent } from "../../object.ts";

export {
  Action,
  ActionGroup,
  ButtonGroup,
  Calendar,
  CalendarModel,
  ContextMenu,
  Control as AbstractControl,
  Overlay,
  SplitHandle,
} from "../../QtQuick/Templates/index.js";
export { ColorDialog, FileDialog, FolderDialog, MessageDialog } from "../../QtQuick/Dialogs/index.js";
export { Appearance } from "../Design/index.js";
// A font picker the web has none of yet, and says so where one is used.
export const FontDialog = /* @__PURE__ */ absent("Ljos.Controls", "FontDialog");
