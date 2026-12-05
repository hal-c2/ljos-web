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

  # Covered by site-ljos/e2e/examples.spec.js ("a closed popup draws nothing").
  Scenario: A popup nothing opens leaves its stage as empty as before
    Given a stage holds its example in the shell's face
    When the reader runs an example whose root is a Menu nothing opens
    Then nothing on the stage holds anything the reader sees
