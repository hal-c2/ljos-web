// Item {
//     id: root; width: 400; height: 300
//     Rectangle {
//         id: under; width: 100; height: 100; color: "tomato"
//         PointHandler { onActiveChanged: log.push(`under active ${active}`) }
//         MouseArea { anchors.fill: parent; onPressed: log.push("ma pressed"); onClicked: log.push("ma clicked") }
//     }
//     Item {
//         x: 100; width: 100; height: 100
//         MouseArea { anchors.fill: parent; onPressed: log.push("below pressed"); onClicked: log.push("below clicked") }
//         Item { anchors.fill: parent; z: 2; PointHandler { onActiveChanged: log.push(`over active ${active}`) } }
//     }
//     Rectangle {
//         x: 200; width: 100; height: 100; color: "gold"
//         PointHandler { onActiveChanged: log.push(`p1 active ${active}`) }
//         Rectangle { anchors.fill: parent; TapHandler { onTapped: log.push("t1 tapped") } }
//     }
//     Rectangle {
//         x: 300; width: 100; height: 100; color: "khaki"
//         PointHandler { onActiveChanged: log.push(`p3 active ${active}`) }
//         Rectangle { anchors.fill: parent; TapHandler { gesturePolicy: TapHandler.WithinBounds; onTapped: log.push("t3 tapped") } }
//     }
//     Rectangle {
//         x: 300; y: 150; width: 100; height: 100; color: "plum"
//         PointHandler { onActiveChanged: log.push(`p5a active ${active}`) }
//         PointHandler { onActiveChanged: log.push(`p5b active ${active}`) }
//         Item { anchors.fill: parent; PointHandler { onActiveChanged: log.push(`p5c active ${active}`) } }
//     }
//     Rectangle {
//         id: six; y: 150; width: 100; height: 100; color: "teal"
//         PointHandler {
//             id: follow
//             onActiveChanged: log.push(`p6 active ${active}`)
//             onTranslationChanged: log.push(`p6 tr ${translation.x},${translation.y}`)
//             onPointChanged: log.push(`p6 point ${point.position.x},${point.position.y}`)
//             onGrabChanged: (transition, point) => log.push(`p6 grab ${transition}`)
//             onCanceled: log.push("p6 canceled")
//         }
//     }
//     Rectangle {
//         x: 100; y: 150; width: 100; height: 100; color: "olive"
//         PointHandler { acceptedButtons: Qt.RightButton; onActiveChanged: log.push(`right active ${active}`) }
//     }
//     Rectangle {
//         x: 200; y: 150; width: 100; height: 100; color: "gray"
//         PointHandler { enabled: false; onActiveChanged: log.push(`off active ${active}`) }
//     }
// }
import { $object } from "ljos-web/object";
import { clock, Item, MouseArea, PointHandler, Rectangle, TapHandler } from "ljos-web/QtQuick";
import { make } from "../scene.js";

export const objects = { log: [], clock };

// A PointHandler that says when it is active, as `name`.
const says = (log, name, props = {}) => {
  const self = $object();
  return make(PointHandler, { $self: self, ...props, onActiveChanged: () => log.push(`${name} active ${self.active}`) });
};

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

export default function HandlersPoint() {
  clock.stop();
  objects.follow = $object();
  const { log, follow } = objects;

  return make(Item, { width: 400, height: 300 }, () => [
    make(Rectangle, { width: 100, height: 100, color: "tomato" }, () => [
      says(log, "under"),
      make(MouseArea, filling({ onPressed: (mouse) => log.push("ma pressed"), onClicked: (mouse) => log.push("ma clicked") })),
    ]),
    make(Item, { x: 100, width: 100, height: 100 }, () => [
      make(MouseArea, filling({ onPressed: (mouse) => log.push("below pressed"), onClicked: (mouse) => log.push("below clicked") })),
      make(Item, filling({ z: 2 }), () => [says(log, "over")]),
    ]),
    make(Rectangle, { x: 200, width: 100, height: 100, color: "gold" }, () => [
      says(log, "p1"),
      make(Rectangle, filling({}), () => [make(TapHandler, { onTapped: () => log.push("t1 tapped") })]),
    ]),
    make(Rectangle, { x: 300, width: 100, height: 100, color: "khaki" }, () => [
      says(log, "p3"),
      make(Rectangle, filling({}), () => [
        make(TapHandler, {
          get gesturePolicy() {
            return TapHandler.WithinBounds;
          },
          onTapped: () => log.push("t3 tapped"),
        }),
      ]),
    ]),
    make(Rectangle, { x: 300, y: 150, width: 100, height: 100, color: "plum" }, () => [
      says(log, "p5a"),
      says(log, "p5b"),
      make(Item, filling({}), () => [says(log, "p5c")]),
    ]),
    make(Rectangle, { y: 150, width: 100, height: 100, color: "teal" }, () => [
      make(PointHandler, {
        $self: follow,
        onActiveChanged: () => log.push(`p6 active ${follow.active}`),
        onTranslationChanged: () => log.push(`p6 tr ${follow.translation.x},${follow.translation.y}`),
        onPointChanged: () => log.push(`p6 point ${follow.point.position.x},${follow.point.position.y}`),
        onGrabChanged: (transition, point) => log.push(`p6 grab ${transition}`),
        onCanceled: () => log.push("p6 canceled"),
      }),
    ]),
    make(Rectangle, { x: 100, y: 150, width: 100, height: 100, color: "olive" }, () => [says(log, "right", { acceptedButtons: 2 })]),
    make(Rectangle, { x: 200, y: 150, width: 100, height: 100, color: "gray" }, () => [says(log, "off", { enabled: false })]),
  ]);
}
