Feature: The pro demos run ljos-ui's own examples
  The cockpit (/demos/cockpit/) and the watch (/demos/watch/) are
  ljos-ui's examples/car-cockpit and examples/smartwatch themselves,
  at the commit site-ljos/ljos-ui.sha pins. The build fetches that
  commit (or reads the checkout LJOS_UI_DIR names) and places each
  example's QML, TypeScript and assets beside the page's frame. No
  copy is kept in this repository, so a demo cannot fall behind its
  example: moving to a newer ljos-ui is changing the pin.

  Covered by site-ljos/tests/pro.spec.js, with the pages driven in
  cockpit.spec.js, watch.spec.js and watch3d.spec.js.

  Scenario: The build places each example from the pinned commit
    Given site-ljos/ljos-ui.sha names a commit of ljos-ui
    When the site is built
    Then each pro demo's app is that commit's example
    And it holds the example's QML, TypeScript and assets, and nothing the example leaves out
    And a file the example no longer has is not in the built site

  Scenario: A demo's editor holds the example's files at that commit
    Given the site is built
    When a reader opens /demos/cockpit/
    Then the editor lists the example's QML and TypeScript files, as they are at that commit

  Scenario: A checkout that has not been built is still checked whole
    Given a checkout of the site with no example placed
    When `ljos check` reads site-ljos/bundle
    Then it finds no error
    And no committed file names a type of an example's, since each frame imports its example only when it asks for it
