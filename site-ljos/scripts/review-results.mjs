// The review's charts from the round's RESULTS.json (the review
// repository's harness/aggregate3.py): one set of charts, each entry of
// a kind on one scale, a chart for each thing a reader does in the mail
// app, shown one pass at a time. Pure: scripts/review-data.mjs reads the
// files, tests/review-mail.spec.js runs this on a test fixture.
//
// Every number is the median of the runs with the least and the most of
// them; a run that failed is not a number, and its entry is named under
// the chart with the reason the results give. An entry the results hold
// for a metric with neither a number nor a reason stops the build
// (unnumbered, scripts/review-check.mjs).

// What the native runs and the browser runs each measured, per metric.
// `at` reads a runtime's record (native) or a browser's (web) and
// returns a stat ({ median, min, max, n }) or a pooled one ({ n, p50,
// p95, max }). `ran`, where given, reads how many runs the number could
// come from and why some gave none, beside a step's own not_recorded.
export const METRICS = [
  {
    id: "open",
    label: "Open the folder cold",
    unit: "ms",
    native: {
      command: "harness/native/shown.py, then harness/aggregate3.py",
      at: (pass, name) => pass.list_shown?.runtimes?.[name]?.shown_ms,
      holds: (pass) => Object.keys(pass.list_shown?.runtimes ?? {}),
      // aggregate3's reason a list was not told shown: a session that
      // never changed a frame leaves a still window, not a list.
      unrecorded: (pass, name) => pass.list_shown?.runtimes?.[name]?.not_recorded,
      // The probe's own runs, apart from the session's.
      ran: (pass, name) => ranOf(pass.list_shown?.runtimes?.[name]?.not_recorded, pass.list_shown?.runtimes?.[name]?.runs),
    },
    web: {
      command: "harness/web/like.sh, then harness/aggregate3.py",
      at: (browser) => browser.first_answering_frame_ms,
    },
  },
  {
    id: "scroll",
    label: "Scroll the list",
    unit: "ms",
    native: {
      command: "harness/native/like2.sh (the session's “2000 rows down”), then harness/aggregate3.py",
      step: "2000 rows down",
      at: (pass, name) => pass.runtimes?.[name]?.session?.steps?.["2000 rows down"]?.frame_p95_ms,
    },
    web: {
      command: "harness/web/like.sh (the session's “2000 rows down”), then harness/aggregate3.py",
      step: "2000 rows down",
      at: (browser) => browser.steps?.["2000 rows down"]?.frame_p95_ms,
    },
  },
  {
    id: "html",
    label: "Open the heavy HTML message",
    unit: "ms",
    native: {
      command: "harness/native/like2.sh (the session's “open heavy HTML”), then harness/aggregate3.py",
      step: "open heavy HTML",
      at: (pass, name) => pass.runtimes?.[name]?.session?.steps?.["open heavy HTML"]?.settle_ms,
    },
    web: {
      command: "harness/web/like.sh (the session's “open heavy HTML”), then harness/aggregate3.py",
      step: "open heavy HTML",
      at: (browser) => browser.steps?.["open heavy HTML"]?.settle_ms,
    },
  },
  {
    id: "attachment",
    label: "Open the message with the large attachment",
    unit: "ms",
    native: {
      command: "harness/native/like2.sh (the session's “open large attachment”), then harness/aggregate3.py",
      step: "open large attachment",
      at: (pass, name) => pass.runtimes?.[name]?.session?.steps?.["open large attachment"]?.settle_ms,
    },
    web: {
      command: "harness/web/like.sh (the session's “open large attachment”), then harness/aggregate3.py",
      step: "open large attachment",
      at: (browser) => browser.steps?.["open large attachment"]?.settle_ms,
    },
  },
  {
    id: "search",
    label: "Search as you type, per key",
    unit: "ms",
    native: {
      command: "harness/native/like2.sh (the session's “search”), then harness/aggregate3.py",
      step: "search",
      at: (pass, name) => pass.runtimes?.[name]?.session?.steps?.search?.every_input_lag_ms,
    },
    web: {
      command: "harness/web/like.sh (the session's “search”), then harness/aggregate3.py",
      step: "search",
      at: (browser) => browser.steps?.search?.every_input_lag_ms,
    },
  },
  // Named as the review's tables name it (results-tables.md);
  // aggregate3 notes where the idle window fell inside the store's load
  // (idle_cpu_note).
  {
    id: "idle",
    label: "Idle CPU after start",
    unit: "%",
    native: {
      command: "harness/native/like2.sh, then harness/aggregate3.py",
      at: (pass, name) => pass.runtimes?.[name]?.session?.idle_cpu_percent,
      during: (session) => session?.idle_cpu_note,
    },
    web: {
      command: "harness/web/like.sh, then harness/aggregate3.py",
      at: (browser) => browser.idle_cpu_percent_browser_tree,
    },
  },
  {
    id: "memory",
    label: "Memory after the session",
    unit: "MiB",
    native: {
      command: "harness/native/like2.sh (cgroup PSS), then harness/aggregate3.py",
      at: (pass, name) => pass.runtimes?.[name]?.session?.pss_after_session_mib,
    },
    web: {
      command: "harness/web/like.sh (PSS of the browser's processes), then harness/aggregate3.py",
      at: (browser) => browser.pss_after_session_mib_browser_tree,
    },
  },
];

// A cause the review's notes give for an entry's number, quoted as the
// notes write it: scripts/review-data.mjs hands metricsOf the file, and a
// quote the file no longer holds stops the build rather than standing
// for notes that say something else.
export const CAUSES = [
  {
    metric: "open",
    kind: "native",
    entry: "ljos",
    file: "ljos/NOTES.md",
    quote: "The cause is in Ljós, not this entry (gap G23 of the review's notes): each read's reply reaches script only at the start of a frame, a reply does not start one, and frames that draw nothing are spaced to the display rate, so about 8 replies arrive per 23 ms.",
  },
];

// The passes in the order the page offers them: each app's own default
// renderer on the GPU first, then the software passes, llvmpipe at its
// default, on 4 threads, and each toolkit's own. A pass the results hold
// that this does not name comes after them, in the results' order.
export const PASS_ORDER = ["gpu", "sw-default", "sw-4", "sw-own"];
export function passIdsOf(results) {
  const held = Object.keys(results?.native ?? {});
  return [...PASS_ORDER.filter((id) => held.includes(id)), ...held.filter((id) => !PASS_ORDER.includes(id))];
}

// The browser a pass's web numbers come from: the GPU's on the GPU, the
// software path's on every software pass, as no browser has the native
// passes' other renderers.
export const BROWSER_OF = { gpu: "chromium-gpu" };
export const SOFTWARE_BROWSER = "chromium";
export const browserOf = (pass) => BROWSER_OF[pass] ?? SOFTWARE_BROWSER;

// Whole from 100, one decimal below it, two below 1 (an idle CPU of
// 0.26 % is not 0.3).
export const round = (value) => (Math.abs(value) >= 100 ? Math.round(value) : Math.abs(value) >= 1 ? Math.round(value * 10) / 10 : Math.round(value * 100) / 100);

// A stat or a pooled stat as a bar: the median and its runs' least and
// most, or a pooled percentile alone (`stat` says which), with how many
// of the entry's runs it comes from (`runs`) of how many ran (`of`) and,
// where fewer, aggregate3's code for each run that gave no time, with
// how many (`reasons`). `ran` is ranOf's. The same for every entry and
// every pass: no bar is a bare median when some of its runs gave none.
export function valueOf(stat, ran = null) {
  if (stat == null || typeof stat !== "object") return null;
  let value;
  if (typeof stat.p95 === "number") {
    // A pooled stat's n counts what it pools (each key of a search), not
    // runs: its runs are those the step was timed in.
    const runs = ran === null || !(ran.of > 0) ? stat.n : ran.of - ran.untimed;
    value = { median: round(stat.p95), min: round(stat.p95), max: round(stat.p95), runs, stat: "p95" };
  } else {
    if (typeof stat.median !== "number" || !Number.isFinite(stat.median)) return null;
    value = { median: round(stat.median), min: round(stat.min ?? stat.median), max: round(stat.max ?? stat.median), runs: stat.n };
  }
  const of = Math.max(ran?.of ?? value.runs, value.runs);
  const reasons = value.runs < of ? (ran?.reasons ?? []) : [];
  return { ...value, of, ...(reasons.length > 0 ? { reasons } : {}) };
}

// How many runs an entry's number could come from, how many gave it no
// time and aggregate3's code for each, as `[{ code, runs }]`: a step's
// own not_recorded (over every run, the failed ones among them) where it
// has one, else the session's runs and its failed rounds, each coded as
// aggregate3 codes a run that did not end Ok ("exited" where it exited,
// else "failed").
export function ranOf(said, runs, failed = []) {
  if (said != null && typeof said.of === "number") {
    const reasons = said.reasons != null && typeof said.reasons === "object" ? Object.entries(said.reasons).map(([code, count]) => ({ code, runs: count })) : typeof said.code === "string" && typeof said.runs === "number" ? [{ code: said.code, runs: said.runs }] : [];
    return { of: said.of, untimed: typeof said.runs === "number" ? said.runs : 0, reasons: reasons.filter((one) => one.runs > 0) };
  }
  const lost = failed.filter((one) => /^session round /u.test(one)).map((one) => (/exit/iu.test(one.replace(/^session round [^:]*: /u, "")) ? "exited" : "failed"));
  const reasons = [];
  for (const code of lost) {
    const known = reasons.find((one) => one.code === code);
    if (known) known.runs += 1;
    else reasons.push({ code, runs: 1 });
  }
  return { of: (runs ?? 0) + lost.length, untimed: lost.length, reasons };
}

// The machine as one line: its CPU, how many, its memory and kernel.
function machineOf(machine) {
  if (machine == null) return "";
  if (typeof machine === "string") return machine;
  const memory = typeof machine.memory_bytes === "number" ? `${Math.round(machine.memory_bytes / 2 ** 30)} GiB` : null;
  return [machine.cpu, machine.cpus != null ? `${machine.cpus} threads` : null, memory, machine.kernel ? `Linux ${machine.kernel}` : null].filter(Boolean).join(", ");
}

// A load as the page says it: the least and the most load average over
// the pass's runs; none where the pass recorded none, left out of the
// pass rather than null (the page's types have no null).
const loadOf = (load) => (load?.min == null || load?.max == null ? null : { min: round(load.min), max: round(load.max), loaded: load.loaded === true });

// Why a native pass ran no app, in the results' words: the pass's own
// not_recorded, which aggregate3 writes when the pass was not run at all
// (its every runtime then holds no runs). None for a pass that ran.
export function notRunOf(pass) {
  const why = pass?.not_recorded?.why;
  return typeof why === "string" && why.trim() !== "" ? why.trim() : null;
}

// The passes, the GPU first, each with how it ran: what drew, the
// browser its web numbers come from, the machine and the load, and
// where its native apps were not run, why (`not_run`).
export function passesOf(results) {
  const order = passIdsOf(results);
  return order.map((id) => {
    const pass = results.native[id];
    const browser = browserOf(id);
    const runs = Object.values(pass.runtimes ?? {})
      .map((one) => one.session?.runs)
      .filter((n) => typeof n === "number" && n > 0);
    const seen = Object.values(results.web ?? {})
      .map((one) => one[browser])
      .filter((one) => one != null);
    return {
      id,
      label: pass.label ?? id,
      renderer: pass.renderer ?? "",
      env: pass.env ?? "",
      machine: machineOf(pass.meta?.machine),
      date: pass.meta?.date ?? "",
      runs: runs.length ? `${Math.min(...runs)}–${Math.max(...runs)}`.replace(/^(\d+)–\1$/u, "$1") : "",
      ...(loadOf(pass.load) === null ? {} : { load: loadOf(pass.load) }),
      ...(notRunOf(pass) === null ? {} : { not_run: notRunOf(pass) }),
      web: {
        browser,
        renderer: results.web_renderers?.[browser] ?? browser,
        version: [...new Set(seen.map((one) => one.version).filter(Boolean))].sort().join(", "),
        ...(loadOf(results.web_load_by_browser?.[browser]) === null ? {} : { load: loadOf(results.web_load_by_browser[browser]) }),
      },
    };
  });
}

// Why a step has no number in a record, as aggregate3 says it: the
// step's own not_recorded, or a wait step's (wait_steps), with how many
// of the runs it holds for; none where every run timed it. A list shown
// says it in its own not_recorded (saidOf, through a metric's
// `unrecorded`).
function unrecordedOf(session, step) {
  return saidOf(session?.steps?.[step]?.not_recorded ?? session?.wait_steps?.[step], session?.runs);
}
// The reason's code, where aggregate3 gives one, keys the copy's tag for
// it (Copy.not_recorded).
function saidOf(said, runs) {
  if (said == null || typeof said.why !== "string" || said.why === "") return null;
  const of = typeof said.of === "number" ? said.of : (runs ?? 0);
  const code = typeof said.code === "string" && said.code !== "" ? { code: said.code } : {};
  return { why: said.why, ...code, runs: typeof said.runs === "number" ? said.runs : of, of };
}

// What aggregate3 says of a number measured while the store was still
// loading: the idle window's own note (idle_cpu_note), and for a step
// that started before the list was shown (before_list_shown) the same
// note, which is the session's words for that load. A step marked so in
// a session with no note has no words to say it in and stops the build.
function duringOf(of, session, name) {
  if (of.during) return of.during(session) ?? null;
  if (of.step === undefined || session?.steps?.[of.step]?.before_list_shown !== true) return null;
  if (typeof session.idle_cpu_note !== "string" || session.idle_cpu_note === "") throw new Error(`${name}: "${of.step}" started before the list was shown, and its session has no idle_cpu_note to say so`);
  return session.idle_cpu_note;
}

// One metric's groups: the native and the web entries the results hold,
// each pass's numbers, the entries whose runs failed with their reasons,
// the entries a step could not be timed for with aggregate3's reason,
// the numbers measured during the store's load, the causes the notes
// give (`notes`, { <file>: text }), and the entries of the kind the
// results do not hold at all.
export function metricOf(metric, results, entries, notes = {}) {
  const groups = [];
  for (const kind of ["native", "web"]) {
    const of = metric[kind];
    const mine = entries.filter((one) => one.kind === kind);
    const values = {};
    const failed = {};
    const unrecorded = {};
    const during = {};
    const absent = {};
    let held = false;
    for (const pass of passIdsOf(results)) {
      const here = (values[pass] = {});
      const lost = (failed[pass] = {});
      const untimed = (unrecorded[pass] = {});
      const loading = (during[pass] = {});
      const out = (absent[pass] = []);
      const native = results.native[pass];
      const browser = browserOf(pass);
      // A pass not run holds its runtimes with no runs: none of them is
      // measured there, so the group is left out and the pass says why.
      const holds = kind === "native" ? new Set(notRunOf(native) !== null ? [] : (of.holds?.(native) ?? Object.keys(native.runtimes ?? {}))) : null;
      for (const one of mine) {
        const name = one.results ?? one.id;
        if (kind === "native") {
          if (!holds.has(name)) {
            out.push(one.id);
            continue;
          }
          const reasons = native.runtimes?.[name]?.failed ?? [];
          const session = native.runtimes?.[name]?.session;
          const ran = of.ran !== undefined ? of.ran(native, name) : ranOf(of.step === undefined ? null : session?.steps?.[of.step]?.not_recorded, session?.runs, reasons);
          const value = valueOf(of.at(native, name), ran);
          if (value !== null) here[one.id] = value;
          if (reasons.length > 0) lost[one.id] = reasons;
          const why = of.unrecorded !== undefined ? saidOf(of.unrecorded(native, name), session?.runs) : of.step === undefined ? null : unrecordedOf(session, of.step);
          if (why !== null) untimed[one.id] = why;
          const note = value === null ? null : duringOf(of, session, `${metric.id} ${pass} ${name}`);
          if (note !== null) loading[one.id] = note;
        } else {
          const record = results.web?.[name]?.[browser];
          if (record == null) {
            out.push(one.id);
            continue;
          }
          const value = record.cannot ? null : valueOf(of.at(record), ranOf(of.step === undefined ? null : record.steps?.[of.step]?.not_recorded, record.runs));
          if (value !== null) here[one.id] = value;
          if (record.cannot) lost[one.id] = [String(record.cannot)];
          const why = record.cannot || of.step === undefined ? null : unrecordedOf(record, of.step);
          if (why !== null) untimed[one.id] = why;
        }
      }
      if (out.length < mine.length) held = true;
      if (Object.keys(lost).length === 0) delete failed[pass];
      if (Object.keys(untimed).length === 0) delete unrecorded[pass];
      if (Object.keys(loading).length === 0) delete during[pass];
      if (out.length === 0) delete absent[pass];
    }
    // A kind the results hold in no pass has no group: no chart is drawn
    // over nothing. One they hold keeps its group even with no number in
    // it, so an entry whose every run failed is still named with its
    // reasons (the chart draws the names without bars), and an entry with
    // neither a number nor a reason reaches the check that stops the
    // build (unnumbered) rather than leaving with its group.
    if (!held) continue;
    const causes = {};
    for (const cause of CAUSES) {
      if (cause.metric !== metric.id || cause.kind !== kind || notes[cause.file] === undefined) continue;
      if (!notes[cause.file].includes(cause.quote)) throw new Error(`${cause.file} no longer says what the review quotes for ${cause.entry} on ${metric.id}: ${cause.quote}`);
      causes[cause.entry] = { quote: cause.quote, file: cause.file };
    }
    groups.push({
      kind,
      command: of.command,
      values,
      ...(Object.keys(failed).length ? { failed } : {}),
      ...(Object.keys(unrecorded).length ? { unrecorded } : {}),
      ...(Object.keys(during).length ? { during } : {}),
      ...(Object.keys(causes).length ? { causes } : {}),
      ...(Object.keys(absent).length ? { absent } : {}),
    });
  }
  return { id: metric.id, label: metric.label, unit: metric.unit, groups };
}

export function metricsOf(results, entries, notes = {}) {
  if (results == null) return [];
  return METRICS.map((metric) => metricOf(metric, results, entries, notes)).filter((metric) => metric.groups.length > 0);
}

// The code measures (SPEC §10, harness/code-measures.py); what each
// counts is the metrics copy's words (metricWordsOf).
export const MEASURES = [
  { id: "tokens", label: "Tokens", unit: "tokens" },
  { id: "chars", label: "Characters after the formatter", unit: "characters" },
  { id: "gzip", label: "Gzip of the formatted source", unit: "kB", scale: 1 / 1024 },
  { id: "files", label: "Files", unit: "files" },
];

// A folder's count of one measure, which must be a number: a missing or
// null count would be multiplied into a zero or a NaN that reads as a
// measurement, so it stops the build instead. Zero is a count.
function measureOf(measures, id, dir) {
  const value = measures[id];
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`${dir}/code-measures.json: ${id} is ${JSON.stringify(value) ?? "missing"}, not a number`);
  return value;
}

// The code measures, one bar for each folder of the review's
// repository: entries built from one folder (Qt Quick both ways, Ljós
// on the web's three) share its numbers, under the first one's name.
// `measured` is { <dir>: code-measures.json }.
export function measuresOf(measured, entries) {
  const dirs = [];
  const seen = new Set();
  for (const one of entries) {
    if (seen.has(one.dir) || measured[one.dir] == null) continue;
    seen.add(one.dir);
    dirs.push({ id: one.id, dir: one.dir, shared: entries.filter((other) => other.dir === one.dir && other.id !== one.id).map((other) => other.id) });
  }
  return MEASURES.map((measure) => ({
    id: measure.id,
    label: measure.label,
    unit: measure.unit,
    values: Object.fromEntries(dirs.map(({ id, dir }) => [id, round(measureOf(measured[dir], measure.id, dir) * (measure.scale ?? 1))])),
    shared: Object.fromEntries(dirs.filter((one) => one.shared.length > 0).map(({ id, shared }) => [id, shared])),
  }));
}

// The words the page says of each chart, code measure and pass: the
// metrics copy's (COPY-3-METRICS.json), verbatim, each chart's and
// measure's title and its line, each pass's label and its line. One the
// review holds and the copy has no words for stops the build: the page
// says nothing of its own about them.
export function metricWordsOf(copy, { metrics, measures, passes }) {
  const text = (key, value) => {
    if (typeof value !== "string" || value.trim() === "") throw new Error(`metrics copy: no ${key}`);
    return value.trim();
  };
  const of = (part, id, key) => text(`${part}.${id}.${key}`, copy?.[part]?.[id]?.[key]);
  return {
    metrics: metrics.map((metric) => ({ ...metric, label: of("metrics", metric.id, "title"), what: of("metrics", metric.id, "what") })),
    measures: measures.map((measure) => ({ ...measure, label: of("measures", measure.id, "title"), about: of("measures", measure.id, "what") })),
    passes: passes.map((pass) => ({ ...pass, label: of("passes", pass.id, "label"), what: of("passes", pass.id, "what") })),
    machine: text("machine", copy?.machine),
    source: text("source", copy?.source),
  };
}
