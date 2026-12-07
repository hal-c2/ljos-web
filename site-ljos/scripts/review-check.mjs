// What the review's data (bundle/Review/review.json) must hold for the
// page to draw no empty chart and no words in a number's place: each
// entry a chart's group holds in a pass has a number there, the reason
// its runs failed, or aggregate3's reason the step was not timed; each entry a code-measure chart names has its
// own code-measures.json. scripts/review-data.mjs stops on either, and
// tests/review-mail.spec.js reads the shipped data with them.

const numbered = (value) => value != null && typeof value.median === "number" && Number.isFinite(value.median);

// Each entry of a chart's group with no number, no failed run and no
// reason it was not timed,
// as "<metric> <pass>: <entry> (<id>) has no number", in the data's
// order. A group holds the entries of its kind the results hold for the
// pass, not the ones they leave out (`absent`).
export function unnumbered(review) {
  const found = [];
  for (const metric of review.metrics ?? []) {
    for (const group of metric.groups) {
      for (const pass of review.passes ?? []) {
        const values = group.values?.[pass.id] ?? {};
        const failed = group.failed?.[pass.id] ?? {};
        const unrecorded = group.unrecorded?.[pass.id] ?? {};
        const absent = new Set(group.absent?.[pass.id] ?? []);
        for (const one of review.frameworks) {
          if (one.kind !== group.kind || absent.has(one.id)) continue;
          if (numbered(values[one.id]) || (failed[one.id] ?? []).length > 0 || unrecorded[one.id] !== undefined) continue;
          found.push(`${metric.id} ${pass.id}: ${one.name} (${one.id}) has no number`);
        }
      }
    }
  }
  return found;
}

// Each entry a code-measure chart names without a code-measures.json of
// its folder (`measured`, { <dir>: measures }).
export function unmeasured(review, measured) {
  const found = [];
  for (const measure of review.measures ?? []) {
    for (const id of Object.keys(measure.values)) {
      const one = review.frameworks.find((framework) => framework.id === id);
      if (one === undefined) found.push(`${measure.id}: ${id} is no entry`);
      else if (measured[one.dir] == null) found.push(`${measure.id}: ${one.name} (${id}) has no ${one.dir}/code-measures.json`);
    }
  }
  return found;
}

// A pro or a con says what the framework is good or weak at, never where
// its entry placed in the benchmark: the charts show every number, and
// the user asked that the words not rehash them. So none ranks an entry
// ("10th of 13", "second-lowest", "behind only egui", "last"), counts it
// against the field ("of 13", "of all 26") or sets it against another
// entry by a ratio ("twice", "about half of", "ten times", "3×").
// An ordinal ranks only in a placing's context: before "of", "on", "in",
// "place", a comma or the sentence's end ("10th of 13", "2nd, behind"), as
// a superlative ("10th-lowest"), or after a verb that places ("starts
// last", "ranked 3rd"). So "3rd-party widgets" and "the last release" pass.
const ORDINAL = "first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|last";
const NUMBERED = "\\d+(?:st|nd|rd|th)";
const PLACES = "starts?|started|comes?|came|finish(?:es|ed)?|ends?|ended|ranks?|ranked|places?|placed|sits?|sat";
export const BENCHMARKED = [
  ["a rank", new RegExp(`\\b${NUMBERED}(?=\\s*(?:[.,;:)]|$)|\\s+(?:of|on|among|in|place)\\b)|\\b${NUMBERED}-\\w+est\\b|\\b(?:${PLACES})\\s+(?:dead\\s+)?(?:${ORDINAL}|${NUMBERED})\\b(?![-\\w])|\\b(?:${ORDINAL})(?:[- ](?:lowest|highest|fastest|slowest|smallest|largest|fewest|most|least))?\\s+(?:of|on|among|in)\\b|\\b(?:${ORDINAL})-\\w+est\\b|\\b(?:lowest|highest|fastest|slowest|smallest|largest|biggest|fewest|cheapest|leanest|quickest)\\b|\\bbehind only\\b|\\b(?:tied|level) with\\b|\\bthe leaders?\\b`, "iu")],
  ["an \"of N\" count", /\bof (?:all |the |its )?\d[\d,]*\b|\bamong (?:the )?\d+\b/iu],
  ["a ratio against another entry", /\b(?:\d+(?:\.\d+)?|two|three|four|five|six|seven|eight|nine|ten|twenty|hundred)\s*(?:times|×)|\btwice\b|\bhalf (?:of|as|the)\b|\b(?:a|one|two|three|four)[- ](?:half|third|thirds|quarter|quarters|fifth|fifths|tenth|tenths)\b/iu],
];

// Each pro or con that ranks, counts against the field or sets a ratio,
// as "<family> <pros|cons>[<i>]: <what> ("<match>"): <text>", in the data's
// order. review-data.mjs stops on any.
// The page sets a pro, con, gap (its text and its why) or entry summary
// as plain words, so a Markdown code mark in one would show as a backtick.
export function marked(review) {
  const found = [];
  for (const entry of review.frameworks ?? []) {
    if (entry.summary?.includes("`")) found.push(`${entry.id} summary: a backtick the page would show: ${entry.summary}`);
  }
  for (const family of review.families ?? []) {
    for (const side of ["pros", "cons", "gaps"]) {
      for (const [at, point] of (family[side] ?? []).entries()) {
        if (point.text?.includes("`")) found.push(`${family.id} ${side}[${at}]: a backtick the page would show: ${point.text}`);
        // A gap's why is set the same way as its text.
        if (point.why?.includes("`")) found.push(`${family.id} ${side}[${at}] why: a backtick the page would show: ${point.why}`);
      }
    }
  }
  return found;
}

export function benchmarked(review) {
  const found = [];
  for (const family of review.families ?? []) {
    for (const side of ["pros", "cons"]) {
      for (const [at, point] of (family[side] ?? []).entries()) {
        for (const [what, rule] of BENCHMARKED) {
          const hit = point.text.match(rule);
          if (hit !== null) found.push(`${family.id} ${side}[${at}]: ${what} ("${hit[0]}"): ${point.text}`);
        }
      }
    }
  }
  return found;
}
