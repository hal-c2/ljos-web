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
  of the browser's margins, bold, bullets or button face.

  Covered by packages/runtime/tests/semantic.spec.js, by
  packages/runtime/tests/links.spec.js for a button with an `href`, and
  for the prerendered page by packages/runtime/site-tests/semantic.spec.js.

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

  Scenario: A label is a label of its field
    Given a Text whose Accessible.labelFor is a TextInput
    When the reader presses the Text
    Then the TextInput's field has the focus
    And the field is named by the label's text

  Scenario: An item that is HTML's own element looks as a div would
    When the page is made
    Then a heading, a list, a button and a footer have no margin, padding, bullets or border
    And their text is not bold for what they are

  Scenario: A prerendered page's structure is in its HTML
    Given a site page with a banner, navigation, a client area with headings, a list and a button, and a footer
    When the site is built with prerendering
    Then its HTML holds header, nav, main, h1, h2, ul, li, button and footer elements
    And a reader with no script reads them as those landmarks, headings, list and button
    And hydration takes every prerendered element over, with no warning
