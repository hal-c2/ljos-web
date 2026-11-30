pragma Scripts: JavaScript
import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Site
import "logic/place.ts" as Place
import "logic/charts.ts" as Charts
import "charts-live.js" as Live
import "../nav.js" as Nav

// The charts: every series type of Ljos.Charts as a chart whose code
// the page writes from its knobs and compiles in the page
// (charts-live.js), a chart of many points that moves every frame, and
// the bench as ljos-charts measured it. Before the page's script runs,
// each chart stands as its frame and its knobs; on the desktop, where
// nothing is compiled, each says so.
Column {
    id: page

    property bool wide: Place.wideIn(parent)
    property Flickable scroller

    readonly property var built: Charts.builtOf(ChartsBuilt.data)
    // Whether charts can be compiled here, and if not, why.
    property bool runs: false
    property string cannot: t`The chart is drawn once the page's script runs.`

    // The charts waiting to be compiled, one at a time: the first chart
    // of the page is drawn first, and none waits on all the others.
    property var waiting: []
    property bool busy: false

    function add(tile) {
        if (page.waiting.indexOf(tile) < 0)
            page.waiting = page.waiting.concat([tile]);
        page.pump();
    }
    function pump() {
        if (page.busy || page.waiting.length === 0)
            return;
        const next = page.waiting[0];
        page.waiting = page.waiting.slice(1);
        page.busy = true;
        next.run().then(() => {
            page.busy = false;
            page.pump();
        });
    }

    width: parent !== null ? parent.width : 680
    spacing: page.wide ? Theme.xxl : Theme.xl
    topPadding: page.wide ? Theme.xl : Theme.m

    Component.onCompleted: {
        if (!Nav.inBrowser())
            return;
        Live.needsWasm().then((why) => {
            page.cannot = why;
            page.runs = why === "";
        });
    }

    Column {
        width: parent.width
        spacing: Theme.s

        Text {
            width: parent.width
            text: ChartsCopy.title
            color: Theme.text
            font.family: Theme.sans
            font.size: page.wide ? Theme.displaySize : Theme.compactDisplaySize
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: page.wide ? Theme.displayLine : Theme.compactDisplayLine
            wrap: Text.Wrap
            readonly property int headingLevel: 1
            Accessible.role: Accessible.Heading
        }
        Text {
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, Theme.measure)
            text: ChartsCopy.intro
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.subtitleSize - 1
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.subtitleLine - 2
            wrap: Text.Wrap
        }
    }

    Column {
        width: parent.width
        spacing: Theme.m

        Text {
            width: parent.width
            text: ChartsCopy.galleryHeading
            color: Theme.text
            font.family: Theme.sans
            font.size: page.wide ? Theme.headlineSize : Theme.titleSize + 1
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: page.wide ? Theme.headlineLine : Theme.titleLine + 4
            readonly property int headingLevel: 2
            Accessible.role: Accessible.Heading
        }
        Text {
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, Theme.measure)
            text: ChartsCopy.galleryIntro
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.bodySize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine
            wrap: Text.Wrap
        }

        Flow {
            id: gallery
            width: parent.width
            spacing: Theme.l
            // Two charts a row where the page is wide, one where it is not.
            readonly property real tileWidth: page.wide ? Math.floor((width - spacing) / 2) : width

            Repeater {
                model: Charts.kinds
                delegate: ChartTile {
                    required property var modelData
                    width: gallery.tileWidth
                    wide: page.wide
                    key: modelData.id
                    name: modelData.name
                    about: modelData.about
                    knobs: modelData.knobs
                    picked: Charts.startOf(modelData.id)
                    makeCode: (picked) => Charts.codeOf(modelData.id, picked)
                    runs: page.runs
                    cannot: page.runs ? "" : page.cannot
                    queue: page
                    objectName: "chart-" + modelData.id
                    onRunsChanged: if (runs) ask()
                }
            }
        }
    }

    Column {
        width: parent.width
        spacing: Theme.m

        Text {
            width: parent.width
            text: ChartsCopy.manyHeading
            color: Theme.text
            font.family: Theme.sans
            font.size: page.wide ? Theme.headlineSize : Theme.titleSize + 1
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: page.wide ? Theme.headlineLine : Theme.titleLine + 4
            readonly property int headingLevel: 2
            Accessible.role: Accessible.Heading
        }
        Text {
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, Theme.measure)
            text: ChartsCopy.manyIntro
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.bodySize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine
            wrap: Text.Wrap
        }
        ChartTile {
            width: parent.width
            wide: page.wide
            key: "many"
            name: t`Many points`
            about: ""
            knobs: [{ id: "many", label: t`Points`, choices: Charts.MANY }]
            picked: ({ many: Charts.MANY[0].id })
            makeCode: (picked) => Charts.manyCodeOf(picked.many)
            runs: page.runs
            cannot: page.runs ? "" : page.cannot
            queue: page
            counted: true
            scroller: page.scroller
            objectName: "chart-many"
            onRunsChanged: if (runs) ask()
        }
    }

    Column {
        width: parent.width
        spacing: Theme.m

        Text {
            width: parent.width
            text: ChartsCopy.benchHeading
            color: Theme.text
            font.family: Theme.sans
            font.size: page.wide ? Theme.headlineSize : Theme.titleSize + 1
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: page.wide ? Theme.headlineLine : Theme.titleLine + 4
            readonly property int headingLevel: 2
            Accessible.role: Accessible.Heading
        }
        Text {
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, Theme.measure)
            text: ChartsCopy.benchIntro
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.bodySize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine
            wrap: Text.Wrap
        }
        Text {
            width: parent.width
            text: page.built.bench.title
            color: Theme.text
            font.family: Theme.sans
            font.size: Theme.subtitleSize - 1
            font.weight: Font.DemiBold
            readonly property int headingLevel: 3
            Accessible.role: Accessible.Heading
        }
        Repeater {
            model: page.built.bench.said
            Text {
                required property string modelData
                x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
                width: Math.min(parent.width, Theme.measure)
                text: modelData
                color: Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.bodySize - 1
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.bodyLine - 2
                wrap: Text.Wrap
            }
        }
        ChartsBench {
            width: parent.width
            bench: page.built.bench
        }
        Repeater {
            model: [page.built.bench.machine].concat(page.built.bench.caveats)
            Text {
                required property string modelData
                x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
                width: Math.min(parent.width, Theme.measure)
                text: modelData
                color: Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.captionSize
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.captionLine + 2
                wrap: Text.Wrap
            }
        }
        Text {
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, Theme.measure)
            text: ChartsCopy.rerunIntro
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.bodySize - 1
            wrap: Text.Wrap
        }
        Rectangle {
            width: parent.width
            height: rerun.implicitHeight + 2 * Theme.s
            radius: Theme.radiusSmall
            fill: Theme.codeBg
            border.color: Theme.border
            border.width: 1
            clip: true
            Text {
                id: rerun
                x: Theme.s
                y: Theme.s
                width: parent.width - 2 * Theme.s
                text: ChartsCopy.rerun
                color: Theme.codeFg
                font.family: Theme.mono
                font.size: Theme.codeSize - 1
                wrap: Text.WrapAnywhere
            }
        }
        Text {
            width: parent.width
            text: t`Charts of ljos-charts ${Charts.shortSha(page.built.sha)}.`
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.captionSize
        }
    }
}
