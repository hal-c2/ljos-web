// Types made of a ListView and of a GridView under names of their own, whose
// delegates have what `ListView` and `GridView` attach.
import { $component, $object, defineType } from "ljos-web/object";
import { GridView, Item, ListElement, ListModel, ListView, Rectangle } from "ljos-web/QtQuick";
import "ljos-web/delayremove";
import { make } from "../scene.js";

export const objects = { log: [] };

const Shelf = defineType("Shelf", ListView, {});
const Board = defineType("Board", GridView, {});

export default function Own() {
  for (const name of ["root", "shelf", "board", "shelved", "boarded"]) objects[name] = $object();
  const cell = (View, on) =>
    $component(($data) => {
      const self = $object();
      const attached = () => View.attached(self);
      return make(Rectangle, {
        $self: self,
        objectName: $data.name,
        width: 50,
        height: 20,
        [`${on}$onRemove`]: () => {
          objects.log.push(`removed ${$data.name}`);
          attached().delayRemove = true;
        },
      });
    });
  const rows = (self) => make(ListModel, { $self: self }, () => ["a", "b", "c"].map((name) => make(ListElement, { name })));
  return make(Item, { $self: objects.root, width: 200, height: 200 }, () => [
    rows(objects.shelved),
    rows(objects.boarded),
    make(Shelf, { $self: objects.shelf, width: 100, height: 200, model: objects.shelved, delegate: cell(ListView, "ListView") }),
    make(Board, { $self: objects.board, x: 100, width: 100, height: 200, cellWidth: 50, cellHeight: 20, model: objects.boarded, delegate: cell(GridView, "GridView") }),
  ]);
}
