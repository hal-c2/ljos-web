Feature: Ljós's shader items draw on the web
  A file imports a shader as a type (`import "ripple.wgsl" as Ripple`,
  ljos-ui's docs/DIALECT.md and features/language/ljos-shader-files.feature):
  `Ripple { }` is a ShaderItem whose properties are the shader's
  uniforms, typed as the shader declares them. On the web the build
  compiles the shader (qmlc, the Vite plugin, the site builder) into
  the `.ljsh` ljos-ui reads, with both stages as WGSL and as GLSL ES
  3.00, and puts it beside the module; the compiler in the page has no
  shader compiler, so it reads the `.ljsh` it is given beside the file.
  The page draws the item on WebGPU from the WGSL where the browser has
  it, on WebGL 2 from the GLSL where it has only that, and with neither
  the item says it failed and why. The page draws everything else; only
  the shader item has a canvas, and a page that uses none loads none of
  it.

  A Capture is the picture of an item a shader samples. A picture, a
  Canvas and another shader item are taken as they are drawn; any other
  item is drawn again from its elements (an SVG of them, as
  ShaderEffectSource is on the web), which a browser can do for what the
  page itself draws, and not for a frame, a shadow root, a picture from
  another origin that does not allow it, or a WebGL canvas that kept no
  picture. It is a frame behind the item, and drawn again when the item's
  elements change.

  Covered by crates/ljos_web/src/shader.rs and crates/ljos_web/tests,
  and in the page by packages/runtime/tests/shaderitem.spec.js and shaderitem-webgpu.spec.js
  (scenes/shaderitem.ljos), with what no page loads by
  site-ljos/tests/payload.spec.js.

  Background:
    Given the scene imports split.wgsl, tint.frag, wrong.wgsl, pinch.wgsl, sample.wgsl, measure.wgsl and scaled.wgsl as types

  Scenario: A WGSL file and a Qt GLSL file draw on WebGPU
    Given a browser with a WebGPU adapter
    When the scene is open
    Then the state of each shader item but the wrong one is "ready"
    And each draws its uniforms: red then blue, green then blue
    And each was drawn with "webgpu"

  Scenario: A browser without WebGPU draws the same on WebGL 2
    Given a browser without WebGPU
    When the scene is open
    Then the pictures are those WebGPU draws
    And each was drawn with "webgl2"

  Scenario: A shader that does not compile says why, and the page shows another item
    When the scene is open
    Then the state of the wrong shader is "failed" with a log naming `nothing`
    And the gray rectangle in its place is shown
    And the page logs the item's failure as a warning, once

  Scenario: A browser with neither WebGPU nor WebGL 2 says so
    Given a browser without WebGPU or WebGL 2
    When the scene is open
    Then the state of every shader item is "failed"
    And its log says the browser has neither WebGPU nor WebGL 2

  Scenario: A uniform named as one of the item's own properties is the shader's
    # As in ljos-ui: the shader's type declares `scale` over the item's,
    # so the file sets the shader's, and the item is drawn by its own.
    # So is a Qt ShaderEffect's property (scenes/shadereffect.qml).
    Given scaled.wgsl, whose uniform `scale` says where its tint ends
    When the scene sets `scale: 0.5` on an item of it 100 wide
    Then the tint ends halfway across the item
    And the item is drawn at its own size, not half of it

  Scenario: A grid lets a vertex shader bend the item
    Given two items of pinch.wgsl, pinched in at the middle row
    When one has `grid: size(1, 8)` and the other none
    Then only the one of eight rows is pinched

  Scenario Outline: A Capture takes the part of an item a shader samples
    When a Capture of <item> has <option>
    Then the shader samples <what>

    Examples:
      | item                   | option               | what                                           |
      | a picture              | nothing              | the picture                                    |
      | a picture              | area: rect(20,0,20,20) | its blue half only                           |
      | a picture              | wrap: "repeat"       | it again past its edge                         |
      | a picture              | wrap: "clamp"        | its edge past its edge                         |
      | a picture              | mipmap: true         | each pixel of it at once at its smallest level |
      | a picture              | mipmap: false        | the picture at any level                       |
      | a rectangle the page draws | hideItem: true   | the rectangle, which is not on the page        |
      | a rectangle the page draws | size: size(2, 1) | a picture 2 pixels by 1                        |

  Scenario: A Capture that is not live keeps what it took
    Given a Capture of a red rectangle with `live: false`
    When the rectangle turns green
    Then the shader still samples red
    When `capture()` is called
    Then the shader samples green
