Feature: Ljós's controls wear the shell's look everywhere on the site
  A Button or a TextField looks the same on the components page, in a
  demo and on a code example's stage, and the code card's own buttons
  share its corners, face and ink. Each shell's tokens (bundle/tokens.js)
  are the one place those values are written, per scheme.
  Covered by site-ljos/tests/control-look.spec.js.

  Scenario Outline: A button is drawn alike on a stage and on the components page
    Given the reader keeps the <shell> shell in the <scheme> scheme
    When the reader runs the first example of the buttons page
    And opens the components page
    Then the code card's Copy button has the shell's small corner radius and face
    And the stage's Button and the components' Button have that corner radius and face too
    And the stage's Button is inked in the shell's text, and its checked CheckBox is filled with the shell's accent

    Examples:
      | shell     | scheme |
      | elegant   | light  |
      | elegant   | dark   |
      | cyberpunk | light  |
      | cyberpunk | dark   |
      | workbench | light  |
      | workbench | dark   |
      | desktop   | light  |
      | desktop   | dark   |

  Scenario Outline: A text field is drawn alike on a stage, in a demo and on the components page
    Given the reader keeps the <shell> shell in the <scheme> scheme
    When the reader runs the text field example of the value inputs page
    And runs the field guide demo
    And opens the components page
    Then the three text fields have the shell's small corner radius and its ink
    And the stage's and the demo's have the shell's face, and the same padding, height and size of text

    Examples:
      | shell     | scheme |
      | elegant   | light  |
      | elegant   | dark   |
      | cyberpunk | light  |
      | cyberpunk | dark   |
      | workbench | light  |
      | workbench | dark   |
      | desktop   | light  |
      | desktop   | dark   |

  # #503: the look came beside what it is for, and what was drawn first
  # was drawn in Ljos.Design's own blue until it was there.
  Scenario Outline: What is drawn with the controls is drawn in the shell's look from its first frame
    Given the reader's connection brings the look for the controls late
    And the reader's system is in the <scheme> scheme
    When <part> is first shown
    Then no frame of it is painted in a colour only the controls' own look has

    Examples:
      | part                                         | scheme |
      | the components page                          | light  |
      | the components page                          | dark   |
      | the components page in the Workbench shell   | light  |
      | the components page in the Workbench shell   | dark   |
      | an example's stage                           | light  |
      | an example's stage                           | dark   |
      | the field guide demo                         | light  |
      | the field guide demo                         | dark   |
      | the language choices                         | light  |
      | the language choices                         | dark   |
      | the shell choices                            | light  |
      | the shell choices                            | dark   |
      | a shell's source                             | light  |
      | a shell's source                             | dark   |

  # Each part above is first shown so, which says what those colours are.
  Scenario: A reader whose browser never gets the look is still shown what the look is for
    Given the reader's connection drops the look for the controls
    When something drawn with the controls is first shown
    Then it is drawn all the same, in the controls' own look
    And the console says why the look is not on

  Scenario: A look that breaks as it is put on takes nothing from the reader
    Given the look for the controls throws an error when it is put on
    When the components page is first shown
    Then it is drawn all the same, in the controls' own look
    And the console says the error

  Scenario: A look that is held up holds nothing up for good
    Given the look for the controls neither comes nor fails
    When the components page is first shown
    Then it is drawn all the same, in the controls' own look
    And it takes the shell's look once that comes

  Scenario Outline: What is drawn follows the reader to another scheme or shell
    Given the components page is shown in the Elegant shell, in the light scheme
    When the reader switches to <first>, and then to <then>
    Then it is painted as a page opened in that shell and scheme is
    And so are the fields and lines whose colours the controls derive from the shell's

    Examples:
      | first           | then                |
      | the dark theme  | the Cyberpunk shell |
      | the light theme | the Elegant shell   |

  Scenario: An example that runs follows the reader to another scheme
    Given an example's Button and checked CheckBox stand on its stage
    When the reader switches to the dark theme, and back
    Then the words and the fill are the shell's text and accent in that scheme each time

  # Covered by site-ljos/tests/payload.spec.js.
  Scenario: A page that shows no control fetches no look for them
    When the reader opens a page
    Then its first load holds no look for the controls
    And neither does the front page's replay, played to its end

  # Covered by site-ljos/e2e/examples.spec.js ("a closed popup draws nothing").
  Scenario: A popup nothing opens leaves its stage as empty as before
    Given a stage holds its example in the shell's face
    When the reader runs an example whose root is a Menu nothing opens
    Then nothing on the stage holds anything the reader sees

  # Covered by site-ljos/e2e/windows.spec.js ("only the window stands on the stage")
  # and site-ljos/e2e/media.spec.js ("an example's own pictures are drawn").
  Scenario: A window example's stage shows its window and nothing beside it
    Given a stage holds its example in the shell's face
    When the reader runs an example whose root is a Window or an ApplicationWindow
    Then the window is the one thing on the stage that holds anything the reader sees
    And the pictures the example names are drawn in it
