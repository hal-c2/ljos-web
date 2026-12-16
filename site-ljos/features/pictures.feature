Feature: Every picture the site shows comes from the build it ships with
  A demo's picture is what a reader sees before it runs, and instead of it
  where it cannot run, so a picture from an older build shows a demo that
  is no longer there. One task draws every picture the site can make from
  the site it builds, and a manifest (site-ljos/pictures.json) says of
  each where it came from: the commit and the ljos-ui pin it was drawn at
  and a digest of what it was drawn from. Pictures of programs the site
  cannot build (HAL-C2, Ljós Hof, Ljós Studio, Eldur, ljos-play, the apps
  measured in a guest on /light/) are kept as they were captured and
  listed as external, each with its source and when it was taken; none is
  faked.

  Covered by site-ljos/tests/made-pictures.spec.js and, for the fonts a
  picture is drawn in, site-ljos/tests/picture-fonts.spec.js (with the
  runtime's default family, packages/runtime/site-tests/font.spec.js and
  packages/runtime/tests/fontsize.spec.js); the drawing
  itself by `mise run site:pictures`, whose --check draws them again and
  compares.

  Background:
    Given the site is built

  Scenario: Every picture the site ships is in the manifest
    When the manifest is read beside the site's pictures
    Then every picture under bundle/assets and bundle/Showcase/media that the build copies is listed, once
    And a picture in a folder of the showcase's media is listed by its own path, as the build copies it
    And each is either made by the task or external, and nothing is listed that is not there

  Scenario: A made picture says what it was drawn from
    When a picture the task makes is read in the manifest
    Then it names the commit and the ljos-ui pin it was drawn at, and the recipe that drew it
    And its digest is the file's, so a picture changed by hand is found

  Scenario: An external picture says where it came from
    When a picture of another program is read in the manifest
    Then it names that program's repository, the commit it was captured at and the date it was captured
    And it is never drawn again by the task

  Scenario: A picture whose sources have changed is stale
    Given a made picture was drawn from a demo, its frame and the site's tokens
    When one of those files changes and the picture is not drawn again
    Then the manifest check names the picture and the file, and says to run `mise run site:pictures`

  Scenario: The task draws the same picture twice
    When `mise run site:pictures` draws the pictures on any machine
    Then it draws in software at a fixed size, scale and clock, with the site's own fonts, all but the pictures a recipe says are drawn on a GPU
    And `mise run site:pictures --check` finds each committed picture within its tolerance of the new one
    And where one is not, it fails, naming the picture, and writes the difference as an image beside the new one

  Scenario: A picture's text is drawn only in the face it asks for
    Given the site's fonts are Latin subsets, and a glyph a face lacks falls back to a font of the machine that draws it
    When `mise run site:pictures` draws a picture, or draws it again to check it
    Then Chromium is asked which font drew each text in the picture
    And a picture whose text is drawn in part in a font it did not ask for is refused, naming the text, the glyph and that font
    And a text whose family asks first for a face the page does not ship (the machine's sans-serif, or a family only some machines have) is refused, naming the text and that family
    And the watch's crown keys say ↑ and ↓, which the site's fonts have

  Scenario: A demo's unnamed text is drawn in the site's font
    Given a demo's text that names no family, which QML draws in the default family ("Sans Serif")
    When the site runs the demo, on the js kernel or the wasm kernel
    Then the text asks first for the face the site's pages are set in (Inter), which the page already loads
    And so a demo's picture is drawn in the same face on every machine, and is not refused for asking for the machine's
    And the site names that face once, beside its other type (bundle/tokens.js), and gives it to the runtime's build (buildSite's defaultFamily), never demo by demo
    And a build whose face is not one every page fetches with its first lines (a shell's face that comes later, or a face the site does not ship) stops, naming that face and the ones it may be
    And every made picture is drawn from that file, so changing the face makes each of them stale
    And another app built with the runtime keeps the browser's sans-serif for the default family

  Scenario: The fallback check does not depend on the machine's installed fonts
    Given a face the test makes itself from a font in the repository, with the range of characters it covers cut down so that it lacks a Latin letter
    When the check asks which fonts drew a text set in that face
    Then the letter it lacks is named, as drawn in a font of the machine's, which every machine that draws Latin text has
    And a text set in the browser's sans-serif is refused for the family it asks for, whatever face that is on this machine
    And text that is hidden, or outside the picture, is not looked at

  Scenario: A demo a reader sees drawn by their GPU is pictured on one
    Given a recipe that says its demo is drawn on a GPU, as the cockpit's is: its 3D car is lit and shaded by the reader's GPU, which software does not draw alike
    When `mise run site:pictures` draws it on a machine with a GPU
    Then it is drawn with that GPU, WebGL 2 on it and WebGPU on, as a reader's browser draws it, at the same fixed size, scale and clock
    And the manifest records that it was drawn on a GPU, naming the renderer and the WebGPU adapter that drew it
    And on a machine where WebGL 2 is drawn in software, or WebGPU has only its fallback adapter, it is left as it was and said to be, and asking for it by name fails, naming why
    And `mise run site:pictures --check` compares it only on the Chromium and GPU that drew it; elsewhere it says it is left out and why, on a CI run's page as a notice and in its summary too, and its pass says how many it did not compare, and it still checks every picture drawn in software
    And it is held to its sources as every made picture is, so a change to the demo makes it stale on every machine

  Scenario: A check in another Chromium than drew the pictures says so once
    Given the manifest records the Chromium and the renderer that drew each made picture
    When `mise run site:pictures --check` runs in another Chromium, or on another renderer than drew the pictures drawn in software
    Then it fails before comparing a picture, with one message naming the Chromium and renderer that drew them and the ones it has
    And it says to draw them again with `mise run site:pictures`, rather than failing each picture as drift

  Scenario: The site is never deployed with a picture its build would not draw
    When a change reaches main
    Then CI draws every made picture drawn in software again from the site it built and compares each with the committed one
    And a picture drawn on a GPU, which CI's runners have none of, is still held to its sources
    And the site deploys only once they match
    And a run that finds a difference keeps the new pictures and their differences for download
