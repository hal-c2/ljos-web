Feature: A totally biased review of mostly Rust UI frameworks
  The review (/review/) compares one mail app written in each framework:
  a mail reader over generated .eml files, with folders, threads, HTML
  and plain parts, attachments, ranked search and reply drafts. Every
  entry is on the page at once: one set of charts, measured one pass at
  a time, with the native apps on one scale and the web apps on
  another; the code measures; each feature's code in every entry; the
  MIME libraries; the same messages rendered by each; and each
  framework in a few words, said as plainly for Ljós as for the rest.

  The page is data (site-ljos/bundle/Review/review.json), written by
  site-ljos/scripts/review-data.mjs from one commit of the review's
  repository (hal-c2/ui-framework-review): its ENTRIES-3.json, each
  entry's excerpts.json and code-measures.json, its RESULTS.json and its
  screenshots/, and the words of each framework (PROSE-3.json). The page
  shows what that commit holds and nothing in its place where it holds
  nothing.

  The page's first load holds the intro, the entries, the charts and the
  addresses. The code measures, the code, the MIME libraries, the
  pictures and the words come once the page has loaded, so the first
  load keeps to every page's budget.

  Covered by site-ljos/tests/review-mail.spec.js, review-layout.spec.js
  and review-nav.spec.js, with the route in parity.spec.js,
  hydrate.spec.js, a11y.spec.js and payload.spec.js. A chart's scenarios
  run on the page wherever the commit has a RESULTS.json, and on a test
  fixture of one (tests/fixtures/review-results.json) wherever it does
  not.

  Background:
    Given the site is built

  Scenario: Every page leads to the review
    When a reader with no script opens any page
    Then its footer has a link "Framework review" to /review/

  Scenario Outline: Each shell's main navigation leads to the review
    Given a reader in the <shell> shell, <width> wide
    When they open the shell's main navigation
    Then it has a link to /review/ with words, not an icon alone
    And Tab reaches it, and Enter opens the review

    Examples:
      | shell     | width |
      | Elegant   | 1440  |
      | Elegant   | 390   |
      | Cyberpunk | 1440  |
      | Cyberpunk | 390   |
      | Workbench | 1440  |
      | Workbench | 390   |
      | Desktop   | 1440  |
      | Desktop   | 390   |

  Scenario: The home page names the review in its own words
    When a reader opens the home page
    Then a link to /review/ stands in its words, apart from the footer

  Scenario: Search finds the review
    When a reader searches for "biased"
    Then the results list "Totally biased review of mostly Rust UI frameworks", which leads to /review/

  Scenario: The intro says what the app is, at the body's size
    When a reader with no script opens /review/
    Then the page's heading is "Totally biased review of mostly Rust UI frameworks"
    And its first words say the app is a mail reader over generated .eml files, with folders, threads, HTML and plain parts, attachments, ranked search and reply drafts
    And the intro is set at the body's size, none of its lines longer than 80 characters
    And nowhere does the page say "issue", "Insights" or "New issue"

  Scenario: Every entry is in one set of charts
    Given the round's results
    When a reader opens /review/
    Then a chart for each of opening the folder cold, scrolling the list, opening the heavy HTML message, opening the message with the large attachment, searching per key, idle CPU after start and memory after the session
    And each chart draws the native entries on one scale and the web entries on another
    And each group names its unit, says lower is better, says how it was measured and names the command
    And under each group it says how the pass ran: the renderer, the environment, the machine, the runs and the load
    And no chart says an entry was measured in a separate run

  Scenario: The numbers are shown one pass at a time, the GPU's first
    Given the round's results
    When a reader opens /review/
    Then a radio group "Pass" offers each pass the results hold, and the GPU's is chosen
    And the passes stand in the order: each app's default renderer on the GPU, software at llvmpipe's default, software on 4 threads, each toolkit's own software renderer
    And in the GPU's pass the web entries' numbers are Chromium's on the GPU, and in each software pass Chromium's software path
    And no chart draws Firefox's runs
    When they choose another pass, with the pointer or the arrow keys
    Then every chart shows that pass's numbers alone
    And under each chart the pass names its load average over its runs, and says it ran on a loaded machine where the load went over 15
    And the web entries name their browsers' own load, not the native runs'

  Scenario: An entry whose runs failed is named, not drawn as nothing
    Given an entry whose runs failed in a pass
    When a reader chooses that pass
    Then the entry has no bar in that pass's charts
    And under the chart it is named with the reason the results give
    And an entry only some of whose runs failed keeps its bar from the rest, the failure said under the chart
    And an entry the results do not hold for that pass is said to be not measured in this run
    And a chart none of whose entries the pass measured is not drawn for that pass

  Scenario: A step a pass could not time says why, not drawn as nothing
    Given an entry a pass could not time a step of: no frame came, the app exited, or the step fell inside the store's load
    When a reader chooses that pass
    Then the entry has no bar in that step's chart
    And under the chart it is named with the results' own short reason
    And an entry only some of whose runs could not be timed keeps its bar from the rest, with how many runs could not and why

  Scenario: An app whose list could not be told shown says why, not drawn as nothing
    Given an app whose session never changed a frame in a pass, so its still window cannot be told from a shown list
    When a reader chooses that pass
    Then the app has no bar in the chart of opening the folder cold
    And under the chart it is named with the results' own short reason
    And refreshing the data writes the chart, the app named, rather than stopping on it

  Scenario: A number measured during the store's load says so
    Given an entry whose store was still loading when its idle CPU or a step was measured
    When a reader chooses that pass
    Then under the chart the entry is named with the results' own words for it: during the store's load

  Scenario: Ljós loses where it loses
    Given the round's results
    When a reader opens /review/
    Then the bars of each group stand in order, the least first, Ljós among them where its number puts it
    And nothing says Ljós's number in softer words than the others'
    And under the chart of opening the folder cold, one line quoted from the review's notes names the cause of Ljós's number, and the file it is quoted from
    And refreshing the data refuses to write that line once the notes no longer say it

  Scenario: No chart stands empty, and no placeholder stands in
    When a reader opens /review/
    Then no chart and no group of one stands without a bar
    And a chart with no bar in a pass is not drawn for that pass
    And no words stand in for a missing number
    And refreshing the data refuses to write a chart whose entry has no number and no reason, failed or not timed, naming the entry and the metric

  Scenario: Each entry says how its code is compiled
    When a reader with no script opens /review/
    Then the entries table has a column saying how each entry's code is compiled, in the words of the entry
    And a paragraph says Qt Quick is measured both ahead of time (qmlcachegen) and compiled at run time, CXX-Qt ahead of time, Qt Bridge at run time and Ljós at load
    And both Qt Quick entries stand in the same charts

  Scenario: Code measures instead of lines of code
    When a reader opens /review/ and the rest of it has come
    Then a chart each for tokens, formatted characters, gzip and files
    And each says in a line what it counts
    And a line says why lines of code do not compare across languages
    And only entries with a code-measures.json are in them
    And refreshing the data refuses to write an entry in them without one

  Scenario: The same feature in every entry's code
    When a reader opens /review/ and chooses the search
    Then Ljós's and Qt Quick's search paths stand first, side by side where the page is wide enough
    And every other entry with a search path is a checkbox under "Entries shown"
    When the reader checks every entry
    Then every entry with a search path shows its whole path, each step under its own title and its file and lines
    And each file and lines link to that file in the review's repository, at the commit the page is built from
    And no code line is cut off or scrolls sideways
    And an entry without a search path says it "has no search path in excerpts.json"

  Scenario: Search is the spec's ranked search
    When a reader reads what the page says of search
    Then it says a match in the subject ranks over one in the sender, which ranks over one in the body
    And that every word must match, the last one as a prefix
    And that the matches are highlighted, an empty result says so, and Escape clears the field

  Scenario: Each entry's MIME handling, its library and what it does not do
    When a reader opens /review/
    Then a table gives each entry, its MIME library and version, what it handled and what it did not
    And an entry that parses MIME itself says "none: hand-written"

  Scenario: The same messages rendered side by side
    When a reader opens /review/
    Then a radio group "Message" offers the newsletter, the newsletter with its images loaded, the hostile message and the survey's attachment strip
    And a radio group "Theme" offers light and dark
    And a grid shows each entry's picture of the chosen message and theme, captioned with its name and how it draws HTML
    And each picture loads lazily from the review's repository site at 1280 by 800, linked to the full picture, and no other page carries it
    And an entry with no picture says "no picture" and why
    And under the grid each entry's list of what it could not render, Ljós's too

  Scenario: Each framework in a few words, with no number the charts show
    When a reader opens /review/
    Then each framework has a section with its name as a heading and its entries' facts
    And where the words are written, its model, its ecosystem, what building it was like and what it fits
    And no words give a number in ms, MB or %
    And nothing calls Ljós Qt-compatible

  Scenario: With no script, the page says where the rest of the review is
    When a reader with no script opens /review/
    Then the intro, the entries, the charts and "Where to find each one" stand
    And a line says how much code each is, each entry's code, its MIME library, its pictures and a few words on each framework come once the page has loaded
    And "Run it yourself" links the review's repository at the commit the page is built from

  Scenario: Each address is linked once
    When a reader with no script opens /review/
    Then "Where to find each one" links each address once
    And each entry's folder in the review's repository, once
    And entries that share an address stand together under one item

  Scenario Outline: The review reads on a phone, at a desk and on a wide screen, light and dark
    When a reader opens /review/ <width> wide, in light or dark
    Then nothing stands wider than the window, and no part of the page runs past its right edge
    And no text is cut short with "…", and no word breaks in its middle
    And axe finds nothing to ask, contrast included

    Examples:
      | width |
      | 390   |
      | 1440  |
      | 2000  |
      | 2560  |

  Scenario: Less motion fades the bars in, it does not snap them
    Given a reader who asks for less motion
    When they choose another pass
    Then the bars stand at their length and fade in
    But for a reader who did not ask, they grow as they fade in
