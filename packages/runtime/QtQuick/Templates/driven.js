// A property its type changes itself while the QML may bind it: a
// container's `currentIndex`, which a swipe moves, a scroll bar's
// `position`, which a drag does. In Qt the type's setter leaves the binding
// where it is, and the property is whichever of the two changed last. A
// slot's assignment would end the binding, so the value is kept here and the
// slot only says what the QML gives.
import { effect, settle, slot, soon } from "../../object.ts";
import { signal, untrack } from "#kernel";

const next = (version) => version + 1;

// Declares one, in `setup`: `initial` is what it is until either says. The
// type declares the property with no default and `reads(name)` to resolve
// it.
export function driven(self, name, initial) {
  const [version, bump] = signal(0, self.$owner);
  const held = ((self.$driven ??= {})[name] = { value: initial, seen: undefined, version, bump });
  effect(
    () => {
      const given = slot(self, name);
      given.explicit();
      return given.own();
    },
    (value) => {
      if (value !== undefined && !Object.is(value, held.seen)) given(self, name, value);
    },
  );
}

export const reads = (name) => (self) => {
  const held = self.$driven[name];
  held.version();
  return held.value;
};

// The property as the type is to change it now: what the QML gave it since
// the flush began, as Qt applies a binding at the write, and then the type's
// own changes. A view's current row, when rows come and go before its
// binding (`currentIndex: control.currentIndex`) is heard of
// (ljos-web#417).
export function caughtUp(self, name) {
  const held = self.$driven[name];
  const asked = slot(self, name).afresh(true);
  if (asked !== undefined && !Object.is(asked, held.seen)) {
    given(self, name, asked);
    // What it says when the flush is over may be what it said before the
    // flush, which its binding does not hear of as a change.
    soon(() => {
      const now = untrack(() => slot(self, name).own());
      if (held.given && now !== undefined && !Object.is(now, held.value)) given(self, name, now);
    });
  }
  // As the type resolves it: a view with no rows of its own yet says 0.
  return untrack(() => self[name]);
}

// What the QML gives it, which the type takes.
function given(self, name, value) {
  const held = self.$driven[name];
  held.seen = value;
  if (drive(self, name, value)) held.given = true;
}

// Whether its value is the one its binding gave it, not the type's own
// change. Something it is bound to that follows it back, as a container its
// view's current row, is hearing itself, maybe late, and must not take that
// (ljos-web#417).
export const echoes = (self, name) => !!self.$driven?.[name]?.given;

// The type's own change. Whether it was one.
export function drive(self, name, value) {
  const held = self.$driven[name];
  if (Object.is(held.value, value)) return false;
  held.value = value;
  held.given = false;
  held.bump(next);
  return true;
}

// An assignment ends the binding as it does for any property, and is a
// change even of what was assigned before: the type may have moved since.
export function assignable(Type, name) {
  Object.defineProperty(Type.proto, name, {
    ...Object.getOwnPropertyDescriptor(Type.proto, name),
    set(value) {
      slot(this, name).write(value);
      if (typeof value !== "function") {
        this.$driven[name].seen = value;
        drive(this, name, value);
      }
      settle();
    },
  });
}
