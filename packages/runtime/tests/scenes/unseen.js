// Item {
//     id: root; width: 400; height: 8000
//     // The test gives the shelf `content-visibility: auto`, as a page does
//     // a part far down it: the browser skips drawing what is inside it
//     // while it is off the screen.
//     Rectangle {
//         id: shelf; y: 3000; width: 400; height: 200
//         Rectangle {
//             id: spinner; width: 50; height: 50; color: "red"
//             NumberAnimation on rotation { id: turning; from: 0; to: 360; duration: 1000; loops: Animation.Infinite }
//         }
//         Rectangle {
//             id: dot; x: 100; width: 50; height: 50; color: "blue"
//             NumberAnimation {
//                 id: pulse; target: dot; property: "opacity"; from: 1; to: 0; duration: 300; running: false
//                 onFinished: log.push("pulse finished " + dot.opacity)
//             }
//             SequentialAnimation {
//                 id: told; running: false
//                 NumberAnimation { target: dot; property: "x"; to: 200; duration: 200 }
//                 ScriptAction { script: log.push("told at " + dot.x) }
//                 NumberAnimation { target: dot; property: "x"; to: 100; duration: 200 }
//             }
//         }
//     }
//     // On the screen, beside the shelf's parent and not in it.
//     Rectangle {
//         id: near; width: 50; height: 50; color: "green"
//         NumberAnimation { id: nearby; target: near; property: "x"; from: 0; to: 100; duration: 200; running: false }
//     }
//     // A group whose child turns for ever, so the group has no end either.
//     ParallelAnimation {
//         id: grouped; running: false
//         NumberAnimation { target: spinner; property: "scale"; from: 1; to: 2; duration: 500; loops: Animation.Infinite }
//     }
//     // A second part, further down, that can be shown while the first is not.
//     Rectangle {
//         id: shelf2; y: 6000; width: 400; height: 200
//         Rectangle { id: far; width: 50; height: 50; color: "black" }
//     }
//     // From the first part into the second.
//     SequentialAnimation {
//         id: across; running: false
//         NumberAnimation { target: dot; property: "y"; to: 100; duration: 200 }
//         NumberAnimation { target: far; property: "x"; to: 200; duration: 200 }
//     }
// }
import { $object } from "ljos-web/object";
import { Animation, clock, Item, NumberAnimation, ParallelAnimation, Rectangle, ScriptAction, SequentialAnimation } from "ljos-web/QtQuick";
import { make } from "../scene.js";

const names = ["root", "shelf", "spinner", "turning", "dot", "pulse", "told", "near", "nearby", "grouped", "shelf2", "far", "across"];
export const objects = { log: [], clock };

export default function Unseen() {
  if (new URLSearchParams(location.search).has("still")) clock.stop();
  for (const name of names) objects[name] = $object();
  const { log, root, shelf, spinner, turning, dot, pulse, told, near, nearby, grouped, shelf2, far, across } = objects;
  return make(Item, { $self: root, width: 400, height: 8000 }, () => [
    make(Rectangle, { $self: shelf, y: 3000, width: 400, height: 200 }, () => [
      make(Rectangle, { $self: spinner, width: 50, height: 50, color: "red" }, () => [
        make(NumberAnimation, { $self: turning, $target: spinner, $property: "rotation", from: 0, to: 360, duration: 1000, loops: Animation.Infinite }),
      ]),
      make(Rectangle, { $self: dot, x: 100, width: 50, height: 50, color: "blue" }, () => [
        make(NumberAnimation, {
          $self: pulse,
          get target() {
            return dot;
          },
          property: "opacity",
          from: 1,
          to: 0,
          duration: 300,
          running: false,
          onFinished: () => log.push(`pulse finished ${dot.opacity}`),
        }),
        make(SequentialAnimation, { $self: told, running: false }, () => [
          make(NumberAnimation, {
            get target() {
              return dot;
            },
            property: "x",
            to: 200,
            duration: 200,
          }),
          make(ScriptAction, { script: () => log.push(`told at ${dot.x}`) }),
          make(NumberAnimation, {
            get target() {
              return dot;
            },
            property: "x",
            to: 100,
            duration: 200,
          }),
        ]),
      ]),
    ]),
    make(Rectangle, { $self: near, width: 50, height: 50, color: "green" }, () => [
      make(NumberAnimation, {
        $self: nearby,
        get target() {
          return near;
        },
        property: "x",
        from: 0,
        to: 100,
        duration: 200,
        running: false,
      }),
    ]),
    make(ParallelAnimation, { $self: grouped, running: false }, () => [
      make(NumberAnimation, {
        get target() {
          return spinner;
        },
        property: "scale",
        from: 1,
        to: 2,
        duration: 500,
        loops: Animation.Infinite,
      }),
    ]),
    make(Rectangle, { $self: shelf2, y: 6000, width: 400, height: 200 }, () => [make(Rectangle, { $self: far, width: 50, height: 50, color: "black" })]),
    make(SequentialAnimation, { $self: across, running: false }, () => [
      make(NumberAnimation, {
        get target() {
          return dot;
        },
        property: "y",
        to: 100,
        duration: 200,
      }),
      make(NumberAnimation, {
        get target() {
          return far;
        },
        property: "x",
        to: 200,
        duration: 200,
      }),
    ]),
  ]);
}
