// A drawing is as big as QtSvg makes it to whatever draws it, not only to an
// Image: strip.svg says no more than its `viewBox`, 40 by 10, inch.svg is an
// inch by half of one, 90 by 45, and tall.svg is a `viewBox` of 40 by 10
// stretched over 40 by 40.
// The build puts a file this small into its address (`data:`); `served` is
// one it does not see, and is asked for.
import QtQuick
import QtQuick3D

Rectangle {
    id: root
    width: 400
    height: 300
    color: "white"
    property alias came: canvas.came
    property alias sheet: canvas

    AnimatedSprite { id: first; running: false; interpolate: false; source: root.served("strip"); frameCount: 4 }
    AnimatedSprite { id: third; x: 20; running: false; interpolate: false; currentFrame: 2; source: root.served("strip"); frameCount: 4 }
    AnimatedSprite { id: inch; x: 100; running: false; interpolate: false; source: "../assets/drawn/inch.svg" }
    AnimatedSprite { id: tall; x: 200; running: false; interpolate: false; source: "../assets/drawn/tall.svg" }
    SpriteSequence {
        id: sequence
        x: 40; width: 20; height: 10; running: false; interpolate: false
        Sprite { name: "one"; source: "../assets/drawn/strip.svg"; frameCount: 2; frameDuration: 1000 }
    }

    Image { id: item; visible: false; source: "../assets/drawn/tall.svg" }
    Canvas {
        id: canvas
        y: 50; width: 400; height: 100
        readonly property var files: ["strip", "inch", "tall"].map(root.served)
        property int came: 0
        Component.onCompleted: files.forEach(file => loadImage(file))
        onImageLoaded: { came++; requestPaint() }
        onPaint: {
            const context = getContext("2d")
            context.clearRect(0, 0, width, height)
            if (!files.every(file => isImageLoaded(file))) return
            context.drawImage(files[0], 0, 0)
            context.drawImage(files[0], 20, 0, 10, 10, 50, 0, 10, 10)
            context.drawImage(files[1], 100, 0)
            context.drawImage(files[2], 200, 0)
            context.drawImage(item, 250, 0)
            context.fillStyle = context.createPattern(files[0], "repeat")
            context.fillRect(0, 50, 80, 20)
        }
    }

    ShaderEffect {
        y: 150; width: 40; height: 40
        property var source: item
        fragmentShader: "shaders/swap.frag.qsb"
    }
    View3D {
        x: 100; y: 150; width: 100; height: 100
        environment: SceneEnvironment { backgroundMode: SceneEnvironment.Color; clearColor: "white" }
        camera: OrthographicCamera { z: 500 }
        Model {
            source: "#Rectangle"
            materials: PrincipledMaterial { lighting: PrincipledMaterial.NoLighting; baseColorMap: Texture { source: "../assets/drawn/tall.svg" } }
        }
    }

    function served(name) {
        return Qt.resolvedUrl("../assets/drawn/" + name + ".svg")
    }
    function sizes() {
        return [first, third, inch, tall].map(sprite => [sprite.implicitWidth, sprite.implicitHeight].join("x"))
    }
}
