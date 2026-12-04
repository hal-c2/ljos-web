// What a site says of itself to a search engine and a link's preview is
// written into each page's HTML by the build (`metadata`), for any site:
// its address at the site's home, its Open Graph and Twitter tags, its
// JSON-LD, and a sitemap and robots.txt that list every page. ljos.dev's
// own build gives only what is its own (site-ljos/scripts/build.mjs).
// The scenarios are site-ljos/features/metadata.feature.
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSite } from "../site.js";
import { bundle, qmlc } from "./bundle.js";
import { expect, part, serve, shared, test } from "./served.js";

const ORIGIN = "https://example.org";

// The head's elements of one kind, as `[key, value]`: a meta's property or
// name and its content, a link's rel and its address.
function head(html) {
  const at = html.slice(0, html.indexOf("</head>"));
  const unescape = (text) => text.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  return {
    meta: [...at.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]*)"/g)].map(([, key, value]) => [key, unescape(value)]),
    canonical: [...at.matchAll(/<link rel="canonical" href="([^"]*)"/g)].map(([, value]) => unescape(value)),
    jsonLd: [...at.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(([, text]) => JSON.parse(text)),
  };
}
const one = (found, key) => found.meta.filter(([name]) => name === key).map(([, value]) => value);

test.describe("a site built with its metadata", () => {
  test.describe.configure({ mode: "serial" });
  let made;

  test.beforeAll(shared("build the site", async () => {
    made = bundle("pages");
    await part("build the site", () =>
      buildSite({
        dir: made.dir,
        out: made.out,
        qmlc,
        metadata: { origin: ORIGIN, name: "Pages & Co", image: "/og.png", imageAlt: "The site's mark", locale: "en_US", twitter: "@pages" },
        prerender: {
          pages: [
            { route: "/", title: "Home — Pages", description: "Where the pages start.", props: { route: "/" } },
            {
              route: "/docs/",
              title: "Docs — Pages",
              description: "How to read the <docs>.",
              type: "article",
              image: "https://images.example.net/docs.png",
              imageAlt: "A page of the docs",
              props: { route: "/docs/" },
            },
          ],
        },
      }),
    );
  }));
  test.afterAll(shared("remove the bundle", async () => made?.remove()));

  test("each page names its address at the site's home once", () => {
    for (const route of ["/", "/docs/"]) {
      const found = head(readFileSync(join(made.out, route.slice(1), "index.html"), "utf8"));
      expect(found.canonical, route).toEqual([`${ORIGIN}${route}`]);
      expect(one(found, "og:url"), route).toEqual([`${ORIGIN}${route}`]);
    }
  });

  test("each page's preview has its own title, description and image", () => {
    const home = head(readFileSync(join(made.out, "index.html"), "utf8"));
    expect(Object.fromEntries(home.meta.filter(([key]) => key.startsWith("og:") || key.startsWith("twitter:")))).toEqual({
      "og:url": `${ORIGIN}/`,
      "og:type": "website",
      "og:title": "Home — Pages",
      "og:description": "Where the pages start.",
      "og:site_name": "Pages & Co",
      "og:locale": "en_US",
      "og:image": `${ORIGIN}/og.png`,
      "og:image:alt": "The site's mark",
      "twitter:card": "summary_large_image",
      "twitter:site": "@pages",
      "twitter:image:alt": "The site's mark",
    });
    const docs = head(readFileSync(join(made.out, "docs/index.html"), "utf8"));
    expect(one(docs, "og:type")).toEqual(["article"]);
    expect(one(docs, "og:title")).toEqual(["Docs — Pages"]);
    expect(one(docs, "og:description")).toEqual(["How to read the <docs>."]);
    expect(one(docs, "og:image")).toEqual(["https://images.example.net/docs.png"]);
    expect(one(docs, "og:image:alt")).toEqual(["A page of the docs"]);
    // Its description is said once, as before, by its own meta.
    expect(one(docs, "description")).toEqual(["How to read the <docs>."]);
  });

  test("each page says what it is in JSON-LD", () => {
    const docs = head(readFileSync(join(made.out, "docs/index.html"), "utf8"));
    expect(docs.jsonLd).toEqual([
      {
        "@context": "https://schema.org",
        "@type": "WebPage",
        url: `${ORIGIN}/docs/`,
        name: "Docs — Pages",
        description: "How to read the <docs>.",
        isPartOf: { "@type": "WebSite", name: "Pages & Co", url: `${ORIGIN}/` },
      },
    ]);
    // No text in it ends its element.
    expect(readFileSync(join(made.out, "docs/index.html"), "utf8")).not.toContain("<docs>.\"");
  });

  test("the sitemap lists every page at its address, and robots.txt names it", () => {
    expect(readFileSync(join(made.out, "sitemap.xml"), "utf8")).toBe(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${ORIGIN}/</loc></url>\n  <url><loc>${ORIGIN}/docs/</loc></url>\n</urlset>\n`,
    );
    expect(readFileSync(join(made.out, "robots.txt"), "utf8")).toBe(`User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);
  });
});

// A page's own `jsonLd` is written in place of the WebPage, as it is
// given: one object, or a list in one element; `false` writes none.
test("a page's own JSON-LD is written in place of the WebPage, and false writes none", async () => {
  const made = bundle("pages");
  const article = { "@context": "https://schema.org", "@type": "Article", headline: "Where </script> starts", author: { "@type": "Person", name: "A. Writer" } };
  const list = [
    { "@context": "https://schema.org", "@type": "Article", headline: "Docs" },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Docs", item: `${ORIGIN}/docs/` }] },
  ];
  try {
    await part("build the site", () =>
      buildSite({
        dir: made.dir,
        out: made.out,
        qmlc,
        metadata: { origin: ORIGIN, name: "Pages" },
        prerender: {
          pages: [
            { route: "/", title: "Home", jsonLd: article, props: { route: "/" } },
            { route: "/docs/", title: "Docs", jsonLd: list, props: { route: "/docs/" } },
            { route: "/about/", title: "About", jsonLd: false, props: { route: "/about/" } },
          ],
        },
      }),
    );
    const html = (route) => readFileSync(join(made.out, route.slice(1), "index.html"), "utf8");
    expect(head(html("/")).jsonLd).toEqual([article]);
    expect(head(html("/docs/")).jsonLd).toEqual([list]);
    expect(head(html("/about/")).jsonLd).toEqual([]);
    // What the author gives ends no element, as the WebPage does not.
    expect(html("/")).not.toContain("Where </script>");
    // The rest of the head is as any page's.
    expect(one(head(html("/about/")), "og:title")).toEqual(["About"]);
  } finally {
    made.remove();
  }
});

test("a site with no origin has no address, sitemap or robots.txt, and keeps its preview", async () => {
  const made = bundle("pages");
  try {
    await buildSite({ dir: made.dir, out: made.out, qmlc, metadata: { name: "Pages" }, prerender: { pages: [{ route: "/", title: "Home", props: { route: "/" } }] } });
    const found = head(readFileSync(join(made.out, "index.html"), "utf8"));
    expect(found.canonical).toEqual([]);
    expect(one(found, "og:url")).toEqual([]);
    expect(one(found, "og:title")).toEqual(["Home"]);
    expect(one(found, "twitter:card")).toEqual(["summary"]);
    expect(existsSync(join(made.out, "sitemap.xml"))).toBe(false);
    expect(existsSync(join(made.out, "robots.txt"))).toBe(false);
  } finally {
    made.remove();
  }
});

test("a site built with no metadata says none", async () => {
  const made = bundle("pages");
  try {
    await buildSite({ dir: made.dir, out: made.out, qmlc, prerender: { pages: [{ route: "/", title: "Home", props: { route: "/" } }] } });
    const found = head(readFileSync(join(made.out, "index.html"), "utf8"));
    expect(found.canonical).toEqual([]);
    expect(found.meta.filter(([key]) => key.startsWith("og:") || key.startsWith("twitter:"))).toEqual([]);
    expect(found.jsonLd).toEqual([]);
    expect(existsSync(join(made.out, "sitemap.xml"))).toBe(false);
  } finally {
    made.remove();
  }
});

const REFUSED = [
  ["an origin with a path", { metadata: { origin: "https://example.org/site/" } }, /metadata.origin is a scheme and host with no path/],
  ["a field metadata has not", { metadata: { origin: ORIGIN, author: "me" } }, /metadata has no author/],
  ["an image path with no origin", { metadata: { image: "/og.png" } }, /metadata.image "\/og.png" is a path, and a preview asks for it from anywhere/],
  ["a relative image", { metadata: { origin: ORIGIN, image: "og.png" } }, /metadata.image is a whole address or a path from the site's root/],
  ["a twitter account with no @", { metadata: { twitter: "pages" } }, /metadata.twitter is the site's account/],
  ["a page's jsonLd that is text", { metadata: { origin: ORIGIN }, prerender: { pages: [{ route: "/", jsonLd: "{}" }] } }, /the route \/'s jsonLd is the JSON-LD written for it/],
];
for (const [what, options, refusal] of REFUSED) {
  test(`metadata with ${what} is refused before anything is built`, async () => {
    const made = bundle("pages");
    try {
      await expect(buildSite({ dir: made.dir, out: made.out, qmlc, ...options })).rejects.toThrow(refusal);
      expect(existsSync(made.out)).toBe(false);
    } finally {
      made.remove();
    }
  });
}

// A named picture whose address comes from the page as it runs, from the
// site's root: the page's HTML loads it from the site, as the painted
// picture does, and not from wherever the prerender read its program.
test("a named picture from the site's root loads from the page's HTML", async ({ page }) => {
  const made = bundle("pictured");
  let server;
  try {
    await part("build the site", () => buildSite({ dir: made.dir, out: made.out, qmlc, prerender: { pages: [{ route: "/" }] } }));
    copyFileSync(join(import.meta.dirname, "../tests/scenes/pictures/flag.png"), join(made.out, "flag.png"));
    const html = readFileSync(join(made.out, "index.html"), "utf8");
    expect([...html.matchAll(/<img [^>]*src="([^"]*)"/g)].map(([, src]) => src)).toEqual(["/flag.png"]);
    server = await part("serve it", () => serve(made.out));
    const said = [];
    page.on("console", (message) => message.type() === "error" && said.push(message.text()));
    page.on("pageerror", (error) => said.push(error.message));
    await page.goto(`${server.origin}/`);
    const picture = page.locator("img.qq-picture[alt='A red and blue flag']");
    await expect(picture).toHaveCount(1);
    await expect.poll(() => picture.evaluate((img) => img.complete && img.naturalWidth)).toBe(40);
    expect(said).toEqual([]);
  } finally {
    await server?.stop();
    made.remove();
  }
});
