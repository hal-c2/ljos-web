Feature: The page's compiler knows every type the page has
  QML a reader edits on the site (the playground, the live drop, a
  shell's Source, a pro demo's editor, a docs page's live code block)
  compiles in the page, with the type table the compiler carries. That
  table is what tells the compiler a module's types: a type it lacks is
  "not a type of anything the file imports", however much the page has
  of it. So the table is never cut below what the page has (modules.json
  lists that), and a module the page has is one the table describes.

  Covered by packages/runtime/tests/compiler.spec.js.

  Scenario: Every type a module of the page's gives may be named by QML compiled in the page
    Given a page with the in-page compiler and every module modules.json lists
    When QML compiled in the page imports each module and names each type it exports
    Then the modules walked include QtQuick, QtQuick.Layouts, QtQml, QtCore, QtQuick3D, Qt.labs.settings and Ljos.Ui
    And no file is refused for a type it named, but for the names Qt's module does not give either

  Scenario: Qt.labs.settings' Settings compiles in the page as QtCore's does
    Given a page with the in-page compiler
    When a file that imports Qt.labs.settings and declares a Settings is compiled in the page
    Then it mounts, with the category it was given
