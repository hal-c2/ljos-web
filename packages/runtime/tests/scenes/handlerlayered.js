// `objecttyped.qml`, for a test to put over a property of it (`override`)
// from a binding that makes an object whose handler is given an animation:
//
//     Rectangle { id: made; signal go; onGo: NumberAnimation { … } }
//
// `how` is the way it is made: by calling the type, through Solid's
// `createComponent`, or by a component that makes it through another. They are
// one in a built page, where `createComponent` is the call itself; Solid's
// development build puts an owner of each component's between.
import { createComponent } from "solid-js";
import { $object, $starts, override } from "ljos-web/object";
import { NumberAnimation, Rectangle } from "ljos-web/QtQuick";
import Objecttyped from "./objecttyped.qml";

const Around = (props) => createComponent(Rectangle, props);

const ways = {
  called: (props) => Rectangle(props),
  component: (props) => createComponent(Rectangle, props),
  within: (props) => createComponent(Around, props),
};

function made(how) {
  const made = $object();
  const start = $starts(made, () => NumberAnimation({ target: made, property: "x", to: 100, duration: 100 }));
  return ways[how]({
    $self: made,
    $declare: { properties: {}, signals: ["go"] },
    get width() {
      return window.scene.pick;
    },
    onGo: start,
    $attach: [start],
  });
}

window.layered = (how) => override(window.scene, "made", { binding: () => made(how) });

export default Objecttyped;
