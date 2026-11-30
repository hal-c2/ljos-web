Feature: The charts, running in the page
  The charts page (/charts/) shows every chart Ljos.Charts ships, each
  as Ljós code: QML in Ljós's own dialect, which the page writes from
  the chart's knobs (its data, kind, axes, legend, tooltip, animation and
  theme), compiles in the browser and draws with the charts' Rust, built
  to WebAssembly. Each chart's code is open to edit and run. A chart of
  many points keeps moving while it is on the screen, until the reader
  pauses it, on axes that hold still while the points move inside them;
  the charts' own bench stands under them with its numbers as they were
  measured.

  The charts come from hal-c2/ljos-charts at the commit
  site-ljos/ljos-charts.sha pins: the faces it builds for pages built
  without Rust (web/prebuilt) and its bench/RESULTS.md.

  Covered by site-ljos/tests/charts.spec.js, with the route in
  shells.spec.js, parity.spec.js, hydrate.spec.js, a11y.spec.js,
  links.spec.js and payload.spec.js.

  Background:
    Given the site is built

  Scenario: Every page leads to the charts
    When a reader with no script opens any page
    Then its footer has a link "Charts" to /charts/

  Scenario Outline: Each shell's main navigation leads to the charts
    Given a reader in the <shell> shell, <width> wide
    When they open the shell's main navigation
    Then it has a link to /charts/ with words, not an icon alone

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

  Scenario: The charts page stands before any script runs
    When a reader with no script opens /charts/
    Then the page names every chart, each with a section of its own
    And each chart's knobs are there, and its Run and Edit buttons
    And the bench's table is there, every number as it was measured
    And the page says how to measure them again

  Scenario: Every chart is compiled in the page and drawn
    When a reader opens /charts/
    Then every chart is drawn, one after the other
    And none says its code did not compile
    And the page throws no error

  Scenario: A knob writes the chart's code again
    Given a reader on /charts/ with the bar chart's code open
    When they pick "Stacked" for its kind
    Then the code they see stacks the bars
    And the chart is drawn from that code

  Scenario: The reader's own code is run, and Reset gives it back
    Given a reader on /charts/ with the bar chart's code open
    When they change the code and press Run
    Then the chart is drawn from their code
    And it is marked Edited, and its knobs wait
    When they press Reset
    Then the code is the knobs' again

  Scenario: A drawn chart is drawn once
    Given a reader on /charts/ with the line chart drawn
    When they wait, and when they open its code
    Then the chart draws nothing again
    And it is not marked Edited

  Scenario: On a phone, a chart's legend and labels stand clear of each other
    Given a reader on /charts/, 390 wide
    When they open the code of the pie, radar, funnel and parallel charts
    Then each legend keeps to one line, a page at a time
    And the round charts stand below it, their labels inside the tile
    And the funnel's last step is wide enough for its name
    And the parallel chart's axes stand nearer its edges than ECharts' 80 pixels

  Scenario: Code that does not compile says where
    Given a reader on /charts/ with the line chart's code open
    When they break the code and press Run
    Then the page says the file, line and column of what is wrong
    And the chart drawn before stays

  Scenario Outline: The many points keep moving
    When a reader on /charts/ picks <points> for the many points
    Then the chart is drawn
    And it says how many frames a second it moves, more than two

    Examples:
      | points         |
      | 10 000 points  |
      | 100 000 points |
      | Streaming      |

  Scenario: With less motion asked for, the points move slower and never stop
    Given a reader who asks for less motion
    When they open /charts/
    Then the many points move between one and three times a second
    And their Pause button is there to stop them

  Scenario: A reader can pause the many points from the keyboard
    Given a reader on /charts/ with the many points moving
    When they Tab through the page to the button "Pause the Many points chart" and press Space
    Then the points stand still and the chart says it is paused
    And nothing in the chart is drawn again while it is paused
    When they press Enter on the button "Play the Many points chart"
    Then the points move again

  Scenario: The many points stop while they are off the screen
    Given a reader on /charts/ with the many points moving
    When they scroll back to the top of the page, the many points out of view
    Then nothing in the chart is drawn again
    When they scroll back to the many points
    Then the points move again

  Scenario Outline: The axes of the many points stand still while the points move
    Given a reader on /charts/ with <points> moving
    When they read its axes, and again each second for four seconds
    Then both axes have the same labels and lines at the same places every time

    Examples:
      | points         |
      | 10 000 points  |
      | 100 000 points |

  Scenario: A growing line's axes grow with it and never jump back and forth
    Given a reader on /charts/ with the streaming line moving
    When they read its axes ten times a second for two seconds
    Then the axes change only to widen, and never go back to what they were, until the line starts again

  Scenario Outline: No chart runs past the page's edge
    Given a reader on /charts/, <width> wide
    When every chart is drawn
    Then each chart's tile and its frame stand inside the page, and what it draws stays inside its frame
    And the page does not scroll sideways

    Examples:
      | width |
      | 390   |
      | 768   |
      | 1440  |
      | 2000  |

  Scenario Outline: The charts follow the page's scheme
    Given a reader whose scheme is <scheme>
    When they open /charts/
    Then the charts are drawn on the page's <scheme> colours

    Examples:
      | scheme |
      | light  |
      | dark   |
