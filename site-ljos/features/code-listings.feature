Feature: A page shows each listing once
  A docs page introduces an example's files and then runs them as one
  example with a tab for each file. The example is where a file is
  read, edited and run, so the page never also shows that file on its
  own: the same code twice is only more to read. Prose that introduced
  a file apart from its example still has something to point at.

  The rule is the code-block pipeline's (ljos-web/codeblocks), so the
  Astro site and ljos.dev place every example the same way. Covered by
  packages/runtime/tests/codeblocks.spec.js for the rule,
  site-ljos/scripts/build.mjs for the build's check, and
  site-ljos/tests/listings.spec.js for every built page, and
  site-ljos/tests/payload.spec.js for what a reader's browser loads.

  Scenario: An example replaces the listings of its files beside it
    Given a page with a listing of "filter.ts" and right under it an example of "filter.ts" and "Main.qml"
    When the site is built
    Then the page shows the example with a tab for each file
    And "filter.ts" is not listed on its own

  Scenario: A file introduced apart from its example points to its tab
    Given a page that lists "Main.qml" of an example, then says what "AppShell.qml" does and lists it
    When the site is built
    Then the example stands where "Main.qml" was, with a tab for "AppShell.qml"
    And where "AppShell.qml" was listed the page says it is a tab of the example above
    And no file's code is shown twice

  Scenario: A standalone listing of a file an example holds is dropped
    Given a page with a listing of "Main.qml" and, elsewhere, an example of several files whose "Main.qml" has the same code
    When the site is built
    Then only the example shows that code

  Scenario: A listing that runs with other files than the example's is not dropped
    Given a page with a listing of "Main.qml" that runs with a red "Panel.qml" the site gives it
    And an example whose "Main.qml" has the same code and whose "Panel.qml" is blue
    When the site is built
    Then the listing is not dropped for the example
    And the build says the two run with different files before it stops on the code shown twice

  Scenario: A file of the same name with other code stays, and the build says so
    Given a page with a listing of "theme.json" and an example whose "theme.json" has other code
    When the site is built
    Then both are shown
    And the build warns that the page shows two different "theme.json"

  Scenario: No built page shows the same listing twice
    Given every page the site builds
    When a page would show the same code in two places
    Then the build stops and names the page and both places

  Scenario: Where examples stand is decided by the build, not in the reader's browser
    Given the built site
    When a reader's browser loads what reruns an edited example
    Then it loads none of what places a page's examples
