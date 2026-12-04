Feature: A site says what it is to a search engine and a link's preview
  Any site ljos-web builds can say what it is in each page's HTML, with
  no script run: the build is given the site's `metadata` (its origin,
  name, image, locale and account) and each page's own title,
  description, type and image, and writes the rest. Each page names its
  one address at the site's home (canonical and `og:url`, the origin and
  its route, whatever base a preview is served below), the title,
  description and image a link to it shows (Open Graph, and the Twitter
  card, which reads Open Graph's where it has none of its own), and what
  it is (a JSON-LD `WebPage` of the `WebSite`). With an origin, the site
  has a `sitemap.xml` of every page and a `robots.txt` that names it; a
  bundle's own is kept. ljos.dev's build gives only what is its own,
  and its pages say what they said before.

  A picture its author names is an `<img>` too, its name the `alt` and
  its size as loaded the `width` and `height`, so a search engine and a
  reader with no script find it; it is said once, as an image.

  Covered by packages/runtime/site-tests/metadata.spec.js, by
  packages/runtime/tests/imagealt.spec.js for a named picture, and for
  ljos.dev by site-ljos/tests/canonical.spec.js.

  Scenario: A site exports a sitemap of its routes
    Given a site of the pages "/" and "/docs/" built with the origin "https://example.org"
    When the site is built
    Then its sitemap.xml lists "https://example.org/" and "https://example.org/docs/" and nothing else
    And its robots.txt lets every crawler in and names "https://example.org/sitemap.xml"

  Scenario: Each page has a canonical URL and its own OG title, description and image
    Given a site built with the origin "https://example.org", the name "Pages & Co" and the image "/og.png"
    And its page "/docs/" says its own type "article" and its own image
    When the site is built
    Then the page "/docs/" names "https://example.org/docs/" as its canonical address and og:url, once each
    And its og:title, og:description and og:type are the page's own
    And its og:image is the page's own image, and the home page's is "https://example.org/og.png"
    And its Twitter card is a large picture's, with the site's account

  Scenario: Each page says what it is in JSON-LD
    Given a site built with the origin "https://example.org" and the name "Pages & Co"
    When the site is built
    Then each page carries a JSON-LD WebPage with its address, title and description, part of the WebSite "Pages & Co"
    And no text the page gives ends the JSON-LD's script element

  Scenario: A page may say its own JSON-LD, or none
    Given a site built with the origin "https://example.org"
    And its page "/" gives its own JSON-LD, an Article
    And its page "/docs/" gives a list of two, an Article and a BreadcrumbList
    And its page "/about/" gives false for its JSON-LD
    When the site is built
    Then the page "/" carries that Article and no WebPage, in one JSON-LD script element
    And the page "/docs/" carries that list as it is given, in one JSON-LD script element
    And the page "/about/" carries no JSON-LD
    And no text the page gives ends the JSON-LD's script element

  Scenario: A site with no origin names no address
    Given a site built with metadata that gives no origin
    When the site is built
    Then no page names a canonical address or an og:url
    And the site has no sitemap.xml and no robots.txt
    But each page still has its Open Graph title

  Scenario: Metadata a preview could not read is refused before the build
    Given a site whose metadata gives the image "/og.png" and no origin
    When the site is built
    Then the build is refused, saying a preview asks for the image from anywhere
    And nothing is written

  Scenario: ljos.dev's pages say what they said before
    Given ljos.dev built with its origin from LJOS_SITE_ORIGIN
    When the site is built
    Then every page names its address there as canonical and og:url, once each
    And the sitemap lists every built page once, and robots.txt names it

  Scenario: An image's accessible name is its alt
    Given an Image whose Accessible.name is "A red and blue flag" and whose picture is 40 by 20
    When the picture has loaded
    Then the Image has an img whose alt is "A red and blue flag", whose width is 40 and whose height is 20
    And the Image is read as one image of that name
    And an Image nobody names has no img

  Scenario: An image no one names is no image to a reader
    Given an Image whose Accessible.description is "A flag" and which has no Accessible.name
    When the picture has loaded
    Then the Image has no role and no img
    And axe finds nothing wrong with it


  Scenario: A named picture from the site's root loads from the page's HTML
    Given a site whose named Image takes its source "/flag.png" from a property as the page runs
    When the site is built and its page is opened over HTTP
    Then the page's HTML has an img whose src is "/flag.png", as the address is written
    And the img loads the picture, with nothing refused or said in the console
