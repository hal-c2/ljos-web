// `Clock` and `Instant` of `Ljos.Core` (ljos-ui's docs/DIALECT.md §4.15,
// `features/language/clock.feature`): the time as a value a binding reads,
// and a point in time as UTC milliseconds with methods.
import { settle } from "../../object.ts";
import { followed, signal } from "#kernel";

/** What `since` gives: the time between two instants, each unit truncated. */
export type Duration = Readonly<{ ms: number; seconds: number; minutes: number; hours: number; days: number }>;

/** An instant's calendar on the local clock; `month` is 0–11, as `MonthGrid.month` counts. */
export type Local = Readonly<{
  year: number;
  month: number;
  day: number;
  hours: number;
  minutes: number;
  seconds: number;
  dayOfWeek: number;
}>;

// "2026-03-01", "2026-03-01T12:00", "2026-03-01 12:00:00.5+01:00"…
const ISO = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
// "Sun, 01 Mar 2026 12:00:00 +0000", the weekday and the seconds optional,
// the zone an offset or a name ("GMT", "EST").
const RFC_2822 = /^(?:[A-Za-z]{3},\s*)?\d{1,2}\s+[A-Za-z]{3}\s+\d{2,4}\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:[+-]\d{4}|[A-Za-z]{1,5})$/;

const instantOf = (ms: number): Instant | undefined => (Number.isFinite(ms) ? new Instant(ms) : undefined);

/** A point in time: UTC milliseconds, compared by `ms` and subtracted with `since`. */
export class Instant {
  // The type's, as `defineType`'s have: a pattern takes it for a value.
  static readonly typeName = "Instant";
  readonly ms: number;

  constructor(ms: number) {
    if (typeof ms !== "number" || !Number.isFinite(ms)) throw new RangeError(`Instant.of(${String(ms)}): the milliseconds are no finite number`);
    this.ms = ms;
    Object.freeze(this);
  }

  /** The instant `ms` milliseconds after the epoch; a RangeError for what is no finite number. */
  static of(ms: number): Instant {
    return new Instant(ms);
  }

  /** The instant ISO 8601 text names, or `undefined` for text that names none. */
  static parseIso(text: string): Instant | undefined {
    if (typeof text !== "string" || !ISO.test(text.trim())) return undefined;
    return instantOf(Date.parse(text.trim().replace(" ", "T")));
  }

  /** The instant RFC 2822 text names (an e-mail's or a feed's date), or `undefined`. */
  static parseRfc2822(text: string): Instant | undefined {
    if (typeof text !== "string" || !RFC_2822.test(text.trim())) return undefined;
    return instantOf(Date.parse(text.trim()));
  }

  /** The time from `earlier` to this. */
  since(earlier: Instant): Duration {
    const ms = this.ms - earlier.ms;
    return Object.freeze({
      ms,
      seconds: Math.trunc(ms / 1000),
      minutes: Math.trunc(ms / 60_000),
      hours: Math.trunc(ms / 3_600_000),
      days: Math.trunc(ms / 86_400_000),
    });
  }

  /** The calendar of this instant on the local clock. */
  get local(): Local {
    const at = new Date(this.ms);
    return Object.freeze({
      year: at.getFullYear(),
      month: at.getMonth(),
      day: at.getDate(),
      hours: at.getHours(),
      minutes: at.getMinutes(),
      seconds: at.getSeconds(),
      dayOfWeek: at.getDay(),
    });
  }

  // A number where one is asked for: `new Date(i)`, `formatDate(i, …)`.
  valueOf(): number {
    return this.ms;
  }

  toString(): string {
    return new Date(this.ms).toISOString();
  }

  toJSON(): string {
    return this.toString();
  }
}

const Resolution = Object.freeze({ Second: 0, Minute: 1, Hour: 2, Day: 3 });
type Resolution = (typeof Resolution)[keyof typeof Resolution];

// The start of the step `ms` is in: whole seconds and minutes in UTC, hours
// and days on the local clock.
function start(ms: number, resolution: Resolution): number {
  switch (resolution) {
    case Resolution.Second:
      return Math.floor(ms / 1000) * 1000;
    case Resolution.Minute:
      return Math.floor(ms / 60_000) * 60_000;
    case Resolution.Hour:
      return new Date(ms).setMinutes(0, 0, 0);
    default:
      return new Date(ms).setHours(0, 0, 0, 0);
  }
}

// The start of the step after the one that starts at `at`. The local clock
// is stepped by its own fields, so an hour or a day across a change of
// daylight saving time still ends where the local clock turns.
function next(at: number, resolution: Resolution): number {
  const step = new Date(at);
  switch (resolution) {
    case Resolution.Second:
      return at + 1000;
    case Resolution.Minute:
      return at + 60_000;
    case Resolution.Hour:
      return start(step.setHours(step.getHours() + 1), resolution);
    default:
      return start(step.setDate(step.getDate() + 1), resolution);
  }
}

// One resolution's clock: the instant its step started, and the one timer
// that moves it, armed only by a read that is followed (a binding's), so a
// clock nobody reads wakes nothing (rule 6). A timer armed while it was
// read fires once at its step and tells its readers; what reads it then
// arms the next, and when nothing does, nothing is scheduled. Unarmed, no
// binding follows it, so the step is read again where it is asked for and
// nobody needs telling: a write in the middle of a binding's read is none.
type Tick = { at: Instant; moved: () => void; tell: () => void; timer: ReturnType<typeof setTimeout> | undefined };

const ticks: Tick[] = Object.values(Resolution).map(() => {
  const [moved, tell] = signal(0, null, { equals: false });
  return { at: new Instant(0), moved, tell: () => void tell(0), timer: undefined };
});

function arm(tick: Tick, resolution: Resolution): void {
  const at = tick.at.ms;
  tick.timer = setTimeout(() => {
    tick.timer = undefined;
    const step = start(Date.now(), resolution);
    // A timer that fires before the step it waits for waits out the rest.
    if (step === at) return arm(tick, resolution);
    tick.at = new Instant(step);
    tick.tell();
    settle();
  }, Math.max(0, next(at, resolution) - Date.now()));
}

function now(resolution: Resolution): Instant {
  const tick = ticks[resolution];
  if (tick === undefined) throw new RangeError(`Clock.now(${String(resolution)}): no such resolution; Clock.Resolution has them`);
  tick.moved();
  if (tick.timer === undefined) {
    const step = start(Date.now(), resolution);
    if (tick.at.ms !== step) tick.at = new Instant(step);
    if (followed()) arm(tick, resolution);
  }
  return tick.at;
}

/** The time as a value a binding reads: `Clock.now(Clock.Resolution.Minute)`. */
// The resolutions are on `Clock` itself too, as a QML type's enum keys are:
// the compiler writes `Clock.Resolution.Second` as `Clock.Second`.
export const Clock = Object.freeze({ Resolution, ...Resolution, now });
