// The style rules a prerendered page is written with (`./prerender.js` makes
// each page of a site in one process, which has the rules of those before).

const said = (html) => new Set([...html.matchAll(/ class="([^"]*)"/g)].flatMap(([, names]) => names.split(" ")));

// `selector` without what stands in its brackets, which may hold where a class
// is not (`:not(.a)`), or for one of several (`:is(.a, .b)`).
function outside(selector) {
  const less = selector.replace(/\([^()]*\)|\[[^[\]]*\]/g, "");
  return less === selector ? less : outside(less);
}

// The rules of `css` that may be for something in `html`. One is left out only
// where each of its selectors asks for a class of the runtime's (`qq-…`) that
// nothing there has.
export function needed(css, html) {
  const has = said(html);
  const may = (selector) => (selector.match(/(?<=\.)qq-[\w-]+/g) ?? []).every((name) => has.has(name));
  return css.replace(/\/\*[^]*?\*\//g, "").replace(/([^{}]+)\{[^{}]*\}/g, (rule, selectors) => (outside(selectors).split(",").some(may) ? rule : ""));
}
