Feature: How light a Ljós app is, measured in a Linux guest in the page
  The light page (/light/) shows Ljós apps built for a small 64-bit Arm
  machine, each one program with its source compiled in (ljos-ui's
  `mise run bundle`), and what each weighs: the program's size, as built
  and as downloaded, and the memory it holds while it runs. The numbers
  are measured in unkernel (github.com/pithings/unkernel), a Debian
  guest that runs in the browser, and the reader can boot the same guest
  on the page, with the apps on its desktop. The apps start there once
  their programs are published where the guest fetches them; until then
  the page says they do not. The site's deploy publishes them at
  unkernel/aarch64/, from a pinned ljos-ui release checked by its hashes
  (scripts/unkernel-apps.mjs).

  The page is data (site-ljos/bundle/Light/light.json), written from one
  measuring run: each app's numbers, the ljos-ui commit its programs were
  built from, the unkernel commit and release the guest ran, the date,
  and each setting the run gave a program that a reader's machine would
  not need. The page writes no number of its own, and compares Ljós with
  no other toolkit: none was measured in the same guest.

  The guest is not in the page's first load. It is fetched only once the
  reader asks to boot it, so the page keeps to every page's budget, and
  the picture of the guest as it was measured stands in its place.

  Covered by site-ljos/tests/light.spec.js, with the route in
  parity.spec.js, a11y.spec.js, design.spec.js and payload.spec.js.

  Background:
    Given the site is built

  Scenario: Each app is listed with its size and its memory
    When a reader opens "/light/"
    Then each app of light.json is listed with its program's size, its download's size and its memory in the guest
    And the page names the ljos-ui commit and the date the numbers were measured at

  Scenario: The guest is fetched only when the reader asks
    When a reader opens "/light/"
    Then no file of the guest has been fetched
    And the picture of the guest as it was measured is shown
    When the reader presses "Boot the guest"
    Then the guest's page is fetched into the stage

  Scenario: The page promises no launch until the programs are published
    The desktop's Ljós apps fetch their programs from where the site
    publishes them. Until light.json says they are published there, the
    page offers the guest to look at and says the apps do not start in it.
    Given light.json says the programs are not published
    When a reader opens "/light/"
    Then the page does not ask the reader to run the apps
    And its description does not ask the reader to run them either
    And it says the apps' programs are not published yet

  Scenario: Once the programs are published, the page asks the reader to run them
    Given light.json says the programs are published
    When a reader opens "/light/"
    Then the page asks the reader to boot the guest and run the apps
    And its description asks the reader to run them too
    And it does not say the apps' programs are not published

  Scenario: A setting the measurement needed is said beside the numbers
    When a reader opens "/light/"
    Then each setting of light.json is said in the words of the measuring run

  Scenario: The guest's licence and source are named
    When a reader opens "/light/"
    Then the page says the guest runs Linux under the GPL-2.0
    And it links to the source of the kernel the guest runs

  Scenario Outline: The page reads in both schemes
    When a reader opens "/light/" in the <scheme> scheme
    Then every text on the page meets WCAG AA against what it stands on

    Examples:
      | scheme |
      | light  |
      | dark   |
