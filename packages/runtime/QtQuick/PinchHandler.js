// PinchHandler, in a module of its own so that only a page that names it
// loads it: a bundler keeps a module whole in one chunk, and handlers.js's
// is in the first load of any page with a gesture (PointHandler.js says the
// same of PointHandler).
import { defineType, derived, settle, slot } from "../object.ts";
import { sceneToItem } from "./geometry.ts";
import {
  adjusted,
  axis,
  bound,
  cancelled,
  grouped,
  inside,
  parentOf,
  PointerHandler,
  shift,
  shifted,
  still,
  told,
  unmoved,
  untouched,
  wants,
} from "./handlers.js";
import { canTake, gather, GrabExclusive, GrabPassive, takeExclusive, watch } from "./pointer.js";

const DBL_MAX = Number.MAX_VALUE;

const distance = (point, x, y) => Math.hypot(point.x - x, point.y - y);
const direction = (point, x, y) => (Math.atan2(point.y - y, point.x - x) * 180) / Math.PI;
const swing = (from, to) => {
  const by = to - from;
  return by > 180 ? by - 360 : by < -180 ? by + 360 : by;
};

// Whether two fingers have moved enough to be a pinch, and then what they
// make: Qt's rules, by what they did since they were pressed.
function pinching(self, a, b, cx, cy) {
  const threshold = self.dragThreshold;
  const pressX = (a.pressX + b.pressX) / 2;
  const pressY = (a.pressY + b.pressY) / 2;
  let over = 0;
  let movement = 0;
  let spread = 0;
  let pressSpread = 0;
  for (const point of self.$mine.points) {
    const x = point.x - cx;
    const y = point.y - cy;
    const px = point.pressX - pressX;
    const py = point.pressY - pressY;
    movement += Math.hypot(x - px, y - py);
    spread += Math.hypot(x, y);
    pressSpread += Math.hypot(px, py);
    if (Math.abs(point.x - point.pressX) > threshold || Math.abs(point.y - point.pressY) > threshold) over++;
  }
  if (!over) return false;
  const dragX = self.xAxis.enabled ? cx - pressX : 0;
  const dragY = self.yAxis.enabled ? cy - pressY : 0;
  const spreading = Math.abs(spread - pressSpread);
  // Both moved the same way: a drag. They came apart or together: a scale.
  // Neither, and the middle stayed where it was: they went around it.
  if (over === 2 && dragX * dragX + dragY * dragY >= threshold * threshold && movement / 2 < threshold) return true;
  return spreading > threshold || (spreading < threshold && Math.hypot(cx - pressX, cy - pressY) < threshold);
}

function beginPinch(self, a, b, cx, cy) {
  const mine = self.$mine;
  if (!canTake(a, self) || !canTake(b, self)) return false;
  takeExclusive(a, self);
  takeExclusive(b, self);
  if (mine.points.length < 2) return false;
  const target = self.target;
  mine.active = true;
  mine.grabX = cx;
  mine.grabY = cy;
  mine.startDistance = (distance(a, cx, cy) + distance(b, cx, cy)) / 2;
  mine.angleA = direction(a, cx, cy);
  mine.angleB = direction(b, cx, cy);
  mine.startScale = self.persistentScale;
  mine.startRotation = self.persistentRotation;
  mine.targetX = target ? target.x : 0;
  mine.targetY = target ? target.y : 0;
  self.$point.$grabbed();
  slot(self, "active").write(true);
  settle();
  return true;
}

// All the fingers of one event have moved: what they make of the target.
function pinch(self) {
  const mine = self.$mine;
  if (mine.points.length < 2) return;
  const [a, b] = mine.points;
  const cx = (a.x + b.x) / 2;
  const cy = (a.y + b.y) / 2;
  self.$point.$move(self.$parent, cx, cy, a);
  settle();
  self.centroidChanged();
  if (!mine.active && !(pinching(self, a, b, cx, cy) && beginPinch(self, a, b, cx, cy))) return;

  const scaleAxis = self.scaleAxis;
  let scaleBy = 1;
  if (scaleAxis.enabled) {
    const start = mine.startScale;
    const reach = (distance(a, cx, cy) + distance(b, cx, cy)) / 2;
    const active = bound(
      scaleAxis.minimum / start,
      mine.startDistance > 0 ? reach / mine.startDistance : 1,
      scaleAxis.maximum / start,
    );
    scaleBy = active / mine.scale;
    mine.scale = active;
    slot(self, "activeScale").write(active);
    slot(self, "scaleAxis$activeValue").write(active);
    slot(self, "persistentScale").write(bound(scaleAxis.minimum, start * active, scaleAxis.maximum));
  }

  const rotationAxis = self.rotationAxis;
  let rotationBy = 0;
  if (rotationAxis.enabled) {
    const angleA = direction(a, cx, cy);
    const angleB = direction(b, cx, cy);
    rotationBy = (swing(mine.angleA, angleA) + swing(mine.angleB, angleB)) / 2;
    mine.angleA = angleA;
    mine.angleB = angleB;
    mine.rotation += rotationBy;
    slot(self, "activeRotation").write(mine.rotation);
    slot(self, "rotationAxis$activeValue").write(mine.rotation);
    slot(self, "persistentRotation").write(
      bound(rotationAxis.minimum, self.persistentRotation + rotationBy, rotationAxis.maximum),
    );
  }

  const target = self.target;
  const parent = target && parentOf(target);
  const scale = self.persistentScale;
  const rotation = self.persistentRotation;
  let to = null;
  if (parent) {
    // The target turns and grows about the middle of the fingers, and goes
    // with it.
    const at = sceneToItem(parent, cx, cy);
    const from = sceneToItem(parent, mine.grabX, mine.grabY);
    const tx = at.x - from.x;
    const ty = at.y - from.y;
    to = adjusted(target, at.x, at.y, mine.targetX, mine.targetY, tx, ty, scale / mine.startScale, rotation - mine.startRotation);
    const xAxis = self.xAxis;
    const yAxis = self.yAxis;
    to.x = xAxis.enabled ? bound(xAxis.minimum, to.x, xAxis.maximum) : to.x - tx;
    to.y = yAxis.enabled ? bound(yAxis.minimum, to.y, yAxis.maximum) : to.y - ty;
    shift(self, tx, ty);
  } else {
    shift(self, cx - (a.pressX + b.pressX) / 2, cy - (a.pressY + b.pressY) / 2);
  }
  settle();
  if (scaleBy !== 1) {
    grouped(self, "scaleAxis$onActiveValueChanged", scaleBy);
    self.scaleChanged(scaleBy);
  }
  if (rotationBy !== 0) {
    grouped(self, "rotationAxis$onActiveValueChanged", rotationBy);
    self.rotationChanged(rotationBy);
  }
  shifted(self);
  if (to) {
    slot(target, "x").write(to.x);
    slot(target, "y").write(to.y);
    slot(target, "rotation").write(rotation);
    slot(target, "scale").write(scale);
    settle();
  }
  self.updated();
}

// A finger is gone: with one left there is no pinch.
function endPinch(self, point) {
  const mine = self.$mine;
  const index = mine.points.indexOf(point);
  if (index < 0) return;
  mine.points.splice(index, 1);
  if (!mine.active) return;
  mine.active = false;
  mine.scale = 1;
  mine.rotation = 0;
  slot(self, "active").write(false);
  slot(self, "activeScale").write(1);
  slot(self, "scaleAxis$activeValue").write(1);
  slot(self, "activeRotation").write(0);
  slot(self, "rotationAxis$activeValue").write(0);
  still(self);
  settle();
  self.$point.$reset();
  settle();
  self.centroidChanged();
}

export const PinchHandler = defineType("PinchHandler", PointerHandler, {
  properties: {
    minimumScale: -DBL_MAX,
    maximumScale: DBL_MAX,
    minimumRotation: -DBL_MAX,
    maximumRotation: DBL_MAX,
    activeScale: 1,
    persistentScale: 1,
    activeRotation: 0,
    persistentRotation: 0,
    activeTranslation: unmoved(),
    persistentTranslation: unmoved(),
    xAxis: axis(-DBL_MAX, DBL_MAX, 0),
    yAxis: axis(-DBL_MAX, DBL_MAX, 0),
    scaleAxis: axis(
      derived((self) => self.minimumScale),
      derived((self) => self.maximumScale),
      1,
    ),
    rotationAxis: axis(
      derived((self) => self.minimumRotation),
      derived((self) => self.maximumRotation),
      0,
    ),
  },
  // `scale`, `rotation` and `translation` tell their changes with how much
  // they changed by: signals of the handler's, not the kernel's.
  signals: ["centroidChanged", "scaleChanged", "rotationChanged", "translationChanged", "updated"],
  methods: {
    get centroid() {
      return this.$point;
    },
    // Qt's older names: the scale all pinches made, and what this one turned
    // and moved.
    get scale() {
      return this.persistentScale;
    },
    get rotation() {
      return this.activeRotation;
    },
    get translation() {
      return this.activeTranslation;
    },
    // Two fingers on the item. It only watches them until they pinch, and
    // never keeps a press from what is under it.
    $press(point) {
      const mine = this.$mine;
      const item = this.$parent;
      if (point.type !== "touch" || mine.points.length >= 2 || mine.points.includes(point)) return false;
      if (!wants(this, point) || !inside(item, point)) return false;
      mine.points.push(point);
      // Qt watches a finger once there are two, and says so of that one:
      // the first is watched here to hear of its moves, and nothing is said.
      if (mine.points.length < 2) {
        mine.unseen = point;
        watch(point, this);
        return false;
      }
      const [a, b] = mine.points;
      this.$point.$press(item, (a.pressX + b.pressX) / 2, (a.pressY + b.pressY) / 2, a);
      this.$point.$move(item, (a.x + b.x) / 2, (a.y + b.y) / 2, a);
      settle();
      this.centroidChanged();
      watch(point, this);
      return false;
    },
    $move(point) {
      const mine = this.$mine;
      if (mine.points.length === 2 && mine.points.includes(point)) gather(this, point);
    },
    $gathered() {
      pinch(this);
    },
    $release(point) {
      endPinch(this, point);
    },
    $grab(transition, point) {
      const mine = this.$mine;
      if (cancelled(transition)) endPinch(this, point);
      if (point === mine.unseen && transition < GrabExclusive) {
        if (transition !== GrabPassive) mine.unseen = null;
        return;
      }
      told(this, transition, point);
    },
  },
  setup(self) {
    self.$mine = {
      points: [],
      unseen: null,
      active: false,
      // Where the middle of the fingers was when the pinch began, how far
      // from it they were and in which direction, and what the target was.
      grabX: 0,
      grabY: 0,
      startDistance: 0,
      angleA: 0,
      angleB: 0,
      startScale: 1,
      startRotation: 0,
      targetX: 0,
      targetY: 0,
      // What this pinch has made so far.
      scale: 1,
      rotation: 0,
      x: 0,
      y: 0,
      dx: 0,
      dy: 0,
    };
    untouched(self);
  },
});
