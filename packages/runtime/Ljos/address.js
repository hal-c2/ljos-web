// The route of the page a site's prerender is making, as the site lists
// it (`prerender.pages`): a router there has no address to read it from.
// Its own module, so the prerender says it without taking the router in.
let prerendered;

// `route` while the page at it is made, null while a page that is none
// of a site's is, undefined after.
export const prerenderAt = (route) => {
  prerendered = route;
};
export const prerenderedAt = () => prerendered;

// What the router of a site's page loaded where the page was made, as the
// page carries it (`#ljos-loaded`, written by the site's build): `{
// location, waited, data }`, `waited` when the page was made once what
// it loaded had come, and each of `data` `[value]` for what a route's `load`
// gave, or null for one not carried. Read once: a hydrating router takes
// it for its first navigation, and none after it does.
let carried;
export function carriedLoads() {
  if (carried !== undefined) return null;
  carried = null;
  const element = typeof document === "undefined" ? null : document.getElementById?.("ljos-loaded");
  if (!element) return null;
  try {
    const read = JSON.parse(element.textContent);
    if (read && typeof read.location === "string" && Array.isArray(read.data)) carried = read;
  } catch {
    // Not what a build writes: the router loads as if nothing were carried.
  }
  return carried;
}
