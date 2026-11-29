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
// p95, max }).
export const METRICS = [
  {
    id: "open",
    label: "Open the folder cold",
    unit: "ms",
    native: {
      how: "From the process's start to the first frame that shows the list, read off the screen by the list-shown probe: the store parsed and the list painted.",
      command: "harness/native/shown.py, then harness/aggregate3.py",
      at: (pass, name) => pass.list_shown?.runtimes?.[name]?.shown_ms,
      holds: (pass) => Object.keys(pass.list_shown?.runtimes ?? {}),
    },
    web: {
      how: "From navigation to the first frame that answers input, with the store fetched and the list painted, in Playwright.",
      command: "harness/web/like.sh, then harness/aggregate3.py",
      at: (browser) => browser.first_answering_frame_ms,
    },
  },
  {
    id: "scroll",
    label: "Scroll the list",
    unit: "ms",
    native: {
      how: "The 95th percentile of the frame intervals while PageDown goes 2000 rows down the large folder.",
      command: "harness/native/like2.sh (the session's “2000 rows down”), then harness/aggregate3.py",
      at: (pass, name) => pass.runtimes?.[name]?.session?.steps?.["2000 rows down"]?.frame_p95_ms,
    },
    web: {
      how: "The 95th percentile of the frame intervals while PageDown goes 2000 rows down, in the browser.",
      command: "harness/web/like.sh (the session's “2000 rows down”), then harness/aggregate3.py",
      at: (browser) => browser.steps?.["2000 rows down"]?.frame_p95_ms,
    },
  },
  {
    id: "html",
    label: "Open the heavy HTML message",
    unit: "ms",
    native: {
      how: "From the Enter that opens the newsletter to the last frame that changes: its HTML parsed, sanitised and laid out.",
      command: "harness/native/like2.sh (the session's “open heavy HTML”), then harness/aggregate3.py",
      at: (pass, name) => pass.runtimes?.[name]?.session?.steps?.["open heavy HTML"]?.settle_ms,
    },
    web: {
      how: "From the Enter that opens the newsletter to the last frame that changes, in the browser.",
      command: "harness/web/like.sh (the session's “open heavy HTML”), then harness/aggregate3.py",
      at: (browser) => browser.steps?.["open heavy HTML"]?.settle_ms,
    },
  },
  {
    id: "attachment",
    label: "Open the message with the large attachment",
    unit: "ms",
    native: {
      how: "From the Enter that opens the message with the large attachment to the last frame that changes.",
      command: "harness/native/like2.sh (the session's “open large attachment”), then harness/aggregate3.py",
      at: (pass, name) => pass.runtimes?.[name]?.session?.steps?.["open large attachment"]?.settle_ms,
    },
    web: {
      how: "From the Enter that opens the message with the large attachment to the last frame that changes, in the browser.",
      command: "harness/web/like.sh (the session's “open large attachment”), then harness/aggregate3.py",
      at: (browser) => browser.steps?.["open large attachment"]?.settle_ms,
    },
  },
  {
    id: "search",
    label: "Search as you type, per key",
    unit: "ms",
    native: {
      how: "Each key of “quarterly report” to the frame that shows its results, every key of every run pooled: the 95th percentile.",
      command: "harness/native/like2.sh (the session's “search”), then harness/aggregate3.py",
      at: (pass, name) => pass.runtimes?.[name]?.session?.steps?.search?.every_input_lag_ms,
    },
    web: {
      how: "Each key of “quarterly report” to the frame that shows its results, every key of every run pooled: the 95th percentile.",
      command: "harness/web/like.sh (the session's “search”), then harness/aggregate3.py",
      at: (browser) => browser.steps?.search?.every_input_lag_ms,
    },
  },
  {
    id: "memory",
    label: "Memory after the session",
    unit: "MiB",
    native: {
      how: "The app's proportional set size (PSS: its own pages, and its share of the pages it shares) once the session is over.",
      command: "harness/native/like2.sh (cgroup PSS), then harness/aggregate3.py",
      at: (pass, name) => pass.runtimes?.[name]?.session?.pss_after_session_mib,
    },
    web: {
      how: "The proportional set size of the browser's whole process tree once the session is over: a page cannot be measured without its browser.",
      command: "harness/web/like.sh (PSS of the browser's processes), then harness/aggregate3.py",
      at: (browser) => browser.pss_after_session_mib_browser_tree,
    },
  },
];

// The browser a pass's web numbers come from: the GPU's on the GPU, the
// software path's on every software pass, as no browser has the native
// passes' other renderers.
export const BROWSER_OF = { gpu: "chromium-gpu" };
export const SOFTWARE_BROWSER = "chromium";
export const browserOf = (pass) => BROWSER_OF[pass] ?? SOFTWARE_BROWSER;

// Three figures where a number is below 100, whole above.
export const round = (value) => (Math.abs(value) >= 100 ? Math.round(value) : Math.round(value * 10) / 10);

// A stat or a pooled stat as a bar: the median and its runs' least and
// most, or a pooled percentile alone (`of` says which).
export function valueOf(stat) {
  if (stat == null || typeof stat !== "object") return null;
  if (typeof stat.p95 === "number") return { median: round(stat.p95), min: round(stat.p95), max: round(stat.p95), runs: stat.n, of: "p95" };
  if (typeof stat.median !== "number" || !Number.isFinite(stat.median)) return null;
  return { median: round(stat.median), min: round(stat.min ?? stat.median), max: round(stat.max ?? stat.median), runs: stat.n };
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

// The passes, the GPU first, each with how it ran: what drew, the
// browser its web numbers come from, the machine and the load.
export function passesOf(results) {
  const order = Object.keys(results.native ?? {});
  return order.map((id) => {
    const pass = results.native[id];
    const browser = browserOf(id);
    const runs = Object.values(pass.runtimes ?? {})
      .map((one) => one.session?.runs)
      .filter((n) => typeof n === "number");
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
      web: {
        browser,
        renderer: results.web_renderers?.[browser] ?? browser,
        version: [...new Set(seen.map((one) => one.version).filter(Boolean))].sort().join(", "),
      },
    };
  });
}

// One metric's groups: the native and the web entries the results hold,
// each pass's numbers, the entries whose runs failed with their reasons,
// and the entries of the kind the results do not hold at all.
export function metricOf(metric, results, entries) {
  const groups = [];
  for (const kind of ["native", "web"]) {
    const of = metric[kind];
    const mine = entries.filter((one) => one.kind === kind);
    const values = {};
    const failed = {};
    const absent = {};
    let held = false;
    for (const pass of Object.keys(results.native ?? {})) {
      const here = (values[pass] = {});
      const lost = (failed[pass] = {});
      const out = (absent[pass] = []);
      const native = results.native[pass];
      const browser = browserOf(pass);
      const holds = kind === "native" ? new Set(of.holds?.(native) ?? Object.keys(native.runtimes ?? {})) : null;
      for (const one of mine) {
        const name = one.results ?? one.id;
        if (kind === "native") {
          if (!holds.has(name)) {
            out.push(one.id);
            continue;
          }
          const value = valueOf(of.at(native, name));
          if (value !== null) here[one.id] = value;
          const reasons = native.runtimes?.[name]?.failed ?? [];
          if (reasons.length > 0) lost[one.id] = reasons;
        } else {
          const record = results.web?.[name]?.[browser];
          if (record == null) {
            out.push(one.id);
            continue;
          }
          const value = record.cannot ? null : valueOf(of.at(record));
          if (value !== null) here[one.id] = value;
          if (record.cannot) lost[one.id] = [String(record.cannot)];
        }
      }
      if (out.length < mine.length) held = true;
      if (Object.keys(lost).length === 0) delete failed[pass];
      if (out.length === 0) delete absent[pass];
    }
    // A kind the results hold in no pass has no group: no chart is drawn
    // over nothing. One they hold keeps its group even with no number in
    // it, so an entry whose every run failed is still named with its
    // reasons (the chart draws the names without bars), and an entry with
    // neither a number nor a reason reaches the check that stops the
    // build (unnumbered) rather than leaving with its group.
    if (!held) continue;
    groups.push({ kind, how: of.how, command: of.command, values, ...(Object.keys(failed).length ? { failed } : {}), ...(Object.keys(absent).length ? { absent } : {}) });
  }
  return { id: metric.id, label: metric.label, unit: metric.unit, groups };
}

export function metricsOf(results, entries) {
  if (results == null) return [];
  return METRICS.map((metric) => metricOf(metric, results, entries)).filter((metric) => metric.groups.length > 0);
}

// What each code measure counts (SPEC §10, harness/code-measures.py),
// in one line each.
export const MEASURES = [
  { id: "tokens", label: "Tokens", unit: "tokens", about: "Tokens as the language's own lexer reads them, comments and whitespace not counted, a string literal one token." },
  { id: "chars", label: "Characters after the formatter", unit: "characters", about: "Characters once comments are stripped and the language's standard formatter (rustfmt, dart format, prettier, qmlformat, ljos fmt and the like) has run, so neither dense nor loose formatting moves the number." },
  { id: "gzip", label: "Gzip of the formatted source", unit: "kB", about: "The formatted source of every file, end to end, through gzip -9: what repetition the measures above count twice, compressed away.", scale: 1 / 1024 },
  { id: "files", label: "Files", unit: "files", about: "The hand-written files the app is: no generated code, corpus, lock files or vendored libraries." },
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
    about: measure.about,
    values: Object.fromEntries(dirs.map(({ id, dir }) => [id, round(measureOf(measured[dir], measure.id, dir) * (measure.scale ?? 1))])),
    shared: Object.fromEntries(dirs.filter((one) => one.shared.length > 0).map(({ id, shared }) => [id, shared])),
  }));
}
