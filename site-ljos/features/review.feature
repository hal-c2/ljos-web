Feature: A totally biased review of mostly Rust UI frameworks
  The review (/review/) compares one mail app written in each framework:
  a mail reader over .eml files, with folders, threads, HTML
  and plain parts, attachments, ranked search and reply drafts. A reader
  picks what to compare, and every part of the page shows those entries
  alone: the entries, the charts (Ljos.Charts, each bar with its runs'
  range), the code measures, each feature's code, the MIME libraries,
  the same messages rendered by each, and each framework in a few
  words, said as plainly for Ljós as for the rest.

  The page is data (site-ljos/bundle/Review/review.json), written by
  site-ljos/scripts/review-data.mjs from one commit of the review's
  repository (hal-c2/ui-framework-review): its ENTRIES-3.json, each
  entry's excerpts.json and code-measures.json, its RESULTS.json and its
  screenshots/, the words of each framework (PROSE-3.json) and the
  page's own words (COPY-3.json, --copy). The page writes no words of
  its own about the entries: what it says of them is the data's. It
  shows what that commit holds and nothing in its place where it holds
  nothing.

  The page's first load holds the intro, the picker, the entries and the
  numbers' accessible lists. The charts' drawing (Ljos.Charts and its
  wasm), the code measures, the code, the MIME libraries, the pictures
  and the words come once the page is up, so the first load keeps to
  every page's budget and nothing waits on them to paint.

  Covered by site-ljos/tests/review-mail.spec.js, review-pick.spec.js,
  review-layout.spec.js, review-nav.spec.js, review-foot.spec.js,
  review-history.spec.js and review-words.spec.js, with the route in
  parity.spec.js, hydrate.spec.js, a11y.spec.js and payload.spec.js. A
  chart's scenarios run on the page wherever the commit has a
  RESULTS.json, and on a test fixture of one
  (tests/fixtures/review-results.json) wherever it does not.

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
    And its first words say the app is a mail reader over .eml files
    And the intro is set at the body's size, none of its lines longer than 80 characters
    And nowhere does the page say "issue", "Insights" or "New issue"

  Scenario: The page's words are the data's
    When review-data.mjs is given a copy file with --copy
    Then review.json carries its words: the intro, the picker's line, the line for a reader with no script, each section's line, the compile labels and footnote and each framework's words
    And the page shows those words and no others of its own about the entries
    And without a copy file the page keeps the words it had
    When review-data.mjs is also given a copy file of the metrics and passes with --metrics-copy
    Then each metric's and code measure's title and what it measures, each pass's label and what it is, the machine and where the numbers come from are that file's, word for word
    And refreshing the data refuses a metric, code measure or pass that file does not name, naming it, and refuses a machine line that disagrees with the results' threads, memory or kernel
    When review-data.mjs is also given the copy of Ljós's load with --load-copy
    Then the line on why Ljós's list comes last is that file's cause, word for word

  Rule: A reader picks what to compare

    Scenario: A small set is picked to begin with, Ljós in it
      When a reader opens /review/ with no pick in its address
      Then Ljós, Qt Quick, egui, Slint and Flutter are picked
      And the entries, the charts, the code measures, the code, the MIME table, the pictures and the words show those five alone

    Scenario: Picking an entry adds it everywhere, and the address keeps the pick
      Given a reader on /review/
      When they check "Iced" under "Frameworks to compare", with the pointer or Space
      Then Iced stands in the entries, every chart that has it, the code, the MIME table, the pictures and the words
      And the page's address says what is picked, so a reload or a shared link opens the same pick
      And going back does not step through each pick

    Scenario: At least two stay picked
      Given a reader with two entries picked
      When they uncheck one of them
      Then it stays picked, and the picker's line says at least two are compared

    Scenario: Going to the review with another pick shows that pick
      Given a reader on /review/ with a pick in its address
      When they follow a link to /review/ with another pick, or none
      Then the page shows the pick that address names
      And going back shows the pick they left

    Scenario: A shared link keeps the entries the review still has
      When a reader opens /review/ with an address that names an entry the review lacks among ones it has
      Then the entries it has are picked and the one it lacks is left out
      And an address that names fewer than two the review has opens the default pick

    Scenario: The picker groups the entries native and web
      When a reader opens /review/
      Then a group "Frameworks to compare" holds a checkbox for every entry, the native ones and the web ones apart
      And Tab reaches the checkboxes in order and Space checks one

    Scenario: With no script, the default set stands and the picker says it needs script
      When a reader with no script opens /review/
      Then the entries, the numbers' lists and the line saying what comes later are the default set's
      And the picker says that picking needs script

  Rule: Each entry carries its own addresses and its compile mode

    Scenario: Each entry is a card with its addresses on it
      When a reader with no script opens /review/
      Then "The entries" holds a card for each picked framework, its picked entries in it
      And each entry names its kind, what it is written in, the version measured and where it runs
      And each card names the framework once, an entry named again only where its name is not the framework's or the card holds more than one
      And each card links the framework's site once, and each entry its folder in the review's repository at the commit its code is read from, the one its numbers were measured on
      And a web entry the review's site serves links its run there
      And no section "Where to find each one" stands on the page

    Scenario: Each address is linked once per card, section or tab
      When a reader opens /review/ and picks every entry
      Then within any one card, framework's section at the foot or tab panel no address is linked twice
      And entries that share an address stand in one card under it
      And outside the cards, the frameworks' sections, the pictures' tiles and the tab panels, the page's content (not the site's header or footer) links no address it shows twice, nor one a card, section, tile or panel links

    Scenario: Each entry says how its code is compiled on the entry itself
      When a reader with no script opens /review/
      Then each entry's card shows its compile mode as a short label: ahead of time, at load, at run time, by its build tool or in the page
      And no paragraph in the page's body explains compile modes
      And a footnote at the foot of the page says, in a sentence, why each entry says how it is compiled
      And both Qt Quick entries stand in the same charts, one labelled ahead of time and one at run time

  Rule: The numbers

    Scenario: Every picked entry is in one set of charts, drawn by Ljos.Charts
      Given the round's results
      When a reader opens /review/
      Then a chart for each metric the results hold (opening the folder cold, scrolling the list, opening the heavy HTML message, opening the message with the large attachment, searching per key, idle CPU after start and memory after the session), the picked native entries on one scale and the picked web entries on another
      And each chart is a Ljos.Charts bar chart, each bar its median with a line over the runs' range
      And each chart says under its title, in one line of the copy's words, what it measures, then its unit and that lower is better
      And no chart names the command or how the pass ran
      And the charts' labels are set in the site's face, drawn once that face has loaded
      And a group none of whose entries is picked is not drawn
      And one line under the charts names the machine and says where the scripts and raw results are, linking nothing, as "Run it yourself" links the review's repository for the page

    Scenario: The charts never hold up the page
      When a reader opens any page
      Then no first load carries Ljos.Charts or its wasm
      When a reader opens /review/
      Then the page paints and answers before any chart is drawn
      And each group's list of numbers, one item per entry ("Ljós: 422 ms"), stands from the first paint and stays for a screen reader once the chart is drawn

    Scenario: The numbers are shown one pass at a time, the GPU's first
      Given the round's results
      When a reader opens /review/
      Then a radio group "Pass" offers each pass the results hold, and the GPU's is chosen where it is one
      And the passes stand in the order: each app's default renderer on the GPU, software at llvmpipe's default, software on 4 threads, each toolkit's own software renderer, each named in the metrics copy's words
      And in the GPU's pass the web entries' numbers are Chromium's on the GPU, and in each software pass Chromium's software path
      And no chart draws Firefox's runs
      When they choose another pass, with the pointer or the arrow keys
      Then every chart shows that pass's numbers alone
      And under the radio group one line in the copy's words says what the pass is
      And under it a closed disclosure "How this pass was measured" holds, once for the page, the pass's renderer, environment, date, runs, load average over its runs and the scripts that measured it
      And it says the pass ran on a loaded machine where the load went over 15
      And the web entries name their browsers' own load, not the native runs'
      When a reader with no script opens /review/
      Then the GPU's pass is the one chosen and shown

    Scenario: An entry whose runs failed is named, not drawn as nothing
      Given a picked entry whose runs failed in a pass
      When a reader chooses that pass
      Then the entry has no bar in that pass's charts
      And under the chart it is named with the reason the results give
      And an entry only some of whose runs failed keeps its bar from the rest, the failure said under the chart
      And that bar's own value label says from how many of the entry's runs its number comes, "n of N runs"
      And an entry the results do not hold for that pass is said to be not measured in this run
      And a chart none of whose picked entries the pass measured is not drawn for that pass

    Scenario: A step a pass could not time says why, not drawn as nothing
      Given a picked entry a pass could not time a step of: no frame came, the app exited, or the step fell inside the store's load
      When a reader chooses that pass
      Then the entry has no bar in that step's chart
      And under the chart it is named with the results' own reason, tagged in the copy's words for the code the results give it
      And an entry only some of whose runs could not be timed keeps its bar from the rest, with how many runs could not and why

    Scenario: A bar from fewer than all its runs says so on its own label
      Given a picked entry a pass timed in only some of its runs, so its bar's number comes from fewer than all of them
      When a reader chooses that pass
      Then the bar's own value label says "n of N runs" beside the number, and the results' own code for each run that gave no time, with how many
      And the bar's accessible text says the same
      And no bar is a bare median when some of its entry's runs gave no time
      And the rule is the same for every entry and every pass, Ljós's open of the heavy HTML message in the software renderers' own pass among them
      And at 390 px wide the label is not cut: the note wraps or the chart makes room for it

    Scenario: An app whose list could not be told shown says why, not drawn as nothing
      Given a picked app whose session never changed a frame in a pass, so its still window cannot be told from a shown list
      When a reader chooses that pass
      Then the app has no bar in the chart of opening the folder cold
      And under the chart it is named with the results' own reason, tagged in the copy's words for the code the results give it
      And refreshing the data writes the chart, the app named, rather than stopping on it

    Scenario: A number measured during the store's load says so
      Given a picked entry whose store was still loading when its idle CPU or a step was measured
      When a reader chooses that pass
      Then under the chart the entry is named with the results' own words for it: during the store's load

    Scenario: Ljós loses where it loses
      Given the round's results
      When a reader opens /review/
      Then the bars of each group stand in order, the least first, Ljós among them where its number puts it
      And nothing says Ljós's number in softer words than the others'
      And under the chart of opening the folder cold, in every pass where Ljós's bar is the longest of the native ones, one line in the load copy's words says why, and nowhere else in the charts
      And the line the review's notes give for the cause, and the file it is quoted from, stand only in "How this pass was measured"
      And refreshing the data refuses to write that line once the notes no longer say it

    Scenario: No chart stands empty, and no placeholder stands in
      When a reader opens /review/
      Then no chart and no group of one stands without a bar
      And a chart with no bar in a pass is not drawn for that pass
      And a group none of whose picked entries has a bar in the pass loads no chart
      And no words stand in for a missing number
      And refreshing the data refuses to write a chart whose entry has no number and no reason, failed or not timed, naming the entry and the metric

    Scenario: The numbers over time, one line for each picked entry
      Given the history site-ljos/scripts/review-history.mjs writes from the review repository's every commit of RESULTS.json
      When a reader chooses the "Over time" tab under "The numbers"
      Then a Ljos.Charts line chart comes, loaded only then, with the commits' days along it and the chosen chart's unit up it
      And it draws one line for each picked entry with a number at one commit at least, for the chosen chart and pass, each named in its legend
      And where every number it draws is above zero its axis is logarithmic, and a line under its title says so; a chart with a zero keeps a linear axis
      And picking or unpicking an entry adds or takes away its line
      And each commit it draws is listed, linked to its commit in the review's repository
      And only the commits that measured the mail app are drawn, and a line says the earlier ones measured an issue tracker and do not compare
      And a history with no commits says it has no numbers over time yet, not that it did not load, and the tab never stands blank while its code comes or if it never does
      And at 390 pixels wide, in light and dark, nothing runs past the page's edge, and a reader who asks for less motion sees no line move

    Scenario: Code measures instead of lines of code
      When a reader opens /review/ and the rest of it has come
      Then a Ljos.Charts bar chart each for tokens, formatted characters, gzip and files, the picked entries in them
      And each says under its title, in a line of the copy's words, what it counts
      And the script that counted them is named once, for all of them
      And a line says why lines of code do not compare across languages
      And refreshing the data refuses to write an entry in them without a code-measures.json

  Rule: The code, the MIME libraries, the pictures and the words

    Scenario: The same feature in each picked entry's code, one entry at a time
      When a reader opens /review/ and the rest of it has come
      Then a tablist "Feature" offers the list, search, HTML, attachments and validation
      And a tablist "Entry" offers each picked entry with a path through the chosen feature
      And one entry's whole path shows, each step titled with its name and its file and lines
      And each file and lines link to that file in the review's repository, at the commit its entry's code is read from, even where the file is in another entry's folder
      And that commit is the page's own, or, for each entry's folder, the one its numbers were measured on where the page's commit has since changed that code, so no excerpt shows code its numbers did not come from
      And an entry re-measured since the others shows its new code while theirs stays at the commit theirs were measured on
      And the code keeps its type and spacing, and no code line is cut off or scrolls sideways
      And each step's code is coloured as the language its file is written in, Ljós's .ljos in its own dialect and its .lts as TypeScript
      And each step's file is named as the data names it, .ljos and .lts included, never renamed to .qml
      And a picked entry without a path through the feature is said to have none

    Scenario: The tabs answer the keys a tablist answers
      Given a reader on a tab in the "Feature" or the "Entry" tablist
      When they press the right or left arrow, Home or End
      Then the next, previous, first or last tab is chosen and focused
      And only the chosen tab is reached by Tab, and Tab from it reaches its panel

    Scenario: Search is the spec's ranked search
      When a reader reads what the page says of search
      Then it says a match in the subject ranks over one in the sender, which ranks over one in the body
      And that every word must match, the last one as a prefix
      And that the matches are highlighted, an empty result says so, and Escape clears the field

    Scenario: Each picked entry's MIME handling, its library and what it does not do
      When a reader opens /review/ and the rest of it has come
      Then a table gives each picked entry, its MIME library and version, what it handled and what it did not
      And an entry that parses MIME itself says "none: hand-written"
      And where the table is too narrow for its columns, each row stands stacked, its column names beside its cells

    Scenario: The same messages rendered side by side, with what each could not render on its tile
      When a reader opens /review/ and the rest of it has come
      Then a radio group "Message" offers the newsletter, the newsletter with its images loaded, the hostile message and the survey's attachment strip
      And a radio group "Theme" offers light and dark
      And a grid shows each picked entry's picture of the chosen message and theme, captioned with its name and how it draws HTML
      And each tile lists, in short items, what that entry could not render
      And each picture loads lazily from the review's repository site at 1280 by 800, linked to the full picture, and no other page carries it
      And an entry the data says draws another's pictures (Qt Quick compiled at run time) shows that entry's pictures and says why
      And an entry with no pictures stands in no tile: one line under the grid names it and says why
      And no words stand in for a picture

    Scenario: Each picked framework has a card at the top and its words at the foot, every picked one at once
      When a reader opens /review/ and the rest of it has come
      Then "The entries" holds a card for each framework with a picked entry, every one shown at once, and no tabs choose between them
      And each card holds its picked entries' facts, compile labels and addresses, and none of the framework's words
      And each card's heading links the framework's site
      And at the page's foot, after the pictures, "Each framework in a few words" holds one section for each picked framework, in the data's order, one under another
      And each section holds the framework's words: what it is, its model, its ecosystem, what building it was like, what it fits, its pros and its cons
      And a pro or con the data gives sources for links each of them
      And an entry the copy gives words of its own stands in its own section under its own name, so no section's words speak for an entry built another way
      And a section with two picked entries names the entry each summary under its words is about
      And no words give a number in ms, MB or %
      And nothing calls Ljós Qt-compatible
      And Ljós's words say how its files are read, as the review's data says

    Scenario: Each framework says what it can't do yet, and why
      When a reader opens /review/ and the rest of it has come
      Then each picked framework's section the data gives gaps holds "What the framework can't do (yet)"
      And each gap names its reason: "The framework can't do this yet" or "Not done in this entry"
      And each gap says why, and links each of its sources
      And a framework the data gives no gaps shows what of the spec it does not do, as before
      And the gaps come from the file review-data.mjs is given with --gaps, and a key there that names no framework is refused

    Scenario: Checking and unchecking several frameworks shows each one picked, words and all
      Given a reader on /review/ once the rest of it has come
      When they check several frameworks under "Frameworks to compare" and uncheck others
      Then there is one card and one section at the foot for each framework a checked box names, each section with its words, in the data's order
      And the cards' entries are the checked boxes, no more and no fewer

    Scenario: The cards and the sections read at a phone's width, in light and dark
      Given a reader on /review/ at 390 pixels wide, in light or dark
      When the rest of it has come
      Then the cards stand one under another, each as wide as the page's column
      And the sections at the foot stand one under another
      And no card, section or line of its words reaches past the page's edge

    Scenario: With no script, the page says where the rest of the review is
      When a reader with no script opens /review/
      Then the intro, the picker, the entries and the numbers' lists stand
      And a line says the code measures, the code, the MIME libraries, the pictures and the words come once the page has loaded
      And "Run it yourself" links the review's repository at the commit the page is built from

  Rule: The page fits every window

    Scenario Outline: The review reads on a phone, at a desk and on a wide screen, light and dark
      When a reader opens /review/ <width> wide, in light or dark, and picks every entry
      Then nothing stands wider than the window, and no part of the page runs past its right edge
      And no text is cut short with "…", clipped, or broken in the middle of a word
      And every table stands as columns or, where it would not fit, as stacked rows
      And axe finds nothing to ask, contrast included

      Examples:
        | width |
        | 320   |
        | 390   |
        | 768   |
        | 1024  |
        | 1440  |
        | 2000  |
        | 2560  |

    Scenario: Headings clear the sticky header
      Given a reader on /review/ in a shell whose header stays on top
      When they open a section's address with its anchor, or a link scrolls to it
      Then the section's heading stands wholly below the header

    Scenario: Less motion fades the bars in, it does not snap them
      Given a reader who asks for less motion
      When they choose another pass
      Then the charts' bars stand at their length and fade in
      But for a reader who did not ask, they grow as they fade in
