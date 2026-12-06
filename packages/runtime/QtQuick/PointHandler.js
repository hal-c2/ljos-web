// Qt's PointHandler, in a file of its own: a page that has none loads none
// of it, where the handlers a page has are loaded together (handlers.js).
import { defineType, native, settle, slot } from "../object.ts";
import { sceneToItem } from "./geometry.ts";
import { cancelled, inside, PointerHandler, told, unmoved, wants } from "./handlers.js";
import { drop, watch } from "./pointer.js";

// Qt's `QQuickPointHandler`: one point, followed from a press on the item
// until it is let go, wherever it goes. It only watches, so the press goes
// on to what is under it; a point something already has for its own it
// leaves be, and of two on one item only the first asked has it.
// `translation` is how far the point is from where it was pressed. Turned
// off while it has a point, it goes inactive at the next move and follows
// the point no more; another button pressed or let go of while the point
// is held ends what it follows, as Qt 6.11 has it. Qt's hover, with
// `acceptedButtons: Qt.NoButton`, is not here yet.
export const PointHandler = defineType("PointHandler", PointerHandler, {
  properties: {
    translation: unmoved(),
  },
  signals: ["pointChanged"],
  methods: {
    get point() {
      return this.$point;
    },
    $press(point) {
      const mine = this.$mine;
      if (mine.point || point.exclusive || !wants(this, point) || !inside(this.$parent, point)) return false;
      if (point.passive.some((one) => one !== this && pointers.has(one) && one.$parent === this.$parent)) return false;
      mine.point = point;
      this.$point.$press(this.$parent, point.pressX, point.pressY, point);
      watch(point, this);
      slot(this, "active").write(true);
      moved(this, point);
      return false;
    },
    $move(point) {
      if (this.$mine.point !== point) return;
      if (!this.enabled) {
        if (!this.active) return;
        slot(this, "active").write(false);
        return settle();
      }
      this.$point.$move(this.$parent, point.x, point.y, point);
      moved(this, point);
    },
    $release(point) {
      if (this.$mine.point !== point) return;
      // Off, it says nothing more than that its grab is gone.
      if (!this.enabled) {
        this.$mine.point = null;
        this.$point.$reset();
        return;
      }
      // Another of its buttons is still down.
      if (point.type !== "touch" && point.buttons & native(this, "acceptedButtons")) return;
      letGo(this, point);
    },
    // Another button pressed is a press of its own: the point is let go of,
    // and had again if the handler accepts that button (one held before it
    // does not count). One let go of is a release: the handler lets go of
    // the point.
    $chord(point, down) {
      if (this.$mine.point !== point || !this.enabled) return;
      if (down) {
        this.$mine.point = null;
        slot(this, "active").write(false);
        settle();
        this.$point.$reset();
        drop(point, this);
        if (native(this, "acceptedButtons") & point.button) this.$press(point);
      } else {
        letGo(this, point);
        drop(point, this);
      }
    },
    $grab(transition, point) {
      // Cancelled, it goes inactive and says so as every handler does
      // (`canceled`, then the grab), with no last move, and only then
      // forgets the point: Qt's `onGrabChanged`, then its `reset()`.
      if (cancelled(transition) && this.$mine.point === point) {
        this.$mine.point = null;
        slot(this, "active").write(false);
        settle();
        told(this, transition, point);
        this.$point.$reset();
        return;
      }
      told(this, transition, point);
    },
  },
  setup(self) {
    self.$mine = { point: null };
    pointers.add(self);
  },
});

const pointers = new WeakSet();

// Where the point is now, and how far from where it was pressed, in the
// handler's item: Qt says both at every move, changed or not.
function moved(self, point) {
  const item = self.$parent;
  const now = sceneToItem(item, point.x, point.y);
  const from = sceneToItem(item, point.pressX, point.pressY);
  slot(self, "translation").write({ x: now.x - from.x, y: now.y - from.y });
  settle();
  self.pointChanged();
}

function letGo(self, point) {
  self.$mine.point = null;
  slot(self, "active").write(false);
  settle();
  slot(self, "translation").write({ ...self.translation });
  settle();
  self.$point.$reset();
  self.pointChanged();
}
