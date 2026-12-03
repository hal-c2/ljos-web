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
