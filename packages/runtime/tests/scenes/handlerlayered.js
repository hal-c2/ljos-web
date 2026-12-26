// `objecttyped.qml`, for a test to put over a property of it (`override`)
// from a binding that makes an object whose handler is given an animation:
//
//     Rectangle { id: made; signal go; onGo: NumberAnimation { … } }
//
// As a built page makes it, where Solid's `createComponent` is the call
// itself; its development build puts an owner of the component's between.
import { $object, $starts, override } from "ljos-web/object";
import { NumberAnimation, Rectangle } from "ljos-web/QtQuick";
import Objecttyped from "./objecttyped.qml";

function made() {
  const made = $object();
  const start = $starts(made, () => NumberAnimation({ target: made, property: "x", to: 100, duration: 100 }));
  return Rectangle({ $self: made, $declare: { properties: {}, signals: ["go"] }, onGo: start, $attach: [start] });
}

window.layered = () => override(window.scene, "made", { binding: made });

export default Objecttyped;
