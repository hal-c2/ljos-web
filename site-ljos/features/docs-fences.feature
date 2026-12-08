Feature: A docs example says whether it is Ljós's dialect or Qt's QML
  ljos-ui's docs write an example in Ljós's dialect as an `ljos` block
  and keep `qml` for Qt's QML: the porting page's `before` halves, and
  an example kept in Qt's QML until `ljos migrate` covers it. Both
  run on the page. Each is saved under the name its language has, so
  a reader who copies it out has a file `ljos run` reads the same way,
  and Qt's QML says so on its card.

  The rule is the code-block pipeline's (ljos-web/codeblocks), so the
  Astro site and ljos.dev read every fence the same way. Covered by
  packages/runtime/tests/codeblocks.spec.js for the fence contract
  and the static card, packages/lezer-ljos/test/html.test.ts for the
  colours, site/tests/runnable.spec.js for the ledger's names,
  site/tests/codeblocks.e2e.js for the fixture page, and
  site-ljos/tests/code.spec.js for ljos.dev's cards.

  Scenario: An `ljos` block runs as `Main.ljos`
    Given a page with an `ljos` block that is a whole app
    When the site is built
    Then the block runs beside its code
    And its file is "Main.ljos"

  Scenario: An `ljos` block takes a harness, a group, files and a file name as a `qml` one does
    Given a page with an `ljos harness=window` block, an `ljos` group of "Main.ljos" and "Panel.ljos", and an `ljos files=` root
    When the site is built
    Then each is one example that runs
    And the harnessed snippet is spliced into the harness as "Main.ljos"
    And the group's entry is "Main.ljos"

  Scenario: Ljós's dialect is coloured as Ljós
    Given an `ljos` block with `match`, `when` and a t`` template
    When the site is built
    Then its words are coloured by the grammar
    And none is marked as broken

  Scenario: A `qml` block is Qt's QML, and its card says so
    Given a page with a `qml` block that imports only Qt's modules
    When the site is built
    Then the block runs beside its code
    And its file is "Main.qml"
    And its card says "Qt QML"

  Scenario: A `qml` block in Ljós's API is not called Qt's QML
    Given docs from before their examples were relabelled, with a `qml` block that imports Ljos.Ui
    When the site is built
    Then the block runs as it did
    And its card does not say "Qt QML"

  Scenario: The ledger counts `ljos` and `qml` blocks together
    Given a page with `ljos` blocks and a `qml before` block
    When an example is named for codeblocks-pending.txt
    Then its number counts the page's `ljos` and `qml` blocks from 1, as ljos-ui's docs check does

  Scenario: The site's docs are the ones its compiler is pinned to
    Given site/ljos-ui.sha, site-ljos/ljos-ui.sha and the ljos-ui rev of the crates
    Then all three are the same commit
    And CI's check job reads the site's `.ljos` files with the ljos of that commit
