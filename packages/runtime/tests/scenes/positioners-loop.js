// Item {
//     width: 600; height: 300
//     Column {
//         id: padded; padding: 10; implicitWidth: 280
//         Rectangle { id: field; width: padded.width; height: 20 }
//     }
//     ColumnLayout {
//         id: layout; y: 100
//         Column {
//             id: held; padding: 4; Layout.fillWidth: true
//             Rectangle { id: inside; width: held.width; height: 10 }
//         }
//     }
// }
//
// Two layouts that never agree with what they hold: each child is as wide
// as what holds it, which is wider than the child by its padding.
import { $object } from "ljos-web/object";
import { Column, Item, Rectangle } from "ljos-web/QtQuick";
import { ColumnLayout } from "ljos-web/QtQuick/Layouts";
import { make } from "../scene.js";

export const objects = {};

export default function Loop() {
  for (const name of ["padded", "field", "layout", "held", "inside"]) objects[name] = $object();
  const { padded, field, layout, held, inside } = objects;
  return make(Item, { width: 600, height: 300 }, () => [
    make(Column, { $self: padded, padding: 10, implicitWidth: 280 }, () => [
      make(Rectangle, {
        $self: field,
        color: "#36c",
        get width() {
          return padded.width;
        },
        height: 20,
      }),
    ]),
    make(ColumnLayout, { $self: layout, y: 100 }, () => [
      make(Column, { $self: held, padding: 4, Layout$fillWidth: true }, () => [
        make(Rectangle, {
          $self: inside,
          color: "#c33",
          get width() {
            return held.width;
          },
          height: 10,
        }),
      ]),
    ]),
  ]);
}
