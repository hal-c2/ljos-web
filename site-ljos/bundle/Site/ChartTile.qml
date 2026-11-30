pragma Scripts: JavaScript
import Ljos.Core
import Ljos.Ui
import Ljos.Layout
import Site
import "charts-live.js" as Live
import "logic/charts.ts" as Charts

// One chart of the charts page: its code, written by its knobs
// (logic/charts.ts), compiled in the page and drawn by Ljos.Charts. The
// reader turns a knob and the chart is written again and run; or edits
// its code, which is run as they type and when they press Run. While the
// code is the reader's, the knobs wait: Reset gives the chart back to
// them. The data knob moves the running chart to its other numbers, so
// the chart eases from the ones it showed. A chart that keeps moving
// (its code says `playing`) moves only while it is on the screen, and
// the reader can pause it.
Panel {
    id: tile

    // The chart's name, what it shows, its knobs and its code from them.
    property string key: ""
    property string name: ""
    property string about: ""
    property var knobs: []
    property var makeCode: null
    property var picked: ({})
    // What the page lets it do: compile (`runs`), or say why not.
    property bool runs: false
    property string cannot: ""
    property bool wide: true
    // The queue the page compiles its charts in, one at a time.
    property var queue: null
    // Shows the chart's frames a second (`fps` of its code) under it.
    property bool counted: false
    // The view the page scrolls in: a moving chart stops outside it.
    property Flickable scroller: null
    // The reader paused it: it stays paused, run again or not, until
    // they press Play.
    property bool paused: false
    // The running chart keeps moving where its code says `playing`.
    readonly property bool moves: tile.drawn && "playing" in chart.item

    // Where its frame stands in the scroller's view. A mapping reads no
    // property, so the binding names what moves it: the scroll, and the
    // page's height, which changes when anything above it grows or folds.
    function offset(contentHeight) {
        return frame.mapToItem(tile.scroller.contentItem, 0, 0).y;
    }
    readonly property real viewTop: tile.scroller ? tile.offset(tile.scroller.contentHeight) - tile.scroller.contentY : 0
    readonly property bool onScreen: !tile.scroller || (tile.viewTop < tile.scroller.height && tile.viewTop + frame.height > 0)

    // The code as the knobs write it, and the reader's, if they changed it.
    readonly property string written: tile.makeCode ? tile.makeCode(tile.picked) : ""
    property string edit: ""
    readonly property bool edited: edit !== "" && edit !== written
    readonly property string code: edited ? edit : written
    property bool editing: false
    property var made: null
    property string said: ""
    property var marks: []
    property bool compiling: false
    // The chart has been made once: what Run does is run it again.
    readonly property bool drawn: chart.status === Loader.Ready && chart.item !== null
    // The text last given to the editor, so the editor saying it back is
    // not taken for an edit.
    property string own: ""

    padding: tile.wide ? Theme.l : Theme.m

    Accessible.role: Accessible.Section
    Accessible.name: t`${tile.name} chart`

    function run() {
        if (!tile.runs)
            return Promise.resolve();
        const asked = tile.code;
        tile.compiling = true;
        return Live.compile(tile.key, asked).then((made) => {
            tile.compiling = false;
            if (asked !== tile.code)
                return;
            tile.said = "";
            tile.marks = [];
            tile.made = made;
        }, (error) => {
            tile.compiling = false;
            if (asked !== tile.code)
                return;
            tile.said = error.message;
            tile.marks = error.diagnostics || [];
        });
    }
    function ask() {
        if (tile.queue)
            tile.queue.add(tile);
        else
            tile.run();
    }
    function turn(knob, to) {
        if (tile.edited)
            return;
        tile.picked = Charts.withKnob(tile.picked, knob, to);
        tile.show(tile.written);
        if (Charts.remakes(knob)) {
            tile.ask();
        } else if (chart.item && "dataSet" in chart.item) {
            chart.item.dataSet = Number(to);
        }
    }
    function show(text) {
        tile.own = text;
        const field = editorPane.item ? editorPane.item.field : null;
        if (field)
            field.text = text;
    }
    function typed(text) {
        if (text === tile.own)
            return;
        // The editor says its first text back as it is made: the chart
        // runs again only for code that is not the code it runs.
        const was = tile.code;
        tile.own = text;
        tile.edit = text === tile.written ? "" : text;
        if (tile.code !== was)
            debounce.restart();
    }
    function reset() {
        debounce.stop();
        tile.edit = "";
        tile.show(tile.written);
        tile.ask();
    }
    // The running chart follows the page's scheme where its code says
    // `dark`, and the page's motion where it says `reducedMotion`: the
    // page's toggles are the reader's, and a chart that read only the
    // browser's would not follow them.
    function hand(item) {
        if ("dark" in item)
            item.dark = bind(() => Theme.dark);
        if ("reducedMotion" in item)
            item.reducedMotion = bind(() => Theme.calm);
        // Nothing ticks for a chart no one sees or one the reader stopped.
        if ("playing" in item)
            item.playing = bind(() => !tile.paused && tile.onScreen);
    }

    Component.onCompleted: tile.show(tile.written)

    Timer {
        id: debounce
        interval: 600
        onTriggered: tile.ask()
    }

    Column {
        width: tile.innerWidth
        spacing: Theme.s

        Text {
            width: parent.width
            text: tile.name
            color: Theme.text
            font.family: Theme.sans
            font.size: Theme.titleSize - 1
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.titleLine
            readonly property int headingLevel: 3
            Accessible.role: Accessible.Heading
        }
        Text {
            width: parent.width
            text: tile.about
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.bodySize - 1
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine - 2
            wrap: Text.Wrap
        }

        Rectangle {
            id: frame
            width: parent.width
            height: Math.round(width * (tile.wide ? 0.56 : 0.7))
            radius: Theme.radiusSmall
            // The chart draws no background of its own: under a theme the
            // code names, the frame is that theme's.
            fill: tile.picked.theme === "light" ? "#ffffff" : tile.picked.theme === "dark" ? "#100c2a" : Theme.canvas
            border.color: Theme.border
            border.width: 1
            clip: true
            objectName: tile.drawn ? "chartDrawn" : "chartWaiting"
            Accessible.role: Accessible.Graphic
            Accessible.name: tile.drawn ? t`${tile.name} chart, drawn` : t`${tile.name} chart, not drawn yet`

            Loader {
                id: chart
                anchors.fill: parent
                anchors.margins: 1
                source: tile.made
                onLoaded: tile.hand(item)
            }
            Text {
                visible: !tile.drawn
                anchors.centerIn: parent
                width: parent.width - 2 * Theme.m
                horizontalAlignment: Text.AlignHCenter
                text: tile.cannot !== "" ? tile.cannot : tile.said !== "" ? t`The code did not compile: what it said is below.` : t`Drawing the chart…`
                color: Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.captionSize
                wrap: Text.Wrap
            }
        }

        Text {
            visible: tile.counted
            text: tile.moves && tile.paused ? t`Paused` : chart.item && "fps" in chart.item ? t`${chart.item.fps} frames a second` : " "
            color: Theme.textMuted
            font.family: Theme.mono
            font.size: Theme.captionSize
            objectName: "chartFps"
        }

        Column {
            width: parent.width
            spacing: Theme.xxs
            Repeater {
                model: tile.knobs
                delegate: ChartKnob {
                    required property var modelData
                    width: parent.width
                    model: modelData
                    value: tile.picked[modelData.id] ?? ""
                    enabled: !tile.edited
                    onPicked: (to) => tile.turn(modelData.id, to)
                }
            }
            Text {
                visible: tile.edited
                width: parent.width
                text: t`The code is yours now: Reset gives the chart back to its knobs.`
                color: Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.captionSize
                wrap: Text.Wrap
            }
        }

        Flow {
            width: parent.width
            spacing: Theme.xs
            StageButton {
                text: t`Run`
                label: t`Run the ${tile.name} chart`
                primary: true
                enabled: tile.runs
                busy: tile.compiling
                onPressed: tile.run()
            }
            // One button whose name says what a press does: a screen
            // reader hears "Pause the Many points chart", then "Play".
            StageButton {
                visible: tile.moves
                text: tile.paused ? t`Play` : t`Pause`
                label: tile.paused ? t`Play the ${tile.name} chart` : t`Pause the ${tile.name} chart`
                onPressed: tile.paused = !tile.paused
            }
            StageButton {
                text: t`Edit`
                label: t`Edit the ${tile.name} chart's code`
                checkable: true
                checked: tile.editing
                onPressed: tile.editing = !tile.editing
            }
            StageButton {
                visible: tile.edited
                text: t`Reset`
                label: t`Reset the ${tile.name} chart's code`
                onPressed: tile.reset()
            }
            Rectangle {
                visible: tile.edited
                width: badge.implicitWidth + 2 * Theme.xs
                height: badge.implicitHeight + Theme.xxs
                radius: Theme.radiusSmall
                fill: Theme.surfaceSelected
                Text {
                    id: badge
                    anchors.centerIn: parent
                    text: t`Edited`
                    color: Theme.text
                    font.family: Theme.sans
                    font.size: Theme.captionSize
                }
            }
        }

        // The editor is made when it is opened: eighteen editors' code,
        // wide and narrow, is most of what the page would weigh before
        // anyone asks to see it.
        Loader {
            id: editorPane
            width: parent.width
            active: tile.editing
            visible: active
            component: Component {
                Rectangle {
                    readonly property Item field: editor
                    width: editorPane.width
                    height: tile.wide ? 360 : 300
                    fill: Theme.codeBg
                    border.color: editor.activeFocus ? Theme.focusRing : Theme.border
                    border.width: editor.activeFocus ? 2 : 1

                    Flickable {
                        id: editorScroll
                        anchors.fill: parent
                        anchors.margins: Theme.s
                        contentWidth: editor.width
                        contentHeight: editor.height
                        clip: true

                        CodeEditor {
                            id: editor
                            width: Math.max(editorScroll.width, implicitWidth)
                            code: tile.own
                            lang: "qml"
                            label: t`Edit the ${tile.name} chart's code`
                            errors: told
                            diagnostics: tile.marks
                            onTextChanged: tile.typed(text)
                        }
                    }
                }
            }
        }
        Text {
            id: told
            visible: tile.said !== ""
            width: parent.width
            text: tile.said
            color: Theme.danger
            font.family: Theme.mono
            font.size: Theme.captionSize
            wrap: Text.Wrap
        }
    }
}
