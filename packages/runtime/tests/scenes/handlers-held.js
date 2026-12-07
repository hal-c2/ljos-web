// What a handler does with a point it holds when it is turned off, or when
// another button comes down or goes up while the point is held; and that a
// handler that only watches a press leaves the page's own to it. Measured
// on Qt 6.11.2 with the same items (handlers.spec.js).
//
// Item {
//     width: 400; height: 300
//     TextInput {
//         id: field; width: 200; height: 60; text: "field"
//         onActiveFocusChanged: log.push(`field focus ${activeFocus}`)
//         PointHandler { onActiveChanged: log.push(`pf active ${active}`) }
//         // What lies over the field and takes no press, as a style's
//         // placeholder does.
//         Text { x: 100; width: 100; height: 60; text: "hint" }
//     }
//     Rectangle {
//         x: 200; width: 100; height: 100; color: "plum"
//         PointHandler { onActiveChanged: log.push(`pa active ${active}`) }
//         PointHandler { onActiveChanged: log.push(`pb active ${active}`) }
//     }
//     Rectangle {
//         x: 300; width: 100; height: 100; color: "teal"
//         PointHandler {
//             id: off
//             onActiveChanged: log.push(`off active ${active}`)
//             onTranslationChanged: log.push(`off tr ${translation.x},${translation.y}`)
//             onPointChanged: log.push(`off point ${point.position.x},${point.position.y}`)
//             onGrabChanged: (transition, point) => log.push(`off grab ${transition}`)
//         }
//     }
//     Item {
//         y: 100; width: 100; height: 100
//         MouseArea {
//             anchors.fill: parent
//             onPressed: log.push("ma2 pressed"); onReleased: log.push("ma2 released")
//             onPositionChanged: log.push("ma2 moved")
//         }
//         Item {
//             anchors.fill: parent; z: 2
//             PointHandler {
//                 id: poff
//                 onActiveChanged: log.push(`poff active ${active}`)
//                 onGrabChanged: (transition, point) => log.push(`poff grab ${transition}`)
//             }
//         }
//     }
//     Rectangle {
//         x: 100; y: 100; width: 100; height: 100; color: "gold"
//         TapHandler {
//             id: tap
//             onTapped: log.push("tap tapped"); onPressedChanged: log.push(`tap pressed ${pressed}`)
//             onGrabChanged: (transition, point) => log.push(`tap grab ${transition}`)
//         }
//     }
//     Rectangle {
//         x: 200; y: 100; width: 100; height: 100; color: "khaki"
//         TapHandler {
//             id: tap2; gesturePolicy: TapHandler.WithinBounds
//             onTapped: log.push("tap2 tapped"); onPressedChanged: log.push(`tap2 pressed ${pressed}`)
//             onGrabChanged: (transition, point) => log.push(`tap2 grab ${transition}`)
//         }
//     }
//     Rectangle {
//         x: 300; y: 100; width: 100; height: 100; color: "navy"
//         DragHandler {
//             id: drag
//             onActiveChanged: log.push(`drag active ${active}`)
//             onGrabChanged: (transition, point) => log.push(`drag grab ${transition}`)
//             onTranslationChanged: log.push(`drag tr ${activeTranslation.x}`)
//         }
//     }
//     Rectangle {
//         y: 200; width: 100; height: 100; color: "tomato"
//         PointHandler {
//             onActiveChanged: log.push(`chord active ${active}`)
//             onGrabChanged: (transition, point) => log.push(`chord grab ${transition}`)
//         }
//     }
//     Rectangle {
//         x: 100; y: 200; width: 100; height: 100; color: "olive"
//         PointHandler {
//             acceptedButtons: Qt.LeftButton | Qt.RightButton
//             onActiveChanged: log.push(`both active ${active}`)
//             onGrabChanged: (transition, point) => log.push(`both grab ${transition}`)
//         }
//     }
//     Item {
//         x: 200; y: 200; width: 100; height: 100
//         MouseArea {
//             anchors.fill: parent; acceptedButtons: Qt.LeftButton | Qt.RightButton
//             onPressed: (mouse) => log.push(`ma pressed ${mouse.button}`)
//             onReleased: (mouse) => log.push(`ma released ${mouse.button}`)
//         }
//         Item {
//             anchors.fill: parent; z: 2
//             PointHandler {
//                 onActiveChanged: log.push(`over active ${active}`)
//                 onGrabChanged: (transition, point) => log.push(`over grab ${transition}`)
//             }
//         }
//     }
//     // Taps that have the point for their own, as tap2 has.
//     Rectangle {
//         x: 300; y: 200; width: 100; height: 50; color: "salmon"
//         TapHandler {
//             id: rwb; gesturePolicy: TapHandler.ReleaseWithinBounds
//             onTapped: log.push("rwb tapped"); onPressedChanged: log.push(`rwb pressed ${pressed}`)
//             onGrabChanged: (transition, point) => log.push(`rwb grab ${transition}`)
//         }
//     }
//     Rectangle {
//         x: 300; y: 250; width: 100; height: 50; color: "sienna"
//         TapHandler {
//             id: dwb; gesturePolicy: TapHandler.DragWithinBounds
//             onTapped: log.push("dwb tapped"); onPressedChanged: log.push(`dwb pressed ${pressed}`)
//             onGrabChanged: (transition, point) => log.push(`dwb grab ${transition}`)
//         }
//     }
// }
import { $object } from "ljos-web/object";
import { clock, DragHandler, Item, MouseArea, PointHandler, Rectangle, TapHandler, Text, TextInput } from "ljos-web/QtQuick";
import { make } from "../scene.js";

export const objects = { log: [], clock };

const filling = (props) => {
  const self = $object();
  return {
    $self: self,
    get anchors$fill() {
      return self.parent;
    },
    ...props,
  };
};

// A PointHandler that says when it is active and what grabs it has, as `name`.
const says = (log, name, props = {}) => {
  const self = props.$self ?? $object();
  return make(PointHandler, {
    $self: self,
    ...props,
    onActiveChanged: () => log.push(`${name} active ${self.active}`),
    onGrabChanged: (transition) => log.push(`${name} grab ${transition}`),
  });
};

// A TapHandler that says what it does, as `name`.
const taps = (log, name, self, props = {}) =>
  make(TapHandler, {
    $self: self,
    ...props,
    onTapped: () => log.push(`${name} tapped`),
    onPressedChanged: () => log.push(`${name} pressed ${self.pressed}`),
    onGrabChanged: (transition) => log.push(`${name} grab ${transition}`),
  });

export default function HandlersHeld() {
  clock.stop();
  for (const name of ["field", "off", "poff", "tap", "tap2", "rwb", "dwb", "drag"]) objects[name] = $object();
  const { log, field, off, poff, tap, tap2, rwb, dwb, drag } = objects;

  return make(Item, { width: 400, height: 300 }, () => [
    make(TextInput, { $self: field, width: 200, height: 60, text: "field", onActiveFocusChanged: () => log.push(`field focus ${field.activeFocus}`) }, () => {
      const self = $object();
      return [
        make(PointHandler, { $self: self, onActiveChanged: () => log.push(`pf active ${self.active}`) }),
        make(Text, { x: 100, width: 100, height: 60, text: "hint" }),
      ];
    }),
    make(Rectangle, { x: 200, width: 100, height: 100, color: "plum" }, () => {
      const pa = $object();
      const pb = $object();
      return [
        make(PointHandler, { $self: pa, onActiveChanged: () => log.push(`pa active ${pa.active}`) }),
        make(PointHandler, { $self: pb, onActiveChanged: () => log.push(`pb active ${pb.active}`) }),
      ];
    }),
    make(Rectangle, { x: 300, width: 100, height: 100, color: "teal" }, () => [
      make(PointHandler, {
        $self: off,
        onActiveChanged: () => log.push(`off active ${off.active}`),
        onTranslationChanged: () => log.push(`off tr ${off.translation.x},${off.translation.y}`),
        onPointChanged: () => log.push(`off point ${off.point.position.x},${off.point.position.y}`),
        onGrabChanged: (transition) => log.push(`off grab ${transition}`),
      }),
    ]),
    make(Item, { y: 100, width: 100, height: 100 }, () => [
      make(
        MouseArea,
        filling({
          onPressed: () => log.push("ma2 pressed"),
          onReleased: () => log.push("ma2 released"),
          onPositionChanged: () => log.push("ma2 moved"),
        }),
      ),
      make(Item, filling({ z: 2 }), () => [says(log, "poff", { $self: poff })]),
    ]),
    make(Rectangle, { x: 100, y: 100, width: 100, height: 100, color: "gold" }, () => [taps(log, "tap", tap)]),
    make(Rectangle, { x: 200, y: 100, width: 100, height: 100, color: "khaki" }, () => [
      taps(log, "tap2", tap2, {
        get gesturePolicy() {
          return TapHandler.WithinBounds;
        },
      }),
    ]),
    make(Rectangle, { x: 300, y: 100, width: 100, height: 100, color: "navy" }, () => [
      make(DragHandler, {
        $self: drag,
        onActiveChanged: () => log.push(`drag active ${drag.active}`),
        onGrabChanged: (transition) => log.push(`drag grab ${transition}`),
        onTranslationChanged: () => log.push(`drag tr ${drag.activeTranslation.x}`),
      }),
    ]),
    make(Rectangle, { y: 200, width: 100, height: 100, color: "tomato" }, () => [says(log, "chord")]),
    make(Rectangle, { x: 100, y: 200, width: 100, height: 100, color: "olive" }, () => [says(log, "both", { acceptedButtons: 3 })]),
    make(Item, { x: 200, y: 200, width: 100, height: 100 }, () => [
      make(
        MouseArea,
        filling({
          acceptedButtons: 3,
          onPressed: (mouse) => log.push(`ma pressed ${mouse.button}`),
          onReleased: (mouse) => log.push(`ma released ${mouse.button}`),
        }),
      ),
      make(Item, filling({ z: 2 }), () => [says(log, "over")]),
    ]),
    make(Rectangle, { x: 300, y: 200, width: 100, height: 50, color: "salmon" }, () => [
      taps(log, "rwb", rwb, {
        get gesturePolicy() {
          return TapHandler.ReleaseWithinBounds;
        },
      }),
    ]),
    make(Rectangle, { x: 300, y: 250, width: 100, height: 50, color: "sienna" }, () => [
      taps(log, "dwb", dwb, {
        get gesturePolicy() {
          return TapHandler.DragWithinBounds;
        },
      }),
    ]),
  ]);
}
