// What the review's data (bundle/Review/review.json) puts in a chart's
// group without a number: the page draws no empty group and no words in
// a missing bar's place, so an entry a group holds has a number, or the
// group names it in `without`, as left out until it is measured.
//
// A group holds every framework of its kind ("all": every framework). A
// counted metric (a size, a line count) has one number of each; a timed
// metric has a number of each in at least one renderer set, its separate
// run or Firefox's, and says of a set that has none "Not measured in
// this set".

const numbered = (value) => value != null && typeof value.median === "number" && Number.isFinite(value.median);

export function measuredSomewhere(metric, id) {
  if (metric.values !== undefined) return numbered(metric.values[id]);
  for (const values of Object.values(metric.sets ?? {})) if (numbered(values[id])) return true;
  for (const apart of Object.values(metric.apart ?? {})) if (numbered(apart.values?.[id])) return true;
  return numbered(metric.firefox?.[id]);
}

// Each entry of a chart's group with no number, as "<metric>: <entry>
// (<id>) has no number", in the data's order.
export function unnumbered(review) {
  const found = [];
  for (const metric of review.metrics) {
    for (const group of metric.groups) {
      if (group.apart === true) continue;
      const without = group.without ?? [];
      for (const one of review.frameworks) {
        if (group.kind !== "all" && one.kind !== group.kind) continue;
        if (without.includes(one.id) || measuredSomewhere(metric, one.id)) continue;
        found.push(`${metric.id}: ${one.name} (${one.id}) has no number`);
      }
    }
  }
  return found;
}

// A group's `without` that names an entry it does not hold, or one with
// a number now: the list says only what is left out today.
export function staleWithout(review) {
  const found = [];
  for (const metric of review.metrics) {
    for (const group of metric.groups) {
      for (const id of group.without ?? []) {
        const one = review.frameworks.find((framework) => framework.id === id);
        if (one === undefined || (group.kind !== "all" && one.kind !== group.kind)) found.push(`${metric.id}: ${id} is left out of a group that does not hold it`);
        else if (measuredSomewhere(metric, id)) found.push(`${metric.id}: ${one.name} (${id}) is left out but has a number`);
      }
    }
  }
  return found;
}
