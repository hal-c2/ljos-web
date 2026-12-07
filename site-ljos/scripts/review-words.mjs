// A framework's pros, cons and gaps as review-data.mjs reads them: the
// pros and cons from --prose (or the copy's words), the gaps from --gaps,
// each checked as the rest of the words are (no number the charts show,
// Ljós never called Qt-compatible) and each with the addresses that show
// it. A gap says why it is one: "a", the framework cannot do it yet; "b",
// the framework can, but the entry did not. The page shows both.
//
//   pros, cons: [{ text, sources: [url] }]
//   gaps: [{ text, reason: "a" | "b", why, sources: [url, ...] }]

// Words with a number the charts show, or that call Ljós what it is
// not, stop the build: the words say what the charts cannot.
export const NUMBERED = /\d\s*(?:ms|MB|MiB|kB|%)/u;
const QT_COMPATIBLE = /qt[- ]compatib/iu;
export const REASONS = ["a", "b"];

/** A part of the words, trimmed, or an error naming where it stands. */
export function saidOf(where, text) {
  if (typeof text !== "string" || text.trim() === "") throw new Error(`${where}: no text`);
  if (NUMBERED.test(text)) throw new Error(`${where}: a number the charts show: ${text.match(NUMBERED)[0]}`);
  if (QT_COMPATIBLE.test(text)) throw new Error(`${where}: Ljós is not Qt-compatible`);
  return text.trim();
}

function sourcesOf(where, sources, fewest) {
  if (!Array.isArray(sources)) throw new Error(`${where}: sources is not a list`);
  if (sources.length < fewest) throw new Error(`${where}: no source says so`);
  return sources.map((url, at) => {
    if (typeof url !== "string" || !/^https:\/\/\S+$/u.test(url)) throw new Error(`${where} sources[${at}]: not an https address: ${url}`);
    return url;
  });
}

/** A family's pros or cons: each a point and where it is shown; none where the words say none. */
export function pointsOf(where, list) {
  if (list === undefined) return undefined;
  if (!Array.isArray(list)) throw new Error(`${where}: not a list`);
  return list.map((one, at) => ({ text: saidOf(`${where}[${at}] text`, one?.text), sources: sourcesOf(`${where}[${at}]`, one?.sources ?? [], 0) }));
}

/** A family's gaps: each what it does not do, its reason, why and at least one source. */
export function gapsOf(where, list) {
  if (list === undefined) return undefined;
  if (!Array.isArray(list)) throw new Error(`${where}: not a list`);
  return list.map((one, at) => {
    const here = `${where}[${at}]`;
    if (!REASONS.includes(one?.reason)) throw new Error(`${here}: reason is ${JSON.stringify(one?.reason)}, not "a" (the framework cannot yet) or "b" (not done in this entry)`);
    return { text: saidOf(`${here} text`, one.text), reason: one.reason, why: saidOf(`${here} why`, one.why), sources: sourcesOf(here, one.sources, 1) };
  });
}

/**
 * What a family carries beside its words: `{ pros?, cons?, gaps? }` from
 * its copy words, its prose words and the gaps file, each left out where
 * none is given, so a review made without them is as it was. Each list is
 * picked on its own: the copy's when the copy has that list, even an empty
 * one, else the prose's, so copy words without pros still show the prose's.
 */
export function listsOf(id, copy, prose, gaps) {
  const out = {};
  const listOf = (key) => (copy?.[key] !== undefined ? copy[key] : prose?.[key]);
  const pros = pointsOf(`words ${id} pros`, listOf("pros"));
  const cons = pointsOf(`words ${id} cons`, listOf("cons"));
  const gapped = gapsOf(`gaps ${id}`, gaps?.[id]);
  if (pros !== undefined) out.pros = pros;
  if (cons !== undefined) out.cons = cons;
  if (gapped !== undefined) out.gaps = gapped;
  return out;
}
