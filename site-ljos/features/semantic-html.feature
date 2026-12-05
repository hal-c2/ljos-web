Feature: An item is the HTML element its role names
  An item whose `Accessible.role` (or whose type's role, as a Button's)
  has an element of HTML's own is that element, prerendered and
  hydrated alike: a heading is an `h1`–`h6`, a button a `button`, a
  link an `a` with its address, a window's client area `main`, Ljós's
  banner, navigation and content-info landmarks `header`, `nav` and
  `footer`, a list `ul` (`ol` when it says it is `ordered`) and its
  items `li`, a form `form`, a section `section`, complementary
  content `aside`, and a label of a field (`Accessible.labelFor`) a
  `label`. A reader with no script, a crawler and the browser's reader
  view read the page's structure as they read any page's, and nothing
  wraps those elements in a `div` to say so. Each element still says
  its role with ARIA, as every item does, so a role that changes after
  the element was made is said right. A heading's level is said by its
  element, which follows the level as it changes: what reads the tag
  reads an `h1` as a first level's, whatever ARIA says on it. Only a
  level past 6, which no element has, is said with ARIA, on an `h6`.

  What HTML's parser would not let stand where the item is never is
  that element: the page is parsed before any script runs, and an
  element the parser closes or moves is not where hydration looks for
  it. A button or link in a button or link, a heading in a heading, a
  form in a form, a list item whose nearest list is not a list, a
  table and a paragraph are each a `div` with its role.

  An item that is one of these elements looks as a `div` would: none
  of the browser's margins, bold, bullets or button face. A `button`
  that is an item answers nothing of the browser's, so a press on one
  that does not take presses itself is taken by what holds it, as it
  was when the item was a `div`. When a heading's element is swapped
  for its new level, what the item draws (a Rectangle's colour) is
  written to the new element, and a field in the heading keeps the
  reader's focus and selection. A level that settles after the heading
  is made is the one a prerender writes, and hydration takes that
  heading over as it is: it swaps nothing while it takes the page over,
  and once it is done the heading is the element of the level it
  settled at. Only a heading of the page being taken over waits: a page
  already live beside it changes its headings' levels at once.

  Covered by packages/runtime/tests/semantic.spec.js, by
  packages/runtime/tests/hydrate.spec.js for a live page beside one
  being taken over and for a retagged heading taken out of its parent,
  by packages/runtime/tests/links.spec.js for a button with an `href`,
  and for the prerendered page by
  packages/runtime/site-tests/semantic.spec.js.

  Scenario: A Heading of level 2 is an h2
    Given a Text whose role is Heading and whose headingLevel is 2
    When the page is made
    Then its element is an h2 that reads as a heading of level 2
    And a heading that says no level is an h2 too

  Scenario: A heading whose level changes is the element of its new level
    Given a heading made as an h1
    When its headingLevel becomes 4
    Then its element is an h4 that holds the heading's text
    And it reads as a heading of level 4, with no aria-level beside its tag

  Scenario: A heading past the sixth level is an h6 that says its level
    Given a heading made as an h1
    When its headingLevel becomes 7 and it moves
    Then its element is an h6 whose aria-level is 7
    And the move is written to that h6

  Scenario: A Button is a button element
    Given an item whose role is Button, and a Controls Button
    When the page is made
    Then each is a button element of type "button"
    And a press on it is the program's, and sends no form

  Scenario: A Client area is main and a Footer is footer
    Given an item whose role is Client and one whose role is Footer
    When the page is made
    Then the first is main and the second footer

  Scenario: A Banner is header and a Navigation is nav
    Given an item whose role is Banner with an item whose role is Navigation in it
    When the page is made
    Then the first is header and the second nav

  Scenario: A List of ListItems is ul/li
    Given a Column whose role is List, whose Repeater makes items whose role is ListItem
    When the page is made
    Then the Column is a ul and each item an li

  Scenario: An ordered List is ol
    Given a Column whose role is List and whose ordered is true, with items whose role is ListItem
    When the page is made
    Then the Column is an ol and each item an li

  Scenario: A Form, a Section, complementary content and a quotation are HTML's own
    Given items whose roles are Form, Section, ComplementaryContent and BlockQuote
    When the page is made
    Then they are form, section, aside and blockquote
    And each reads as its role

  Scenario: A button that opens something is a button element
    Given items whose roles are ButtonDropDown and ButtonMenu
    When the page is made
    Then each is a button element of type "button"

  Scenario: A list item outside a list is a div
    Given an item whose role is ListItem in no list
    When the page is made
    Then it is a div whose role is listitem

  Scenario: What HTML would not nest is a div with its role
    Given an item whose role is Button inside another whose role is Button
    And an item whose role is Heading inside a heading
    When the page is made
    Then the inner button is a div whose role is button
    And the inner heading is a div whose role is heading

  Scenario: A form in a form is a div
    Given an item whose role is Form inside another whose role is Form
    When the page is made
    Then the outer is a form and the inner a div whose role is form

  Scenario: A press on a button that takes no press is what holds it's
    Given a MouseArea holding a Rectangle as large as it, whose role is Button
    When the reader presses the Rectangle
    Then the MouseArea is clicked

  Scenario: A heading that draws is drawn on the element of its new level
    Given a Rectangle whose role is Heading and whose headingLevel is 2
    When its headingLevel becomes 3 and its colour and radius change
    Then its element is an h3 with the new colour and radius

  Scenario: A field in a heading keeps the reader's focus as the level changes
    Given a heading with a TextInput in it, its field focused and part of its text selected
    When the heading's headingLevel changes
    Then the field still has the focus and the same selection

  Scenario: A label is a label of its field
    Given a Text whose Accessible.labelFor is a TextInput
    When the reader presses the Text
    Then the TextInput's field has the focus
    And the field is named by the label's text

  Scenario: An item that is HTML's own element looks as a div would
    When the page is made
    Then a heading, a list, an ordered list, a button, a footer, a form, a section, an aside and a quotation have no margin, padding, bullets or border
    And their text is not bold for what they are

  Scenario: A prerendered page's structure is in its HTML
    Given a site page with a banner, navigation, a client area with headings, a list and a button, and a footer
    When the site is built with prerendering
    Then its HTML holds header, nav, main, h1, h2, ul, li, button and footer elements
    And a reader with no script reads them as those landmarks, headings, list and button
    And hydration takes every prerendered element over, with no warning

  Scenario: A heading given a heading as its parent as it is made is a div
    Where an item is put is its `parent` when it is given one as it is
    made, not what it is written in. Covered by
    packages/runtime/tests/semantic.spec.js.
    Given an item whose role is Heading, written outside any heading, whose parent is a heading
    When the page is made
    Then it is a div whose role is heading, with its level said by aria-level
    And no heading is inside another

  Scenario: A heading or a button moved into another is a div from then on
    Covered by packages/runtime/tests/semantic.spec.js.
    Given a heading, a heading inside a plain item, and an item whose role is Button
    When a program gives the heading and the plain item a heading as their parent, and the button a button
    Then each is a div with its role, and nothing HTML would close or move is inside another
    And the button's div has no type
    And when the heading's level changes it stays a div whose aria-level is the new level

  Scenario: A prerendered page whose program moves a heading and a button is HTML the parser leaves as written
    Covered by packages/runtime/site-tests/semantic-moved.spec.js.
    Given a site page with a heading given another as its parent, one moved into it as the page completes, and a button moved into another
    When the site is built with prerendering
    Then its HTML holds each as a div with its role, and a reader with no script reads them where the program put them
    And hydration takes every prerendered element over, with no warning

  Scenario: A press beside a heading field's text focuses it at any level
    A TextInput's own press listener goes with its element when a heading
    level swaps it. Covered by packages/runtime/tests/semantic.spec.js.
    Given a TextInput whose role is Heading, taller than its line
    When the reader presses inside it, below its text
    Then its field has the focus
    And after its headingLevel changes, a press there still focuses it

  Scenario: An id a label is given names nothing else in the page
    A prerendered page holds ids its own count gave, and a hydrated page
    counts again from the start. Covered by
    packages/runtime/tests/semantic.spec.js.
    Given a page that already holds the next ids the label count would give
    When a label is given its field after the page is made
    Then the label's for and the field's aria-labelledby name only those two elements
    And a press on the label focuses its field

  Scenario: A heading whose level settles after it is made is prerendered at that level
    Given a site page with a heading whose headingLevel is bound to a level the page sets to 3 as it is completed
    When the site is built with prerendering
    Then its HTML holds the heading as an h3, numbered for hydration as every element is
    And a reader with no script reads it as a heading of level 3
    And hydration takes that h3 over and swaps it for nothing, so the page's headings are the prerendered ones, each with its words
    When the level changes once the page is taken over
    Then the heading is the element of its new level

  Scenario: A live page's heading takes its new level while another page is taken over
    Given a page mounted live with a heading of level 3
    And another page of the same document being hydrated, waiting on a part it loads
    When the live page's heading is given level 4
    Then the live page's heading is an h4 before the other page is taken over

  Scenario: A heading given another level, then taken out of its parent, leaves the page
    Given a page mounted live with a heading of level 3
    When the heading is given level 4
    And the heading is taken out of its parent
    Then the page holds no heading
