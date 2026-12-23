Feature: The site is shown in a shell the reader picks
  The site's state (where the reader is, what they chose) and its pages
  are one thing; the shell that frames them is another, a .ljos file of
  its own in site-ljos/bundle/Shells/ that only says where each of the
  site's pieces goes. Four ship: Elegant, the one every page is
  written in and the one a reader with no script gets, a wide editorial
  page in one sans with the front page's replay beside its headline;
  Cyberpunk, a full-bleed console with a telemetry rail along its top,
  a nav rail down its left and the front page's live app as a mission
  console between its Observer tree and its agent's calls; Workbench, an
  editor's workspace with an activity bar, the site's .ljos files in an
  explorer, the pages open as tabs, an inspector holding the Source of
  the file picked there (the page shown by default, made of its source and
  the scripts beside it; Workbench.ljos is the running shell, edited in
  place), a panel of problems and calls, and a status bar;
  and Desktop, a menu bar whose menus do what they say, a toolbar, the
  pages in a sidebar, routes as document tabs and a status bar. A reader
  swaps them live, and keeps their page, their place on it, the pages
  they opened and what they did in an example on it. On a phone each is
  a phone's layout of its own.

  Covered by site-ljos/tests/shells.spec.js, and the first load by
  site-ljos/tests/payload.spec.js.

  Background:
    Given the built site, served at its base

  Scenario Outline: A reader swaps from one shell to another and stays on their page
    Given a reader with script on <route> at a desktop's width, in the <from> shell
    When they pick the <to> shell from the shell switcher
    Then the page is framed by the <to> shell
    And the page they were on is still shown, and nothing was said of an error

    Examples:
      | route              | from      | to        |
      | /                  | elegant   | cyberpunk |
      | /                  | elegant   | workbench |
      | /                  | elegant   | desktop   |
      | /                  | cyberpunk | elegant   |
      | /                  | cyberpunk | workbench |
      | /                  | cyberpunk | desktop   |
      | /                  | workbench | elegant   |
      | /                  | workbench | cyberpunk |
      | /                  | workbench | desktop   |
      | /                  | desktop   | elegant   |
      | /                  | desktop   | cyberpunk |
      | /                  | desktop   | workbench |
      | /start/first-app/  | elegant   | cyberpunk |
      | /start/first-app/  | elegant   | workbench |
      | /start/first-app/  | elegant   | desktop   |
      | /start/first-app/  | cyberpunk | elegant   |
      | /start/first-app/  | cyberpunk | workbench |
      | /start/first-app/  | cyberpunk | desktop   |
      | /start/first-app/  | workbench | elegant   |
      | /start/first-app/  | workbench | cyberpunk |
      | /start/first-app/  | workbench | desktop   |
      | /start/first-app/  | desktop   | elegant   |
      | /start/first-app/  | desktop   | cyberpunk |
      | /start/first-app/  | desktop   | workbench |

  Scenario: Every kind of page stands in every shell
    When a reader opens the front page, the demos, a demo's own page and a docs page in each shell
    Then each is framed by that shell and shows its own page

  Scenario: A running example keeps its state across a swap
    Given a reader running the counter on "/start/first-app/"
    And they have pressed "Increment" twice, so it reads "Count: 2"
    When they swap to Cyberpunk, then to Workbench, then to Desktop, then back to Elegant
    Then the counter reads "Count: 2" in each

  Scenario: The reader's place on the page is kept across a swap
    Given a reader who has scrolled a docs page to a heading below the first screen
    When they swap to another shell
    Then that heading is still in view

  Scenario: The reader's place is kept when they swap just after scrolling
    Given a reader who stopped near the top of a docs page
    When they scroll to a heading below the first screen and swap to another shell at once
    Then that heading is still in view

  Scenario: The reader's place on the page is kept when the window narrows
    Given a reader at a desk's width who has scrolled the demos page to a demo far down it
    When they narrow the window, so everything above that demo is laid out again, shorter
    Then that demo's heading is still in view

  Scenario: The pick is kept, and a reload shows it without a jump
    Given a reader who picked the Desktop shell
    When they reload the page
    Then the page is framed by the Desktop shell
    And the page was not shown in the Elegant shell before it was

  Scenario Outline: A shell other than Elegant brings its own colours, and a page read in Elegant asks for none of them
    Given a reader on "/start/cli/" who <how> the Workbench shell
    Then the page's ground and text are the Workbench shell's
    And a page read in the Elegant shell carries no other shell's colours

    Examples:
      | how    |
      | picks  |
      | kept   |

  Scenario: A kept shell's module is asked for as the page starts, not once it is taken over
    Given a reader who kept the Workbench shell
    When they open "/"
    Then the Workbench shell's module, and the modules only it imports, are asked for before the page is taken over
    And they are asked for once
    And a reader who kept no shell asks for none of them

  Scenario: A kept shell's page asks for its modules before its stylesheet comes, and is not drawn as written while it is held
    Given a reader who kept the Workbench shell, on a connection where the page's stylesheet comes late
    When they open "/"
    Then the list of the page's and the shell's modules is asked for before the stylesheet has come, whichever is asked for first
    And the page as written is not drawn while it is held for the shell
    And the page is drawn once the Workbench shell is shown

  Scenario: A kept shell's page is made once, in that shell
    Given a reader who kept the Workbench shell
    When they open "/"
    Then the page is made in the Workbench shell from the start, not taken over in Elegant and swapped
    And it is shown in Workbench, with no frame of another shell
    And the page as written is never laid out beside it while it is held, unseen
    And a reader who kept no shell is shown the page as written, taken over in Elegant

  Scenario: A kept shell is shown with the front page in it, and what is below the first screen is made once it is drawn
    Given a reader who kept the Workbench shell
    When they open "/"
    Then the front page's headline is in the page when the Workbench shell is shown
    And the footer is not made yet then
    And the footer and the sections below the first screen are there once the shell is drawn

  Scenario Outline: A kept shell is shown before it lists the site beside the page
    Given a reader who kept the <shell> shell
    When they open "/"
    Then the page and the shell's "<list>" side are there when the shell is shown
    And "<list>" has no rows yet then
    And its rows are there once the shell is drawn

    Examples:
      | shell     | list     |
      | Workbench | Explorer |
      | Desktop   | Pages    |

  Scenario Outline: A kept shell's page asks for its modules as it starts, on a slow phone
    Given a reader who kept the Workbench shell
    And a phone four times slower than a desktop, on a connection with 150 ms round trips and 1.6 MB/s
    When they open "/" over <protocol>
    Then the page's own modules, and the front page's module it waits for, are asked for as the page starts, ahead of the shell's
    And the run records when the page was painted, when its entry, the front page's module, the shell's module and its colours were asked for and came, and when the page was taken over and shown, or the head's watchdog showed it in Elegant

    Examples:
      | protocol |
      | HTTP/1.1 |
      | HTTP/2   |

  Scenario: A page made in its kept shell that the head's watchdog shows first is shown as written
    Given a reader who kept the Desktop shell, whose module comes after the head's watchdog
    When they open "/start/first-app/"
    Then the page shows as written, never half made
    And it stays in Elegant once the module comes

  Scenario: A kept shell's page is never drawn in Elegant's colours while its own come
    Given a reader who kept the Workbench shell, on a connection where its colours come late
    When they open "/start/cli/"
    Then every frame drawn before the page is shown, or before the head's watchdog gives up on the shell, has the Workbench shell's ground

  Scenario: Colours that never come hold the page back no longer than the watchdog
    Given a reader who kept the Workbench shell, on a connection where its colours never come
    When they open "/start/cli/"
    Then the page is drawn once the head's watchdog shows it
    And the colours still on their way are dropped
    And the page stays in the Elegant shell's colours

  Scenario: Colours still on their way once the kept shell is shown hold the page back no longer than the watchdog
    Given a reader who kept the Workbench shell
    And its colours are still on their way when the Workbench shell is shown
    When they open "/start/cli/"
    Then the page is drawn once the head's watchdog's time is up
    And the page is not marked late
    And the page's ground is the Workbench shell's once its colours come

  Scenario Outline: Colours that failed to come are asked for once more
    Given a reader on "/start/cli/" who <how> the Workbench shell
    And its colours failed to come the first time they were asked for
    Then they are asked for once more
    And the page's ground is the Workbench shell's

    Examples:
      | how    |
      | picks  |
      | kept   |

  Scenario: A reload shows the kept shell without a jump in a browser with no view transitions
    Given a reader in a browser with no view transitions, who picked the Desktop shell
    And the Desktop shell is slow to come
    When they reload the page
    Then the page is framed by the Desktop shell
    And the page was not shown in the Elegant shell before it was

  Scenario: A kept shell that comes too late does not replace the page the reader sees
    Given a reader who picked the Desktop shell
    And the Desktop shell comes only after the page has been shown anyway
    When they reload the page
    Then the page is shown in the Elegant shell
    And it stays in the Elegant shell once the Desktop shell has come

  Scenario: A page taken over only after it was shown anyway stays in Elegant, and the kept shell is still the reader's to pick
    Given a reader who picked the Desktop shell
    And the page is taken over only after it has been shown anyway, as on a busy machine
    When they reload the page
    Then the page is shown in the Elegant shell
    And no frame of the Desktop shell is seen once it is taken over
    And picking the Desktop shell puts it in

  Scenario: A page shown anyway while the kept shell is being put in is seen at once
    Given a reader who picked the Desktop shell
    And the Desktop shell is slow to come
    When the page is shown anyway while the Desktop shell is being put in
    Then the page is seen a moment later, in the Elegant shell

  Scenario: A kept shell that comes while the page fades in does not replace it
    Given a reader who picked the Desktop shell
    And the Desktop shell comes while the page is being shown anyway
    When they reload the page
    Then it stays in the Elegant shell once the Desktop shell has come

  Scenario: The Desktop shell keeps every page the reader opened as a tab
    Given a reader in the Desktop shell on "/start/first-app/"
    When they go to another docs page
    Then both pages are open as tabs
    And each tab's close is named after its page, as "Close Editor Setup"
    When they press "Close Your First App"
    Then only the page they are on is open

  Scenario Outline: Closing the page shown goes to the one beside it
    Given a reader in the <shell> shell who opened "/start/first-app/" and then "/start/editors/"
    When they press "Close <second>" while on it
    Then they are on "/start/first-app/", the one before it, and no tab has a close
    When they open "/start/editors/" again, go back to the first tab and press "Close <first>"
    Then they are on "/start/editors/", the one that took its place

    Examples:
      | shell     | first          | second       |
      | Workbench | first-app.md   | editors.md   |
      | Desktop   | Your First App | Editor Setup |

  Scenario: The pages a reader opened stay open across a swap
    Given a reader in the Workbench shell who opened "first-app.md" and then "Landing.ljos" from the explorer
    Then both are open as tabs named by their files, "Landing.ljos" selected
    When they swap to the Desktop shell
    Then the same two pages are open as document tabs, named by their titles

  Scenario: Workbench lays the site out as an editor's workspace
    Given a reader with script at a desktop's width, in the Workbench shell
    When they open "/start/first-app/"
    Then an activity bar holds "Explorer", "Observer", the shell switcher and "Appearance settings", each with a tooltip
    And the explorer says "Workspace: ljos.dev" and lists the folders "Shells/", "Site/", "Demos/" and the docs' sections
    And "first-app.md" is marked as the page they are on
    And the inspector shows the "Source" of "first-app.md", with no tab beside it to stand empty
    And a panel along the bottom has the tabs "Problems", "MCP log" and "Output", and says "No compiler or lint diagnostics in the open file."
    And a status bar says "Shell: Workbench", "Route: /start/first-app/", "Diagnostics: 0", the objects and the renderer
    And its tabs and status bar are set at 13 pixels
    When they press "Collapse inspector"
    Then the inspector is gone and the page takes its room
    When they press "Expand inspector"
    Then the inspector is back

  Scenario: Workbench's open files start on the right on a right-to-left page
    Given a reader with script at a desktop's width, in the Workbench shell, reading in Arabic
    When they open "first-app.md", "Landing.ljos", "DemosPage.ljos", "ShowcasePage.ljos" and "ReviewPage.ljos" from the explorer
    Then "first-app.md" is the tab at the editor's right edge, and each file opened after it stands to the left of the one before
    And each tab and its close button stand as far from the editor's right edge as they do from its left in English
    And the strip stays scrolled to show its first tab, as an English one does

  Scenario: Workbench's open files start on the right when the page turns right-to-left in place
    Given a reader with script at a desktop's width, in the Workbench shell, reading in English
    And they have opened "first-app.md", "Landing.ljos", "DemosPage.ljos", "ShowcasePage.ljos" and "ReviewPage.ljos" from the explorer
    And they have scrolled the open files along with the wheel
    When they pick "العربية" as the page's language
    Then "first-app.md" is the tab at the editor's right edge, as when the page was opened in Arabic

  Scenario: Editing Workbench's Source tab changes the running page in place
    Given a reader in the Workbench shell on "/start/first-app/" whose example has counted to 2
    When they press "Workbench.ljos" in the explorer
    And they change the status bar's "Shell: Workbench" to "Shell: Workbench, edited" in the Source tab
    Then the status bar says "Shell: Workbench, edited" without a press of anything
    And the example still says "Count: 2", the page is where it was and the editor still has their cursor
    When they break the source
    Then the panel's "Problems" lists what broke, with its line, and the status bar says "Diagnostics: 1"
    And the shell stays the last one that compiled
    When they press "Reset"
    Then the status bar says "Shell: Workbench" again, and "Diagnostics: 0"

  Scenario: An edit that compiles but fails as it is made leaves the last that ran
    Given a reader in the Workbench shell whose edit made the status bar say "Shell: Workbench, edited"
    When they change it again so that it compiles but throws "made to fail" as it is made
    Then the panel's "Problems" lists "made to fail", and the status bar says "Diagnostics: 1"
    And the status bar still says "Shell: Workbench, edited", in the Workbench shell
    When they change it again to say "Shell: Workbench, mended"
    Then the status bar says "Shell: Workbench, mended", and "Diagnostics: 0"
    When they press "Reset"
    Then the status bar says "Shell: Workbench" again

  Scenario: The reader's place is kept when a live edit is put back
    Given a reader whose edit made Workbench's explorer wider, stopped near the top of a docs page
    When they scroll to a heading below the first screen and press "Reset" at once
    Then that heading is still in view

  Scenario: An edit still compiling doesn't take over the shell switched to
    Given a reader in the Workbench shell who changed its source in the Source tab
    When they pick Desktop before the edit has compiled
    Then Desktop stays once it has
    When they pick Workbench again
    Then it runs their edit

  Scenario: The editor holds the shell that asked for it
    Given a reader in the Workbench shell whose editor is still on its way
    When they pick Desktop before it arrives, and it arrives while Desktop is shown
    And they pick Workbench again
    Then the Source tab holds Workbench's source

  Scenario: An edit that faults after it came up is never the one fallen back to
    Given a reader in the Workbench shell whose edit made the status bar say "Shell: Workbench, edited"
    When they change it again to one that comes up, then throws "faulted later"
    Then the panel's "Problems" lists "faulted later"
    And the status bar says "Shell: Workbench, edited" again
    When they pick Desktop, and Workbench again
    Then the status bar says "Shell: Workbench, edited", and the edit that faulted is not shown

  Scenario: An answer to text since changed is not shown over it
    Given a reader in the Workbench shell who broke its source in the Source tab
    When they mend it while the broken text is still compiling, and type on
    Then the broken text is answered before anything newer is asked
    And what broke is never shown
    And once they pause, the status bar says "Shell: Workbench, mended", and "Diagnostics: 0"

  Scenario: An edit without the editor's place leaves the last that ran
    Given a reader in the Workbench shell whose edit made the status bar say "Shell: Workbench, edited"
    When they change it again so that it has no "site.source.live" slot
    Then the panel's "Problems" says why, naming "site.source.live"
    And the status bar still says "Shell: Workbench, edited", with the editor in its place
    When they press "Reset"
    Then the status bar says "Shell: Workbench" again, and "Diagnostics: 0"

  Scenario: The editor says when the shell's source did not come, and tries again
    Given a reader in the Workbench shell whose shells' source failed to load
    Then the Source tab says "The shell's source could not be loaded", and "Reset" is off
    When they press "Retry" and it loads
    Then the Source tab holds Workbench's source, and "Reset" is on

  Scenario: The editor says when the shells' source came with no shells in it, and tries again
    Given a reader in the Workbench shell whose shells' source came as JSON with no shells
    Then the Source tab says "The shell's source could not be loaded", and "Reset" is off
    When they press "Retry" and it loads
    Then the Source tab holds Workbench's source, asked for a second time

  Scenario: Workbench on a phone keeps the pane chosen across an edit
    Given a reader on a phone in the Workbench shell, on "/start/first-app/"
    When they press the tab "Explorer", then "Workbench.ljos", which chooses the tab "Inspector"
    And they edit the tab "Inspector"'s name in the Source tab
    Then the renamed tab is still the one chosen, with the editor in it
    When they press the tab "Explorer" and the row "first-app.md"
    Then the tab "Preview" is chosen, showing "Your First App"

  Scenario: Workbench's Problems tab on a phone says how many there are
    Given a reader on a phone in the Workbench shell, on "/start/first-app/"
    And the tab "Problems", its panel left on "MCP log"
    When they press the tab "Explorer", then "Workbench.ljos", and break its source in the Source tab
    Then the tab bar's "Problems" reads "Problems 1", and lists one problem when pressed
    When they press "Reset" in the tab "Inspector"
    Then it reads "Problems" again

  Scenario: Desktop on a phone shows the page whose row is pressed, though it is already open
    Given a reader on a phone in the Desktop shell, on "/start/"
    When they press the tab "Pages" and the row "Start in a minute"
    Then the tab "Page" is chosen, and the page is shown in place of the pages

  Scenario: Workbench's MCP log lists the calls the front page's agent sends
    Given a reader in the Workbench shell on the front page, with the panel's "MCP log" chosen
    Then it says "Recorded MCP calls appear here as you step the agent replay.", and "Clear log" is off
    When they press the live app's "Agent" tab and "Next step" twice
    Then the "MCP log" lists two calls, "app_find" then "app_click", each with what it answered
    When they press "Clear log"
    Then the list is gone and the hint is back

  Scenario: Workbench names the site's files without fetching them
    Given a reader whose kept shell is Workbench
    When they open "/start/first-app/"
    Then the explorer lists "Elegant.ljos", "Cyberpunk.ljos", "Workbench.ljos" and "Desktop.ljos" under "Shells/"
    And it lists "Landing.ljos", "DemosPage.ljos" and "ShowcasePage.ljos" under "Site/"
    And neither Cyberpunk's nor Desktop's code has been fetched

  Scenario: Workbench's explorer opens each kind of file
    Given a reader with script at a desktop's width, in the Workbench shell
    When they press "Landing.ljos" under "Site/"
    Then the front page is shown, and open as a tab
    When they press "Desktop.ljos" under "Shells/"
    Then the inspector shows "Shells/Desktop.ljos"
    When they press "Workbench.ljos" under "Shells/"
    Then the inspector shows the running shell's source, to edit in place
    When they press the folder "Demos/"
    Then its files are hidden, and the folder says it is shut

  Scenario: Workbench's Source shows the file picked in its explorer
    Given a reader with script at a desktop's width, in the Workbench shell, on "/start/first-app/"
    Then the inspector's Source shows "first-app.md", the docs page as the build ships it, and not the shell's source
    When they press "ChartsPage.ljos" under "Site/"
    Then the Source has a tab for each file the page is made of, "ChartsPage.ljos" chosen and "charts.ts" beside it
    And it shows the charts page's source, highlighted, in a region named "Source of Site/ChartsPage.ljos"
    When they choose the tab "charts.ts"
    Then it shows the script the page imports
    When they go to "/demos/" by a link rather than the explorer
    Then the Source shows "DemosPage.ljos"
    When they press "Workbench.ljos" under "Shells/"
    Then the Source is the running shell's source, to edit in place
    When they press "Landing.ljos" under "Site/"
    Then the Source shows "Landing.ljos" again, and not the shell's source
    When they choose "View this shell's source" from the shell switcher
    Then they see "Source of Shells/Workbench.ljos"

  Scenario: Workbench's Source follows the keyboard and has its own pane on a phone
    Given a reader in the Workbench shell, at a desktop's width
    When they move to "ChartsPage.ljos" in the explorer with Tab and press Enter
    Then the Source shows "ChartsPage.ljos"
    And the arrows go along the Source's file tabs, one stop on Tab, and Tab goes on from them to its code, which the keys scroll
    Given a reader in the Workbench shell, at a phone's width
    When they choose "Inspector"
    Then the Source of the page shown takes the whole width, its file tabs a finger's size
    When they choose "Explorer" and press "Elegant.ljos" under "Shells/"
    Then the Inspector is chosen and shows "Shells/Elegant.ljos"

  Scenario: Workbench's Source leaves the browser's shortcuts to it
    Given a reader in the Workbench shell at a desktop's width, showing "ChartsPage.ljos"
    When a file tab of the Source has the keys and they press Alt+Right, or Ctrl+Enter
    Then the keys stay on that tab, and the browser is left the key
    When its code has the keys and they press Alt+Right, Cmd+Right, or Ctrl+PageDown
    Then the code is not scrolled, and the browser is left the key
    And the arrows and Page Down alone still go along the tabs and scroll the code

  Scenario: Workbench's Source shows each file from its top
    Given a reader in the Workbench shell at a desktop's width, showing "ChartsPage.ljos"
    When they choose the tab "charts.ts" and scroll its code to the end
    And they choose the tab "place.ts", a file far shorter
    Then the Source shows "place.ts" from its first line, not an empty pane scrolled past its end

  Scenario: A file picked in Workbench gives way to the page gone to, in any shell
    Given a reader in the Workbench shell, on "/start/first-app/"
    When they press "Desktop.ljos" under "Shells/" and then follow the page's own link "Hot reload"
    Then the Source shows "hot-reload.md", not "Shells/Desktop.ljos"
    When they press "Desktop.ljos" again, pick Elegant and then Workbench
    Then the Source still shows "Shells/Desktop.ljos": a swap alone keeps what was picked
    When they pick Elegant, which has no Source, follow its link "Showcase" and pick Workbench again
    Then the Source shows "ShowcasePage.ljos"

  Scenario: Workbench's Source says when it could not be fetched, and fetches it again
    Given a reader in the Workbench shell whose connection drops as the Source is fetched
    Then the inspector says "The Source could not be loaded." where the Source would stand
    And offers "Retry", named "Retry loading the Source" to a screen reader
    When the connection is back and they press "Retry"
    Then the Source shows "first-app.md", and the message is gone

  Scenario: Retry pressed from the keyboard keeps the keys in the Source while its files come
    Given a reader in the Workbench shell whose connection drops as the Source is fetched
    When the connection is back and they press "Retry" with the keyboard
    Then the keys are on the Source while it says "Loading the source…"
    And they go on to its first stop, the chosen file's tab, once the page's files have come

  Scenario: Retry pressed from the keyboard leaves the keys where the reader takes them
    Given a reader in the Workbench shell whose connection drops as the Source is fetched
    When they press "Retry" with the keyboard, and then move to a page in the explorer before the Source comes
    And the Source fails to come again
    Then the keys stay on the explorer's page, not on "Retry"
    When they press "Retry" with the keyboard again, and move to the explorer's page before the Source comes
    And the Source comes this time
    Then the Source shows "first-app.md", and the keys stay on the explorer's page

  Scenario Outline: Workbench's Source starts at the chosen file's tab, on whichever side the page starts
    Given a reader in the Workbench shell at a desktop's width, whose inspector is narrower than the tabs of "/charts/"'s files
    When they open "/charts/" <how>
    Then the tab "ChartsPage.ljos" is chosen, and stands whole inside the inspector

    Examples:
      | how                                      |
      | in English                               |
      | in Arabic                                |
      | in English, then turn the page to Arabic |

  Scenario: A page's own source comes only when a Source shows it
    Given a reader on any page in the Elegant shell
    Then no page's source has been fetched
    When they pick the Workbench shell
    Then that page's source is fetched, and no other page's

  Scenario: Desktop's menus do what they say
    Given a reader with script at a desktop's width, in the Desktop shell, on "/start/first-app/"
    Then the window's title says "Ljós — Your First App"
    When they pick "Open demos" from the "File" menu
    Then the demos page is shown
    When they pick "Open showcase" from the "File" menu
    Then the showcase is shown, and the window's title says "Ljós — Showcase"
    When they pick "Dark colour scheme" from the "View" menu
    Then the site is dark
    When they pick "Toggle sidebar" from the "View" menu
    Then the sidebar is gone, and picked again it is back
    When they pick "Capability: malleable" from the "Go" menu
    Then "/start/your-own-shell/" is shown
    When they pick "About ljos.dev" from the "Help" menu
    Then a dialog "About ljos.dev" says what the site runs on
    When they pick "View this shell's source" from the "File" menu
    Then they see "Source of Shells/Desktop.ljos"
    When they pick "Switch to Workbench shell" from the "View" menu
    Then the page is framed by the Workbench shell

  Scenario: The arrows go along Desktop's menu bar
    Given a reader in the Desktop shell whose focus is on the "File" menu title
    When they press the right arrow
    Then the focus is on "View"
    When they press the left arrow twice
    Then the focus is on "Help", the last
    When they press the right arrow
    Then the focus is on "File" again, and the down arrow opens its menu

  Scenario: Desktop's toolbar says what each button does, and its status bar what runs
    Given a reader with script at a desktop's width, in the Desktop shell, on "/start/first-app/"
    Then each toolbar button has a tooltip, "Back" saying "Go to previous route" when it is hovered
    And the status bar says "Route: /start/first-app/", "Hydrated in" some ms, "Objects alive:" a count, the renderer and "Shell: Desktop"
    When they press the toolbar's "Observer"
    Then the Observer is open on the page

  Scenario: The shell choices come on a later press when the first could not load them
    Given a reader whose first press on the shell switcher could not load the choices
    When they press it again
    Then the shell choices are shown

  Scenario: Each shell's source shows that shell's own source, and keeps the reader's edits to each
    Given a reader who edited the Workbench shell's source and closed it
    When they swap to the Desktop shell and view this shell's source
    Then they see the Desktop shell's own source, without their edit
    When they swap back to the Workbench shell and view its source
    Then they see their edit again

  Scenario: A page's first load carries only the shell it is written in
    Given any page the build wrote
    Then what it loads before a reader does anything holds no Cyberpunk, Workbench or Desktop shell
    And each of those comes the first time a reader picks it
    And the shell choices and a shell's source come the first time a reader opens them

  Scenario: A page's first load holds only the controls a page names
    Given any page the build wrote
    Then what it loads before a reader does anything defines no control that no page names: no ComboBox, SpinBox, Menu, Dialog, Popup or ToolTip
    And those come the first time a reader compiles an example, which may name any of them

  # A phone's menu holds search, the switcher, the reader's choices and
  # the docs' whole list: made with the kept shell, it was a quarter to
  # two fifths of what the page made between being taken over and the
  # shell being shown, on a desktop where the menu never shows (#264).
  Scenario Outline: A kept shell makes its phone menu only when the menu opens
    Given a reader on a desktop whose kept shell is <shell>
    When they open the front page
    Then the page is framed by the <shell> shell
    And its menu holds none of what it lists
    Given a reader on a phone whose kept shell is <shell>
    When they open the front page
    Then its menu holds none of what it lists
    When they open the menu
    Then it holds search, the shell switcher and the docs
    When they close the menu
    Then it holds what it lists for as long as it fades out
    And once it has faded it holds none of it
    When they open the menu again
    Then it holds search, the shell switcher and the docs again

    Examples:
      | shell     |
      | Workbench |
      | Desktop   |
      | Cyberpunk |

  Scenario: The contents beside the page are written only where there is room for them
    Given a docs page with headings, as the build wrote it wide and narrow
    Then the wide page lists them beside it
    And the narrow page's hidden sidebar lists none, as the menu holds them there

  Scenario: A plain code card is written without a live block's parts
    Given a docs page whose code cards are all plain, as the build wrote it
    Then no card holds a live block's toolbar or stage
    And a page with a live block still writes that block's toolbar and stage

  Scenario: A page's first load stays within its ceiling
    Given any page the build wrote
    Then what it loads before a reader does anything is at most 367.3 kB gzip
    And its head holds none of the comments written for whoever edits the head
    And it loads no Binding type to follow the window's width

  Scenario: A reader with no script gets the Elegant shell
    Given a reader whose kept shell is Desktop
    When they open a page with no script
    Then the page is shown in the Elegant shell, as the build wrote it

  Scenario Outline: Workbench and Desktop stand on a phone as one pane with a tab bar along the bottom
    Given a reader on a phone whose kept shell is <shell>
    When they open the front page
    Then the page is framed by the <shell> shell
    And its header has exactly one control besides the home link: "Menu"
    And a tab bar along the bottom has <tabs>, with the page's own selected
    When they press the tab "<pane>"
    Then that pane fills the window in place of the page
    When they open the menu
    Then it holds search, the shell switcher and the reader's preferences

    Examples:
      | shell     | tabs                                           | pane     |
      | Workbench | "Explorer", "Preview", "Inspector", "Problems" | Explorer |
      | Desktop   | "Page", "Pages", "Open pages"                  | Pages    |

  Scenario Outline: What a finger presses in a phone's panes is big enough
    Given a reader on a phone whose kept shell is <shell>
    When they press the tab "<pane>"
    Then each row, tab and button in it is at least 44 pixels high
    And a button that is only an icon is at least 44 pixels wide

    Examples:
      | shell     | pane       |
      | Workbench | Explorer   |
      | Workbench | Inspector  |
      | Workbench | Problems   |
      | Desktop   | Pages      |
      | Desktop   | Open pages |

  Scenario Outline: What a finger presses in a shell's phone header and menu is big enough
    Given a reader on a phone whose kept shell is <shell>
    When they open a docs page, its menu and the shell switcher in it
    Then each link, button, field and choice in the header, the menu and the switcher is at least 44 pixels high

    Examples:
      | shell     |
      | Elegant   |
      | Cyberpunk |

  Scenario: The header is the Ljós landmark in every shell
    Given a reader has any shell, on a desktop or a phone
    When their screen reader lists the page's landmarks
    Then the header shown is one named "Ljós", with the link home in it
    And on a desktop, in the Desktop shell, the toolbar is in it too

  Scenario Outline: A kept shell gives a reader all axe asks
    Given a reader who kept the <shell> shell, in light or dark
    When they open the front page, a docs page or the demos at a desktop's width
    Then the page is framed by that shell
    And axe finds nothing to say of it

    Examples:
      | shell     |
      | workbench |
      | desktop   |

  Scenario: The Desktop shell's buttons are centred in their bars
    Given a reader in the Desktop shell, at 1000, 1100 or 1440 wide
    Then File, View, Go and Help are centred in the menu bar
    And Back, Forward and Home are centred in the toolbar

  Scenario: The Workbench offers only what it can show
    Given a reader in the Workbench shell
    Then one landmark is named "Explorer", and none "Pages"
    And the panel on the right is the Source of the page shown
    And no tab offers an Observer or an Agent

  Scenario: A swap moves, or with reduced motion crossfades
    When a reader swaps the shell
    Then the swap is a transition that moves the next shell into place
    When a reader who asked for reduced motion swaps the shell
    Then the swap is a crossfade, and never a cut

  Scenario: The shell's own source is shown, and one the reader breaks falls back
    Given a reader in the Workbench shell
    When they choose "View this shell's source"
    Then they see "Source of Shells/Workbench.ljos", the file the site ships
    When they break it and press "Apply"
    Then the page is framed by the Elegant shell, still on their page
    And the source says what broke
    When they press "Reset"
    Then the page is framed by the Workbench shell again

  Scenario Outline: A reader's edit of any shell comes up, with every file that shell imports
    Given a reader in the <shell> shell
    When they choose "View this shell's source"
    And they add a button "Added by the reader" to it and press "Apply"
    Then the page is framed by their edit, with that button in it
    And the source says nothing broke

    Examples:
      | shell     |
      | Elegant   |
      | Cyberpunk |
      | Workbench |
      | Desktop   |

  Scenario: The Observer follows a shell that moves the page
    Given a reader in a shell they wrote, with the Observer docked beside a running example
    When that shell moves the page's place across and down, at the same size
    Then the Observer stands from the page's new top, as tall as the page
    And the page still ends where the Observer starts

  Scenario: The header names the source with an icon
    When a reader opens any page at a desktop's width
    Then the header has a link "Ljós on GitHub" to https://github.com/hal-c2/ljos-ui, drawn as an icon
    And the icon is in the text colour of the scheme the page is shown in, with script or none
    And the icon takes the text colour of a shell the reader picks
    And no page's first load holds QtQuick.Shapes to draw it

  Scenario: The switcher lists every shell, each with a line that says what it is
    When a reader opens the shell switcher
    Then it lists Elegant, Cyberpunk, Workbench and Desktop, in that order
    And each is shown with one line about it

  Scenario: A pick kept under the shell's old name is read as Elegant
    Given a reader whose kept shell is "marketing", from before Elegant had its name
    When they open the front page
    Then the page is framed by the Elegant shell, and nothing was said of an error

  Scenario: Elegant sets its words in the site's own fonts
    When a reader opens the front page in the Elegant shell
    Then its headline is set in Inter, its body in Inter and its code in JetBrains Mono
    And each of those fonts is served by the site itself

  Scenario: The site ships only the fonts its faces name
    Then every font file in the site's fonts folder is named by an @font-face of the page or the other shells' stylesheet
    And the fonts README lists exactly those files

  Scenario: The site's buttons are set in its own type
    Given a reader in the Elegant shell
    When they open the shell switcher
    Then "View this shell's source" is set in Inter
    When they press it
    Then "Apply" and "Reset" are set in Inter

  Scenario Outline: Elegant's front page opens on a headline beside a live app
    Given a reader with script at <width> wide, in <scheme>
    When they open the front page in the Elegant shell
    Then the headline is set at <least> to <most> pixels
    And the agent replay stands in the wash beside it, or under it on a phone
    And in the section on agents, a live app runs in a framed device with the tabs "Source", "Observer" and "Agent"
    And picking a tab shows what it names

    Examples:
      | width | scheme | least | most |
      | 1440  | light  | 56    | 72   |
      | 1440  | dark   | 56    | 72   |
      | 390   | light  | 36    | 40   |
      | 390   | dark   | 36    | 40   |

  Scenario Outline: The front page's replay stands beside its headline only with room for its code beside its app
    Given a reader at <width> wide who asked for less motion
    When they open the front page in the Elegant shell
    Then the agent replay stands <where> the headline
    And in the replay, the code stands beside the app

    Examples:
      | width | where  |
      | 1176  | under  |
      | 1200  | under  |
      | 1278  | under  |
      | 1279  | beside |
      | 1440  | beside |

  Scenario: The arrow keys walk the live app's tabs
    Given a reader on the front page who pressed the live app's "Source" tab
    When they press the right arrow twice
    Then "Agent" is chosen and has the focus
    And the right arrow stays on "Agent", and the left arrow walks back to "Source"

  Scenario: Tab goes from the live app's tabs into the panel chosen, and through a console's app first
    Given a reader on the front page who pressed the live app's "Agent" tab
    When they press Tab
    Then the focus is in the "Agent" panel
    Given a reader in the Cyberpunk shell at a desktop's width
    When they press the live app's first task
    Then it changes, so the panels beside the app never take its presses
    When they Tab to "Next step" in the "Agent MCP stream", then press Shift+Tab and Space
    Then the live app's last task changes, so the app comes before the agent's calls

  Scenario: Elegant lays a wide page out on a wide grid
    When a reader opens the front page at 1440 wide in the Elegant shell
    Then its content is at most 1280 pixels wide, centred
    And the sections after the hero put their demo on alternate sides

  Scenario: Elegant's sections rise in once, and with reduced motion only fade
    When a reader scrolls the front page in the Elegant shell
    Then each section rises into place the first time it is seen
    When a reader who asked for reduced motion does the same
    Then the sections fade in without moving

  Scenario: Cyberpunk's telemetry rail says where the reader is and what runs
    Given a reader with script at a desktop's width, in the Cyberpunk shell
    When they open "/start/first-app/"
    Then the rail along the top says "Route /start/first-app/"
    And it says the time as "Clock" with hours and minutes
    And it says how many objects are alive, the frame rate in fps and the renderer
    And the renderer is WebGPU, WebGL2 or Solid DOM, as the browser can run

  Scenario: Cyberpunk's nav rail goes to each part of the site
    Given a reader with script at a desktop's width, in the Cyberpunk shell
    When they open the front page
    Then a rail down the left lists "Console", "Demos", "Showcase", "Docs", "Shells" and "Source", numbered
    And "Console" is marked as where they are
    When they press "Demos"
    Then the demos page is shown and "Demos" is marked as where they are
    When they press "Showcase"
    Then the showcase is shown and "Showcase" is marked as where they are
    When they press "Source"
    Then they see "Source of Shells/Cyberpunk.ljos"

  Scenario: Cyberpunk's front page is a mission console
    Given a reader with script at a desktop's width, in the Cyberpunk shell
    When they open the front page
    Then the live app under "Built for agents" stands between the "Observer tree" on its left and the "Agent MCP stream" on its right, all seen at once
    And its headline is in sentence case, never all capitals

  Scenario Outline: Cyberpunk's front page never stacks its words over a tabbed app
    Given a reader with script in a window <width> wide, in the Cyberpunk shell
    When they open the front page
    Then the live app under "Built for agents" is either a console or stands beside the section's words, never a tabbed app under them

    Examples:
      | width |
      | 1000  |
      | 1100  |
      | 1200  |
      | 1260  |
      | 1440  |

  Scenario: Cyberpunk stands on a phone, with one menu control and its telemetry at the bottom
    Given a reader on a phone whose kept shell is Cyberpunk
    When they open the front page
    Then the page is framed by the Cyberpunk shell
    And its header has exactly one control besides the home link: "Menu"
    And a bar along the bottom says the route, the objects alive, the frame rate and the clock

  Scenario: A phone never scrolls sideways while Cyberpunk glitches in
    Given a reader on a phone whose kept shell is Cyberpunk
    When they open the front page and it glitches in
    Then the page is never wider than the phone, in any frame of the glitch
    And once the glitch is over, the page no longer clips its width

  Scenario: Cyberpunk's scanlines hold still, and with reduced motion it never glitches
    When a reader swaps to the Cyberpunk shell
    Then the swap is a short glitch, and the shell lies under still scanlines
    When a reader who asked for reduced motion swaps to it
    Then the swap is a crossfade, and the scanlines are there and still

  Scenario: A reader who comes back to Cyberpunk sees it glitch in
    Given a reader whose kept shell is Cyberpunk
    When they open the front page
    Then the page glitches in as it is first shown
    When a reader who asked for reduced motion does the same
    Then it only fades in

  Scenario Outline: Cyberpunk's words stand out from what they are on
    Given a reader in the Cyberpunk shell, in <scheme>
    Then every text and background pair it draws meets WCAG AA

    Examples:
      | scheme |
      | light  |
      | dark   |

  Scenario: The logo is the same in every shell
    Given a reader has any shell, in light or dark, on a desktop or a phone
    When they look at the header and the footer
    Then each shows the README's logo, the panels and the script "Ljós", from the one brand file, with room above and below it in its bar
    And the shell's typeface, colours and capitals don't reach it

  Scenario: The search field's words stay in its box in every shell
    Given a reader on a desktop has any shell, Cyberpunk's narrow rail among them
    When they open a docs page
    Then the search field's "Search docs and demos" ends inside the field, shortened if it must be
    And where the field shows the "/" key, its words end before it

  Scenario Outline: Search results stay inside their list in every shell
    Given a reader has any shell, on a <device>
    When they search for "h"
    Then every result, "How a Rust and QML App Fits Together" among them, ends inside the list, wrapped if it must be
    And the list ends inside the window
    And the last result can be reached and pressed, in a phone's menu too

    Examples:
      | device  |
      | desktop |
      | phone   |
