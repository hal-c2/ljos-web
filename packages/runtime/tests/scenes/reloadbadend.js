// What cannot be ended: one of its cleanups throws.
import { onCleanup } from "solid-js";
import { Rectangle } from "ljos-web/QtQuick";

export default function ReloadBadEnd() {
  onCleanup(() => {
    throw new Error("ended badly");
  });
  return Rectangle({ objectName: "last" });
}
