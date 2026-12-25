Feature: The site's own keys leave a shortcut to the browser
  A row of tabs, a radio group, a menu bar or a stage on the site takes
  the arrows, Page Up and Page Down, Home and End, Enter and Space alone.
  Held with Alt, Ctrl or Cmd (Meta) the same key is a shortcut, not a
  step: Alt+Left and Alt+Right (Cmd on a Mac) are Back and Forward,
  Ctrl+Page Up and Ctrl+Page Down change the browser's tab, Ctrl+Home and
  Ctrl+End or Cmd+Up and Cmd+Down go to a page's ends. Such a key goes on
  up: in a browser its default is not prevented, and on the desktop the
  site's own Back and Forward (Native.ljos) have it. Shift is not one; it
  says how far. One rule says it for every place, site-ljos/bundle/chord.ts.

  Covered by site-ljos/tests/shells.spec.js (Desktop's menu bar, the live
  app's tabs), review-pick.spec.js (the review's tabs), review-mail.spec.js
  (the row of passes), watch.spec.js (the watch's file tabs) and
  fit.spec.js (Motion's stage), each beside the test of the keys alone.

  Background:
    Given the built site, served at its base

  Scenario: Desktop's menu bar leaves a shortcut to the browser
    Given a reader in the Desktop shell whose focus is on the "File" menu title
    When they press Alt+Right, Cmd+Right, Ctrl+Left, Ctrl+Down, Ctrl+Page Down or Cmd+Enter
    Then the browser is left each key, the focus stays on "File" and its menu stays shut
    And the right arrow alone still moves the focus to "View"

  Scenario: The live app's tabs leave a shortcut to the browser
    Given a reader on the front page who pressed the live app's "Source" tab
    When they press Alt+Right, Cmd+Right, Ctrl+Right, Ctrl+Page Down, Ctrl+End or Cmd+Down
    Then the browser is left each key, and "Source" stays chosen
    And the right arrow alone still chooses "Observer"

  Scenario: The review's tabs leave a shortcut to the browser
    Given a reader on /review/ who pressed the first tab of the "Feature" tablist
    When they press Alt+Right, Cmd+Right, Ctrl+Left, Ctrl+Page Down, Ctrl+End or Cmd+Home
    Then the browser is left each key, and the first tab stays chosen
    And the right arrow alone still chooses the second

  Scenario: The review's row of passes leaves a shortcut to the browser
    Given the round's results, and a reader on /review/ who tabbed to the chosen pass
    When they press Alt+Right, Cmd+Right, Ctrl+Right, Ctrl+Page Down, Cmd+Down or Ctrl+End
    Then the browser is left each key, and the GPU's pass stays chosen
    And the right arrow alone still chooses the next pass

  Scenario: The watch's file tabs leave a shortcut to the browser
    Given a reader on /demos/watch/ who tabbed to the open file's tab
    When they press Alt+Right, Cmd+Right, Ctrl+Left, Ctrl+Page Down, Ctrl+End or Cmd+Enter
    Then the browser is left each key, the focus stays on that tab and the same file stays open
    And the right arrow alone still moves the focus to the next file's tab

  Scenario: Motion's stage leaves a shortcut to the browser
    Given a reader on /demos/ who ran the motion demo and pressed its stage
    When they press Alt+Right, Cmd+Right, Ctrl+Left, Ctrl+Down or Cmd+Up
    Then the browser is left each key
    And the right arrow alone still leads the ring

  Scenario: The watch leaves the keys to a reader who is somewhere else
    Given a reader on /demos/watch/ who pressed "Run the watch" from the keyboard
    When they stay on that button, or go on to "Skip to content", while the watch is on its way
    And the watch comes
    Then the focus is where they left it
