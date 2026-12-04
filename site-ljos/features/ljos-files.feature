Feature: A project's `.ljos` files are read beside its `.qml` files
  A file of Ljós's API ends in `.ljos` (ljos-ui's docs/DIALECT.md
  §4.23), and a project migrates to it a file at a time. So the web
  finds a `.ljos` file everywhere it finds a `.qml` one: in a
  directory, in a directory imported by path, in a qmldir, and in what
  qmlc, the page's compiler, the Vite plugin and the site builder
  take. A file's type is its name without the extension, and of two
  files of one name the `.ljos` one is read, as `ljos run` reads them.

  Covered by crates/ljos_web/tests/ljos_files.rs, for the dev server by
  packages/runtime/tests/hotupdate.spec.js, for the live code blocks'
  harnesses by packages/runtime/tests/codeblocks.spec.js, for the
  site's builders by site-ljos/tests/ljos-files.spec.js, and for the
  site's build and its pages by
  packages/runtime/site-tests/ljos-files.spec.js.

  Scenario: A `.qml` file uses a `.ljos` file beside it by name
    Given a project with Main.qml and Badge.ljos
    When Main.qml is compiled
    Then the page is made of Main.qml and Badge.ljos
    And Main.qml imports Badge by its file, "./Badge.ljos"

  Scenario: A `.ljos` file uses a `.qml` file beside it by name
    Given a project with Main.ljos and Card.qml
    When Main.ljos is compiled
    Then the page is made of Main.ljos and Card.qml

  Scenario: A qmldir entry names a `.ljos` file
    Given a module whose qmldir says "ToolButton 1.0 ToolButton.ljos"
    When a file that imports the module uses ToolButton
    Then the page links that file to ToolButton.ljos

  Scenario: A qmldir entry naming a `.qml` file reads the `.ljos` file of its name
    Given a module whose qmldir says "Tool 1.0 Badge.qml"
    And Badge.ljos beside Badge.qml in the module
    When a file that imports the module uses Tool
    Then the page links that file to Badge.ljos and Badge.qml is not compiled
    And a warning says once that Badge.qml is left out because Badge.ljos is read in its place
    And an entry of the module with no `.ljos` file of its name still uses its `.qml` file

  Scenario: The `.ljos` file of a name is read in place of the `.qml` one
    Given a directory with Badge.ljos and Badge.qml
    When a file beside them uses Badge
    Then Badge.ljos is compiled and Badge.qml is not
    And a warning says Badge.qml is left out because Badge.ljos is read in its place

  Scenario: A clash in a directory nothing imports is still said
    Given a directory Parts with Pill.ljos and Pill.qml that no file imports
    When the whole program is compiled
    Then Pill.ljos is read and Pill.qml is not
    And a warning says once that Pill.qml is left out because Pill.ljos is read in its place

  Scenario: A `.ljos` file that does not parse still keeps the `.qml` one out
    Given a directory with Badge.qml and a Badge.ljos that does not parse
    When the project is compiled
    Then Badge.ljos is said to be broken and Badge.qml is not
    And Badge.qml is not read in its place

  Scenario: A `.ljos` file that cannot be read still keeps the `.qml` one out
    Given a directory, a directory nothing imports and a module whose qmldir names Tool.qml
    And in each a `.ljos` file that is listed but cannot be read, beside the `.qml` file of its name
    When the project is compiled
    Then none of the `.qml` files is read in place of its `.ljos` file
    And a warning says once for each that the `.qml` file is left out because the `.ljos` file of its name cannot be read

  Scenario: Only the files read give a module what its knobs name
    Given a module whose ThemeController.ljos is read in place of a ThemeController.qml
    And the ThemeController.qml imports a script by a name another file gives another script
    When the components' catalogue is read
    Then the name stands for the one script the files read give it
    And a reader's example is given ThemeController.ljos and not ThemeController.qml

  Scenario: An editor holds the files read
    Given an app whose Main.ljos is beside a Main.qml
    When its editor's project is made
    Then the project holds Main.ljos and not Main.qml

  Scenario: A live code block's harness written in `.ljos`
    Given the harnesses window.ljos and window.qml
    When the code blocks are built
    Then window.ljos is the window harness and window.qml is not read

  Scenario: A harness may be named as an object's own key
    Given the harnesses constructor.qml, toString.ljos and toString.qml
    When the code blocks are built
    Then constructor.qml is the constructor harness and toString.ljos the toString one

  Scenario: A block naming a harness no one gave is refused, named like an object's key or not
    Given the harness window.qml
    And blocks naming the harnesses constructor, toString, hasOwnProperty, __proto__ and valueOf
    When the code blocks are checked
    Then each block is refused, saying its harness is not among the harnesses given

  Scenario: A harness file named __proto__ is a harness
    Given the harness __proto__.qml
    When the code blocks are built
    Then __proto__.qml is the __proto__ harness

  Scenario: A saved `.ljos` file is compiled again in the dev server
    Given a dev server on a Qt root whose module's qmldir names Box.ljos
    When Box.ljos is saved
    Then Box.ljos, what is beside it and what imports it are compiled again, and nothing else

  Scenario: A mixed project kept and lowered
    Given a project with Main.qml on QtQuick, Badge.ljos and Card.qml
    When it is compiled with compat keep and with compat lower
    Then the same files make the page
    And Badge.ljos compiles the same both times
    And Main.qml is lowered to Ljós's API

  Scenario: A `.ljos` root under compat lower
    Given a project with Main.ljos and the Card.qml it uses
    When Main.ljos is compiled with compat lower
    Then Main.ljos compiles as it is written
    And Card.qml is lowered

  Scenario: A module of `.ljos` files is the project's own under compat lower
    Given Main.qml on QtQuick imports Parts, whose qmldir names only Tool.ljos
    When Main.qml is lowered
    Then nothing is kept
    And Main.qml is lowered to Ljós's API

  Scenario: qmlc writes a `.ljos` file's output named as its file is
    Given Main.qml and Badge.ljos compiled into an out directory with the component extension ".qml.js"
    Then Badge.ljos.js is written
    And Main.qml.js imports "./Badge.ljos.js"

  Scenario: A site with a `.ljos` component builds and draws it
    Given a site bundle whose module's qmldir names a `.ljos` file
    When the site is built
    Then the build succeeds
    And the page draws what the `.ljos` file says
