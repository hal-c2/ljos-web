Feature: The site's links are the page's own links
  Every page of the site is prerendered, and every way the site offers
  to go somewhere (the header, the docs' sidebar, the page before and
  after, the front page's calls to action and its words) is an `a`
  with the address it goes to, at the base the site was built for.
  A reader with no script follows them, a crawler finds every page
  through them, and a middle press or a press with a modifier opens
  one in a new tab. With script, a plain press shows the page in the
  page already open, keeping the address and the history.

  Covered by site-ljos/tests/links.spec.js (a deploy since the tab was
  opened, in site-ljos/tests/nav.spec.js with every header and footer link
  in every shell), and for any item whose
  role is a link by packages/runtime/tests/links.spec.js and the
  prerender test in packages/runtime/site-tests/prerender.spec.js.

  Background:
    Given the site is built for a base, "/" or "/ljos-web/"

  Scenario: The header names every section with a link
    When a reader with no script opens any page
    Then the header has a link to the front page, to the docs and to the live demos
    And each link's address starts at the base

  Scenario: Every page links to the community principles the project follows
    When a reader with no script opens any page
    Then its footer has a link "Community principles" to https://community-software.org/
    And the front page says Ljós strives to follow them, with a link "Community Software" there

  Scenario: Every page names its icon at the base
    When any built page is read as HTML
    Then its head links the site's icon at the base, which the build wrote

  Scenario: Every link of the site goes to a page the build wrote
    When every built page is read as HTML, with no script
    Then every address on it inside the base names a page the build wrote

  Scenario: The front page leads to the docs and the demos
    When a reader with no script opens the front page
    Then it links to the docs' first page, to the first app and to the live demos

  Scenario: A docs page leads on
    When a reader with no script opens a docs page that is neither the first nor the last
    Then it links to the page before it and the page after it, in the sidebar's order

  Scenario: Without script, a link is followed and the way back is the browser's
    Given a reader with no script on the front page
    When they press "What is Ljós?"
    Then they are on the docs' first page
    When they go back
    Then they are on the front page

  Scenario: An address of a heading lands on that heading, with or without script
    Given a docs page whose heading is below the first screen
    When a reader with no script opens the page at that heading's address
    Then the heading is near the top of the screen
    When a reader with script opens it there
    Then the heading is near the top of the screen
    And so it is for a heading whose name is not all ASCII

  Scenario: With script, a plain press shows the page in place
    Given a reader on the front page with script
    When they press "Docs" in the header
    Then the address is the docs' first page and its title is the tab's
    And the page was not loaded again
    When they press a link to another docs page
    Then that page is shown, read from the reading the build wrote beside its HTML
    And the page was still not loaded again
    When they go back twice
    Then the front page is shown, and the page was still not loaded again

  Scenario: With script, a press on a link in a page's words shows that page, and a finger's drag from it scrolls
    Given a reader with script on the docs' first page
    When they press the link "ljos observe" in the page's words
    Then the address is the observer's page
    When they go back and drag the page up from that link with a finger
    Then the page has scrolled, and the address is still the docs' first page

  Scenario: With script, a link in a page's words to a heading whose name is not ASCII lands on it
    Given a docs page with a heading "Where Ljós and Qt differ" out of view
    When a reader presses a link in the page's words to that heading, its address percent-encoded
    Then the heading is in view

  Scenario: With script, back comes to where the reader was on the page
    Given a reader with script, scrolled down the docs' first page
    When they press a link to another page
    Then that page is shown from its top
    When they scroll the other page down and go back
    Then the docs' first page is shown scrolled where they left it
    When they go forward
    Then the other page is shown scrolled where they left it

  Scenario: A middle press opens a new tab
    Given a reader on the front page with script
    When they middle-press "Docs" in the header
    Then a new tab opens on the docs' first page
    And the front page stays where it was

  Scenario: An address the site has no page for
    When a reader asks for an address inside the base that names no page
    Then the server answers 404 with the site's own page for it
    And that page has the header, says the page was not found, and links to the front page
    And its footer links to the community principles
    And every address on it starts at the base, whatever depth it was served at

  Scenario Outline: Every header and footer link shows its page, from any page, in the <shell> shell
    Given a reader with script in the <shell> shell
    When they open each of the front page, a docs page, the demos and the light page
    And from each they press every link of the header and every link of the footer to a page of the site
    Then each press shows that page's own content, at its address
    And no press says "This page could not be loaded."

    Examples:
      | shell     |
      | elegant   |
      | cyberpunk |
      | workbench |
      | desktop   |

  Scenario: A page a deploy replaced since the tab was opened comes as the reader goes to it
    Every deploy replaces the site whole, and the files a page fetches as
    the reader goes to another page with it. The build names itself in
    every page, and a tab whose page cannot be fetched asks the server
    which build it has now.
    Given a reader with script on the front page
    And the site is deployed again, so the files the tab has not fetched yet are gone
    When they press "Demos" in the header
    Then the tab is loaded again on the demos' address, from the new build
    And the demos page is shown, not "This page could not be loaded."

  Scenario: Try again brings a page a deploy replaced
    Given a reader with script on the front page, whose tab reloads only once for a build
    And the site is deployed again, so the files the tab has not fetched yet are gone
    And their press on "Demos" said "This page could not be loaded."
    When they press "Try again"
    Then the tab is loaded again on the demos' address, and the demos page is shown

  Scenario: Try again asks again in place when the site was not deployed again
    Given a reader with script whose connection dropped as they went to the demos
    And the page said "This page could not be loaded."
    When the connection is back and they press "Try again"
    Then the demos page is shown without the tab being loaded again
