import Ljos.Ui
import Ljos.Core
// Qualified: only the drifting light is its.
import QtQuick3D as Q3

// The watch's files, by their own names: its Theme is its own, so the
// site's is reached by the module's name.
import Site as Page
import "examples.js" as Examples
import "logic/live.ts" as Live
import "logic/kestrel.ts" as Kestrel
import "logic/browser.js" as Browser

// Kestrel, a made-up smartwatch, ljos-ui's examples/smartwatch itself
// (placed in Demos/Watch/ by the build, examples.js), in a page's frame:
// the watch's own software on the left, worn with the pointer (swipe,
// tap, the wheel is the crown), and the watch in 3D on the right, on a
// turntable with its light strips blooming.
//
// The watch is the same program at both of its screens: the toggle only
// gives it the other size, and each of its screens lays itself out for
// the shape it is given, so what it was showing stays.
//
// The 3D watch's screen is the watch beside it: its texture is a picture
// of the flat watch's own elements, taken again as they change, so it has
// the same face, time, page and theme. A browser that won't let a page
// read such a picture back (Safari) gets the watch's time drawn on a
// canvas instead.
//
// The turntable turns or holds, as the reader chooses (for this visit);
// a reader who asks for less motion finds it held. It eases up to speed
// and, held, settles to a pleasing angle, never jumping; held, a light
// drifts round it so its glass and metal still catch the light. All of it
// runs only while the frame is on screen.
Item {
    id: demo
    width: 1120
    height: 640

    // Driven by the page that embeds this file; harmless standalone.
    property bool active: true
    property bool calm: false
    // The watch as the reader's edits make it (Demos/pro-live.js), or
    // nothing (or null) for the one the page was built with.
    property unknown live: undefined
    // The watch is seen only while its frame is: out of sight its second
    // hand and heart hold still.
    onActiveChanged: Kestrel.show(app.item, demo.active)
    // The frame waits on what it holds (ProDemoPage's host), and the
    // watch and its scene come as imports after this is made: until both
    // have come, the frame keeps its picture and says it is starting.
    // Once they have, an edit that makes the watch again keeps the frame
    // running, as it is.
    readonly property bool ready: app.came && solid.came

    // The round screen, or the rounded square.
    property bool round: true
    readonly property int screenWidth: round ? 454 : 410
    readonly property int screenHeight: round ? 454 : 502

    // Side by side where the frame is wide, one above the other where it
    // is tall.
    readonly property bool across: width >= height * 1.1

    // The watch's state, which every screen reads and the keys below
    // drive: its Pages hold it, by the name the app gives them.
    readonly property unknown pages: Live.child(app.item, "pages")
    readonly property Kestrel.MaybeWatch watch: Kestrel.watchOf(pages)
    readonly property bool asleep: watch?.ambient ?? false
    // Whether the 3D screen can be a picture of the flat watch here (see
    // the top); until it is known, it is the drawn time.
    property bool pictured: false
    Component.onCompleted: Browser.picturable((can: boolean) => {
        demo.pictured = can;
    })

    Rectangle {
        anchors.fill: parent
        fill: Page.Theme.surface
    }

    // The flat watch, and the keys that stand for its hardware.
    Item {
        id: flat
        width: demo.across ? Math.round(demo.width * 0.5) : demo.width
        // Beside the worn watch, it changes sides with it on a right-to-left page.
        x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
        height: demo.across ? demo.height : Math.round(demo.height * 0.56)

        readonly property real room: height - keys.height - 2 * Page.Theme.m
        readonly property real fit: Math.min((width - 2 * Page.Theme.l) / (demo.screenWidth + 40), room / (demo.screenHeight + 40))

        Item {
            id: worn
            width: demo.screenWidth
            height: demo.screenHeight
            // Where it starts, read from the left; a right-to-left page
            // sets it as far from the right (LayoutMirroring).
            readonly property real startX: Math.round((flat.width - width) / 2)
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width - startX : startX
            y: Math.round(Page.Theme.m + (flat.room - height) / 2)
            scale: flat.fit
            transformOrigin: Item.Center

            // The case round the glass: the bezel is the app's own (its
            // mask), this is the metal beyond it.
            Rectangle {
                id: metal
                anchors.fill: parent
                anchors.margins: -20
                radius: demo.round ? width / 2 : 112
                // Black as the screen is, so the edge of the app's square
                // does not show inside the case.
                fill: "#000000"
            }
            // The square the 3D screen pictures: the app, at either of its
            // sizes, with the round screen's circle inscribed in it.
            Item {
                id: glass
                readonly property real side: Math.max(demo.screenWidth, demo.screenHeight)
                width: side
                height: side
                x: (parent.width - side) / 2
                y: (parent.height - side) / 2
            ModuleLoader {
                id: app
                x: (glass.side - width) / 2
                y: (glass.side - height) / 2
                width: demo.screenWidth
                height: demo.screenHeight
                module: Live.isLive(demo.live) ? demo.live : Examples.watch
                // The watch takes the keys once, as it comes, unless the
                // reader has them elsewhere (a menu, a field: it may come
                // late, on a page it is only part of); a watch made again
                // from an edit leaves them where the reader types.
                property bool first: true
                function readerElsewhere() {
                    const focused = Window.activeFocusItem;
                    if (focused === null || focused === undefined)
                        return false;
                    for (let at: QtObject | undefined = app; at !== undefined && at !== null; at = at.parent)
                        if (at === focused)
                            return false;
                    return true;
                }
                property bool came: false
                onLoaded: {
                    came = true;
                    Kestrel.show(item, demo.active);
                    if (first && !readerElsewhere())
                        Live.focus(item);
                    first = false;
                }
            }
            }
            // The app paints its whole square, as a screen does; a watch's
            // glass shows only what is inside its case, so the page covers
            // the rest.
            Shape {
                anchors.fill: metal
                ShapePath {
                    fillColor: Page.Theme.surface
                    strokeColor: "transparent"
                    fillRule: ShapePath.OddEvenFill
                    PathSvg {
                        path: demo.outside(metal.width, metal.height, metal.radius)
                    }
                }
            }
            Rectangle {
                anchors.fill: metal
                radius: metal.radius
                fill: "transparent"
                border.color: demo.asleep ? "#1d2a3a" : "#0f5560"
                border.width: 3
            }
        }

        // The keys in lines as wide as the frame allows, each line centred.
        Item {
            id: keys
            readonly property real gap: Page.Theme.xs
            readonly property real room: flat.width - 2 * Page.Theme.m
            // Where each key stands, and how tall the lines are.
            readonly property Kestrel.Spots spots: Kestrel.spots(children.map((key: Item) => key.implicitWidth), gap, room)
            width: room
            height: spots.height
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            anchors.bottomMargin: Page.Theme.m
            Accessible.role: Accessible.ToolBar
            Accessible.name: t`The watch's buttons`

            WatchKey {
                spots: keys.spots
                place: 0
                label: demo.round ? t`Round, 454` : t`Square, 410 × 502`
                hint: t`Give the watch its other screen`
                onPressed: demo.round = !demo.round
            }
            WatchKey {
                spots: keys.spots
                place: 1
                label: t`Side button`
                hint: t`Wakes the watch, or goes back to its face`
                onPressed: {
                    demo.watch?.pressSide();
                    push.restart();
                }
            }
            WatchKey {
                spots: keys.spots
                place: 2
                label: t`Crown ▲`
                hint: t`Turns the crown up a notch`
                onPressed: demo.crown(-1)
            }
            WatchKey {
                spots: keys.spots
                place: 3
                label: t`Crown ▼`
                hint: t`Turns the crown down a notch`
                onPressed: demo.crown(1)
            }
            WatchKey {
                spots: keys.spots
                place: 4
                label: t`Other face`
                hint: t`Shows the watch's other face`
                onPressed: {
                    const watch = demo.watch;
                    if (watch !== undefined && Kestrel.given(watch)) {
                        watch.touch();
                        watch.nextFace();
                    }
                }
            }
            WatchKey {
                spots: keys.spots
                place: 5
                label: demo.asleep ? t`Wake` : t`Sleep`
                hint: t`Lets the watch rest on its always-on face, as it does by itself after fifteen seconds`
                on: demo.asleep
                onPressed: {
                    const watch = demo.watch;
                    if (watch !== undefined && Kestrel.given(watch)) {
                        if (demo.asleep)
                            watch.touch();
                        else
                            watch.sleep();
                    }
                }
            }
            WatchKey {
                spots: keys.spots
                place: 6
                label: t`Always on`
                hint: t`Whether the face stays on, dim, while the watch rests`
                on: demo.watch?.alwaysOn ?? false
                onPressed: {
                    const watch = demo.watch;
                    if (watch !== undefined && Kestrel.given(watch))
                        watch.alwaysOn = !watch.alwaysOn;
                }
            }
        }
    }

    // The box of `w` by `h` less the rounded box inside it, as SVG.
    function outside(w: number, h: number, r: number): string {
        const e = 4;
        return `M ${-e} ${-e} H ${w + e} V ${h + e} H ${-e} Z `
            + `M ${r} 0 H ${w - r} A ${r} ${r} 0 0 1 ${w} ${r} V ${h - r} A ${r} ${r} 0 0 1 ${w - r} ${h} `
            + `H ${r} A ${r} ${r} 0 0 1 0 ${h - r} V ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`;
    }

    // Where the 3D crown is going: notches add to it, not to the angle
    // it is passing through.
    property real crownTo: 0
    function crown(steps: number): void {
        demo.watch?.turnCrown(steps);
        crownTo += 15 * steps;
        crownTurn.restart();
    }

    // The watch in 3D: the example's own WatchScene (examples.js), loaded
    // into this, which holds its turntable. Its room ends above the
    // caption, so the caption is never drawn on it.
    ModuleLoader {
        id: solid
        // Where it starts, read from the left; a right-to-left page
        // sets it as far from the right (LayoutMirroring).
        readonly property real startX: demo.across ? flat.width : 0
        x: App.layoutDirection === Direction.RightToLeft ? demo.width - width - startX : startX
        y: demo.across ? 0 : flat.height
        width: demo.across ? demo.width - flat.width : demo.width
        height: (demo.across ? demo.height : demo.height - flat.height) - caption.height - Page.Theme.m - Page.Theme.xs
        module: Examples.watchScene
        property bool came: false
        onLoaded: came = true

        // Whether the reader is turning the scene, once it has come. The
        // scene is read where it is used (Kestrel.sceneOf), not held in a
        // property: one of an object's type holds null, not undefined,
        // while the scene has not come.
        readonly property bool dragging: Kestrel.sceneOf(item)?.dragging ?? false

        // Seconds for one turn of the turntable, at speed.
        readonly property real turnSeconds: demo.calm ? 120 : 24
        // The reader's choice, kept for the visit: "turn", "hold", or ""
        // for none yet, which turns unless they ask for less motion.
        property string choice: Browser.keptTurn()
        readonly property bool wanted: choice === "" ? !demo.calm : choice === "turn"
        function choose(it: string): void {
            choice = it;
            Browser.keepTurn(it);
        }
        property Kestrel.Turntable table: Kestrel.still
        readonly property real spin: table.spin
        // The drifting light's own clock, in degrees: slower for a reader
        // who asks for less motion, and never stopped while on screen.
        readonly property real driftRate: demo.calm ? 4 : 12
        property real drift: 0
        // What a test reads as the scene's motion: the turn and the light.
        readonly property real light: spin + drift
        // Whether the turntable turns now, for a test to wait on.
        readonly property bool turning: wanted && clock.running && !dragging
        FrameAnimation {
            id: clock
            running: demo.active
            onTriggered: {
                // A frame after a long gap (a hidden tab) moves no further
                // than a short one would.
                const dt = Math.min(frameTime, 0.1);
                solid.drift += solid.driftRate * dt;
                const scene = Kestrel.sceneOf(solid.item);
                // A drag holds the turn where the reader has it; let go,
                // it eases up again from still.
                if (solid.dragging) {
                    if (Kestrel.moving(solid.table, false))
                        solid.table = { spin: solid.table.spin, rate: 0 };
                } else {
                    // Let go, where the reader turned it is the turntable's
                    // turn: held, it settles from there to face them.
                    if (scene !== undefined && scene.dragYaw !== 0) {
                        solid.table = { spin: solid.table.spin + scene.dragYaw, rate: solid.table.rate };
                        scene.dragYaw = 0;
                    }
                    solid.table = Kestrel.turned(solid.table, dt, solid.wanted, 360 / solid.turnSeconds, demo.calm);
                }
            }
        }

        // Near enough for the whole watch, straps and all, to fit the
        // room it has, at any turn: it is this many millimetres tall and
        // wide at most, as the camera sees it (fieldOfView 30, upright).
        readonly property real tallest: 130
        readonly property real widest: 70
        readonly property real slope: Math.tan(15 * Math.PI / 180)
        HeldBinding {
            object: solid.item
            property: "distance"
            value: Math.max(solid.tallest / 2 / solid.slope, solid.widest / 2 / (solid.slope * Math.max(solid.width, 1) / Math.max(solid.height, 1)))
        }
        HeldBinding {
            object: solid.item
            property: "yaw"
            value: -24 + solid.spin
        }
        HeldBinding {
            object: solid.item
            property: "pitch"
            value: 12
        }
        HeldBinding {
            object: solid.item
            property: "bloom"
            value: demo.watch?.bloom ?? true
        }
        HeldBinding {
            object: solid.item
            property: "dark"
            value: Page.Theme.dark
        }
        HeldBinding {
            object: solid.item
            property: "face"
            value: demo.pictured ? glass : dial
        }
        HeldBinding {
            object: solid.item
            property: "glowLevel"
            value: demo.asleep ? 0.35 : 1
        }
        // A light that drifts round the watch, so a held watch's glass
        // and metal still catch it; it sweeps across and back.
        HeldBinding {
            object: solid.item
            property: "importScene"
            value: drifting
        }

        // Rotate or Hold, the one in force lit, as a pair of toggles. Above
        // the scene, which comes after it.
        Item {
            id: turntable
            z: 1
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: Page.Theme.m
            readonly property Kestrel.Spots spots: Kestrel.spots(children.map((key: Item) => key.implicitWidth), Page.Theme.xs, width)
            width: rotateKey.implicitWidth + Page.Theme.xs + holdKey.implicitWidth
            height: 36
            Accessible.role: Accessible.ToolBar
            Accessible.name: t`The turntable`
            WatchKey {
                id: rotateKey
                spots: turntable.spots
                place: 0
                label: t`Rotate`
                hint: t`Turns the watch round on its turntable`
                toggle: true
                on: solid.wanted
                onPressed: solid.choose("turn")
            }
            WatchKey {
                id: holdKey
                spots: turntable.spots
                place: 1
                label: t`Hold`
                hint: t`Stops the turntable with the watch facing you; a light still drifts round it`
                toggle: true
                on: !solid.wanted
                onPressed: solid.choose("hold")
            }
        }
    }
    Q3.Node {
        id: drifting
        Q3.DirectionalLight {
            eulerRotation.x: -20 + 18 * Math.sin(solid.drift * Math.PI / 260)
            eulerRotation.y: 55 * Math.sin(solid.drift * Math.PI / 180)
            color: Page.Theme.dark ? "#cfe8ff" : "#ffffff"
            brightness: Page.Theme.dark ? 1.1 : 0.8
        }
    }
    // The crown and the side button, as the 3D watch shows them.
    NumberAnimation {
        id: crownTurn
        target: solid.item
        property: "crown"
        to: demo.crownTo
        duration: Page.Theme.enterSmall
        easing.type: Easing.OutCubic
    }
    SequentialAnimation {
        id: push
        NumberAnimation {
            target: solid.item
            property: "press"
            to: 1
            duration: 80
        }
        NumberAnimation {
            target: solid.item
            property: "press"
            to: 0
            duration: 160
            easing.type: Easing.OutCubic
        }
    }
    Text {
        id: caption
        x: solid.x + (solid.width - width) / 2
        y: solid.y + solid.height + Page.Theme.xs
        text: t`Drag to turn it`
        color: Page.Theme.textMuted
        font.family: Page.Theme.sans
        font.size: Page.Theme.captionSize
    }

    // The 3D screen's picture: the watch's time as its Pulse face shows
    // it, dim outlines while it rests, as its always-on face is.
    Canvas {
        id: dial
        width: 454
        height: 454
        visible: false

        readonly property int hours: demo.watch?.hours ?? 10
        readonly property int minutes: demo.watch?.minutes ?? 9
        readonly property int seconds: demo.watch?.seconds ?? 30
        readonly property bool dim: demo.asleep
        // Asleep with Always on off, the screen is dark, as the flat one is.
        readonly property bool off: demo.asleep && !(demo.watch?.alwaysOn ?? true)
        onOffChanged: requestPaint()
        onHoursChanged: requestPaint()
        onMinutesChanged: requestPaint()
        onSecondsChanged: requestPaint()
        onDimChanged: requestPaint()

        onPaint: {
            const ctx = getContext("2d");
            if (!Kestrel.isPen(ctx))
                return;
            const c = width / 2;
            ctx.fillStyle = "#000000";
            ctx.fillRect(0, 0, width, height);
            if (off)
                return;
            const lit = !dim;
            for (let i = 0; i < 60; ++i) {
                const a = i * Math.PI / 30;
                const long = i % 5 === 0;
                ctx.strokeStyle = long ? (lit ? "#e6f1ff" : "#8a9ab0") : (lit ? "#25314a" : "#2a3342");
                ctx.lineWidth = long ? 6 : 3;
                ctx.beginPath();
                ctx.moveTo(c + Math.sin(a) * (c - 18), c - Math.cos(a) * (c - 18));
                ctx.lineTo(c + Math.sin(a) * (c - (long ? 50 : 32)), c - Math.cos(a) * (c - (long ? 50 : 32)));
                ctx.stroke();
            }
            const hand = (turn: number, length: number, width: number, colour: string): void => {
                const a = turn * 2 * Math.PI;
                ctx.strokeStyle = colour;
                ctx.lineWidth = width;
                ctx.lineCap = "round";
                ctx.beginPath();
                ctx.moveTo(c - Math.sin(a) * 20, c + Math.cos(a) * 20);
                ctx.lineTo(c + Math.sin(a) * length, c - Math.cos(a) * length);
                ctx.stroke();
            };
            hand(((hours % 12) + minutes / 60) / 12, c * 0.5, 14, lit ? "#e6f1ff" : "#8a9ab0");
            hand((minutes + seconds / 60) / 60, c * 0.75, 10, lit ? "#19f0ff" : "#8a9ab0");
            if (lit)
                hand(seconds / 60, c * 0.82, 4, "#ff3ddb");
            ctx.fillStyle = lit ? "#ff3ddb" : "#8a9ab0";
            ctx.beginPath();
            ctx.arc(c, c, 10, 0, 2 * Math.PI);
            ctx.fill();
        }
    }

    // A key of the watch's hardware, or a setting, drawn as the site's.
    component WatchKey: Rectangle {
        id: key
        property string label: ""
        property string hint: ""
        property bool on: false
        // Whether it is a toggle, which says `on` as pressed.
        property bool toggle: false
        // Its index among the keys, where its row's spots say it stands.
        property int place: 0
        // The row's spots, which the row gives each of its keys.
        property Kestrel.Spots spots: Kestrel.noSpots
        readonly property Kestrel.Spot spot: spots.at[place] ?? Kestrel.origin
        signal pressed()

        // Where it starts, read from the left; a right-to-left page
        // sets it as far from the right (LayoutMirroring).
        readonly property real startX: spot.x
        x: App.layoutDirection === Direction.RightToLeft ? parent.width - width - startX : startX
        y: spot.y

        implicitWidth: words.implicitWidth + 2 * Page.Theme.s
        implicitHeight: 36
        radius: Page.Theme.radiusSmall
        fill: area.pressed ? Page.Theme.surfacePressed : on ? Page.Theme.surfaceSelected : area.containsMouse ? Page.Theme.surfaceHover : Page.Theme.surfaceRaised
        border.color: activeFocus ? Page.Theme.focusRing : on ? Page.Theme.accent : Page.Theme.border
        border.width: activeFocus ? 2 : 1
        activeFocusOnTab: true
        Accessible.role: Accessible.Button
        Accessible.name: label
        Accessible.description: hint
        Accessible.checkable: toggle
        Accessible.checked: toggle && on
        Accessible.onPressAction: () => key.pressed()
        Keys.onPressed: (event: KeyEvent) => {
            if (event.key === Key.Return || event.key === Key.Enter || event.key === Key.Space) {
                key.pressed();
                event.accepted = true;
            }
        }

        Text {
            id: words
            anchors.centerIn: parent
            text: key.label
            color: Page.Theme.text
            font.family: Page.Theme.sans
            font.size: Page.Theme.captionSize
            font.weight: Font.DemiBold
        }
        PointerArea {
            id: area
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Cursor.PointingHand
            Accessible.ignored: true
            onClicked: key.pressed()
        }
    }
}
