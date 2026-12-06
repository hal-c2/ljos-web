Feature: An example's words are readable in either scheme
  Every live example on a docs page runs in the reader's light and dark,
  and what it draws stays readable on what it stands on (axe-core's
  color-contrast, WCAG AA). An example from ljos-ui's docs that draws
  words under AA is the docs' to change, not the site's: it is named in
  UNDER_AA, on its own page, beside the ljos-ui issue that will change
  it, and its entry goes once its words are readable.

  Covered by site-ljos/e2e/themes.spec.js.

  Scenario: Words in a pair of the default palette that is under AA are named, and nothing more
    Given the example on "/data/list-and-grid-views/" draws its current row "apple" in palette.highlightedText on palette.highlight
    And in light that pair is Basic's, "#090909" on "#0066ff", 4.11:1
    When the contrast check reads the example in light
    Then the row is excused by an entry that names its page, its words, the scheme and the two colours, and points at ljos-ui#1018
    But the same words in any other colours, or in dark, are counted
    And other words in that pair are counted

  Scenario: Words axe could not read before are read once their face is the site's
    Given the example's rows are drawn in the site's own face, Inter
    When the contrast check reads the example in light
    Then axe measures the current row against the highlight it stands on, rather than calling it partly hidden and leaving it out

  Scenario: An entry whose words are readable now is taken out
    Given an entry in UNDER_AA
    When its example is read in the scheme the entry names, and its words are not found under AA
    Then the test says to take the entry out of UNDER_AA
