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
