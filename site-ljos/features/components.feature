Feature: The components page
  The components page (/components/) shows every component of the
  package Ljos.Components, read from the package's registry at the
  commit site-ljos/ljos-components.sha pins. A component with an
  example runs live on the page, with a control for each knob a reader
  can set (a colour, a choice, a number, a switch or a text), the code
  that makes what they see, and a table of every knob it takes. One
  theme switch draws every component on the page in the theme picked.

  The page names no component itself: one the registry adds is on the
  page at the next build.

  Covered by site-ljos/tests/components.spec.js and
  components-use.spec.js, with the route in
  parity.spec.js, hydrate.spec.js, a11y.spec.js, design.spec.js,
  shells.spec.js and payload.spec.js.

  Background:
    Given the site is built

  Scenario Outline: Every component is on the page
    Given a reader <width> wide in <scheme>
    When they open /components/
    Then the list "Every component" names every component in the registry
    And the first screen shows a component running, whole, before any scroll
    And each component in the list is drawn running in its place
    And each component with an example has a card with its name as a heading
    And no example is cut at its start by its card's side
    And the card has buttons to run and to edit its code
    And the card has a table of every knob the component takes
    And nothing on the page is wider than the window

    Examples:
      | width | scheme |
      | 390   | light  |
      | 390   | dark   |
      | 1440  | light  |
      | 1440  | dark   |

  Scenario: The page says what it is in a sentence or two
    When a reader opens /components/
    Then the words under its heading are at most two sentences
    And they name Ljós's component library, not a QML module

  Scenario Outline: Every tile reads at its size, on the page's ground
    Given a reader <width> wide in dark
    When they open /components/
    Then every word a tile's sample draws is at least 11 px high
    And no tile's sample lays a light ground over the dark page

    Examples:
      | width |
      | 390   |
      | 1440  |

  Scenario: The look's table keeps each cell short
    When a reader comes to the Look's table
    Then the theme's row says how many themes there are and names a few
    And it names no empty theme

  Scenario: Light and dark draw a component on its own ground
    When a reader opens the page in light, then in dark
    Then a component's sample is drawn differently in each

  Scenario Outline: TextRotate's word reads on its card
    Given a reader 1440 wide in <scheme>
    When they open /components/ and come to TextRotate
    Then its word is drawn in the theme's ink, <ink>
    And its contrast with the card behind it is at least 4.5

    Examples:
      | scheme | ink                |
      | light  | rgb(36, 39, 41)    |
      | dark   | rgb(234, 237, 240) |

  Scenario: A knob's control changes the component
    Given a card whose component has a choice knob
    When the reader picks another value for it
    Then the live component is drawn anew
    And the card's code sets the knob to that value

  # In light only: a control works the same in either scheme, and what
  # dark draws is held by the scenarios above and below.
  Scenario Outline: A reader plays with every control where it stands
    Given a reader at a desktop's width in <scheme>
    When they change each control of each card by hand, one at a time from the example
    Then each change is written into the card's code
    And the control stays where it was on the screen, the page unscrolled
    And each change draws the card's component anew or changes what a screen reader hears of it, as the reader sees it: at rest, or while they use the sample the way that knob shows in (typing in it, opening it, pointing at it, pressing it), or with motion on for a knob of motion
    And the only knobs whose change no use of the sample shows are the few the test names, each with its reason (hal-c2/ljos-web#270)
    When they press "Back to the example" after each change
    Then the card's code is its example again, and the page stays put

    Examples:
      | scheme |
      | light  |

  Scenario: Back to the example takes back the colour typed in a knob
    Given a card whose component has a colour knob
    When the reader types another colour into it
    And presses "Back to the example"
    Then the knob's field reads the example's colour again, as its swatch shows it
    And typing the colour again sets it again

  Scenario: Back to the example takes back the text typed in a knob
    Given a card whose component has a text knob
    When the reader types other text into it
    And presses "Back to the example"
    Then the knob's field reads the example's text again, as its sample shows it
    And typing the text again sets it again

  Scenario: A card's controls start from the look
    Given the Carousel's card, in light and in dark
    Then its radius control reads 12, the look's box corner, as Ljos.Controls' Theme gives it
    And its code sets neither radius nor its dots' colours
    And its dots and their pill are two colours of the look

  Scenario: A knob set on a card is set on its tile
    Given a card whose component has a choice knob
    When the reader picks another value for it
    Then the component's tile in the gallery is drawn anew as well

  Scenario: A knob of a component an example holds in another
    Given Tooltip's example, a Button that holds the Tooltip
    When the reader picks the side "top"
    Then the card's code sets side on the Tooltip, not on the Button
    And the live Tooltip takes it

  Scenario: A knob of the rows a list holds is set on its rows
    Given Item's example, an ItemList that holds ListRows
    When the reader picks another variant, size or ink for it
    Then the card's code sets it on the first ListRow, not on the ItemList
    And that row is drawn anew

  Scenario: A knob the registry puts on one of an example's parts is set there
    Given Typography's example, a Column of a Heading, a Paragraph, a Blockquote and an InlineCode
    And the registry puts radius on the InlineCode, whose file does not declare it
    When the reader drags radius
    Then the card's code sets radius on the InlineCode, not on the Heading
    And the code's corners are drawn anew

  Scenario: A list's own switch starts from the list, beside its rows' knobs
    Given Item's example, whose row knobs are set on its ListRows
    Then its bordered switch is on, as the ItemList it holds is bordered
    And its code does not set bordered

  Scenario: A dashed card draws its line in dashes
    Given Card's card
    When the reader turns on dashed
    Then the sample's line is drawn in dashes and gaps, not solid

  Scenario: A choice of an enum's key sets the key
    Given a card whose component has a knob of an enum's keys, as Input's echoMode is
    When the reader picks "TextInput.Password" for it
    Then the live component holds TextInput.Password, and its control says so
    And the card's code writes echoMode: TextInput.Password, not a string

  Scenario: The theme switch redraws every component
    When the reader picks the theme "synthwave"
    Then every live component is drawn anew

  Scenario: Far down the page, what is off the screen costs no frame
    Given a reader at the last card, every card above it made, its samples running
    When they only read
    Then the page's own tasks keep its main thread busy less than a third of the time
    And the page's clock steps no frame for the samples off the screen: the spinner and the pulse write nothing, and the turning word changes only when its timer runs out
    And a busier page names what it wrote, where, and whether that was on the screen

  Scenario: A popup's card opens it, a toaster's shows a toast
    Given a reader at a desktop's width
    When they press "Open Dialog" in the Dialog's card
    Then the dialog opens, and Escape shuts it
    And the card's code, which the reader runs, has the same "Open Dialog" button
    And the Sheet, the CommandPalette and the DropdownMenu open the same way
    When they press "Show a toast" in the Toast's card
    Then a toast says "Saved"
    And opening a popup or showing a toast leaves the card's code as the reader edited it
    And a ComboBox's or a FileInput's card shows the control itself, with no opener
    And so does the Sidebar's, which a desktop draws in place

  Scenario: What a phone draws only once opened is the button that opens it
    Given a reader at a phone's width
    Then the Sidebar's tile shows "Open Sidebar", as a phone makes it a sheet
    When they press "Open Sidebar" in the Sidebar's card
    Then its sheet opens, and Escape shuts it

  Scenario: With no script, the page stands whole
    When a reader with no script opens /components/
    Then each card's heading is there
    And the footer has a link "Components" to /components/
