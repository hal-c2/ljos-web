// A face whose Rust asks for repaints in the middle of a call, as
// `item::repaint` does. The call tells what it changed and emitted only as
// it ends (ljos-ui's `Call`), so a paint run at the ask would read the
// struct while it is lent and miss the change. `Due.poke()` stands for
// such a call: it raises `level`, asks three times, and emits `poked`.
// `draws` says, per paint, whether the call was still on and what level
// the page held; `heard` how many paints there were as `poked` was heard.
//
// Item { Due { id: due; width: 40; height: 30; onPoked: heard.push(draws.length) } }
import { $object } from "ljos-web/object";
import { Item } from "ljos-web/QtQuick";
import { defineFace } from "ljos-web/web/face";
import { visual } from "ljos-web/web/visual";
import { make } from "../scene.js";

export const objects = { draws: [], heard: [] };

let calling = false;

class Rust {
  constructor() {
    this.__ljos_id = 1;
    this.level = 0;
  }
  __ljos_bind(self) {
    this.self = self;
  }
  __ljos_listen(listener) {
    this.listener = listener;
  }
  free() {}
  poke() {
    calling = true;
    this.level++;
    this.self.$repaint();
    this.self.$repaint();
    this.self.$repaint();
    calling = false;
    // The outermost call's end: its change, then its signal.
    this.listener([0, this.level, "poked", []]);
  }
}

const wasm = {
  ljosInstall() {},
  ljosHooks: () => 1,
  ljosPaintRead() {},
  ljosPaintDraw() {
    objects.draws.push({ calling, level: objects.due.level });
  },
};

const meta = {
  name: "Due",
  props: [{ name: "level", kind: "int", readonly: true, notify: true }],
  signals: [{ name: "poked", parameters: [] }],
  methods: [{ name: "poke" }],
};
const Due = defineFace(meta, Item, Rust, visual(wasm));

export default function RepaintDue() {
  const due = (objects.due = $object());
  return make(Item, { width: 100, height: 100 }, () => [
    make(Due, { $self: due, width: 40, height: 30, onPoked: () => objects.heard.push(objects.draws.length) }),
  ]);
}
