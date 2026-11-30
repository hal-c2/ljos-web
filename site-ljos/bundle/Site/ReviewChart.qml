import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Site
import "logic/review.ts" as Review
import "../nav.js" as Nav

// One metric of the framework review as a bar chart: a bar for each
// entry it has a number of in the pass shown, the least first, the
// median as the bar's length, the runs' range across its end and the
// number past it, drawn by Ljos.Charts (ReviewBars) once the page has
// come to life. Under the chart, each group's list of entries and their
// numbers, which a screen reader reads and the page the build writes
// shows until the chart is drawn: the chart itself is not in the page's
// tree. Its unit and which way is better over the bars, the command
// that measured it and how the pass ran under them. An entry whose runs
// failed has no bar: it is named under the chart with the reason the
// results give, and an entry the pass did not measure is said to be not
// measured. An entry a step could not be timed for has no bar either:
// it is named with the reason the results give (aggregate3's
// not_recorded), tagged in the copy's words, and a bar measured during
// the store's load is named with the results' words for it. A group with
// no bar, no failure and no such reason is not drawn, and a chart with
// no group drawn in the pass is not drawn: no words stand in for a
// number not there.
//
// Native and web apps measured differently (a browser's whole process
// tree against an app's own, a first answering frame against a first
// frame shown) are two groups, each on a scale of its own with its own
// how and command, so no bar is read against one it does not compare
// with. A code measure is one group of every entry with one.
Column {
    id: chart

    required property Review.Review review
    required property Review.Metric metric
    // The pass shown, by its id; "" for a code measure, counted once.
    property string pass: ""
    // A metric of the runs, said with how its pass ran; a code measure is
    // not.
    property bool timed: true
    // What the chart says under its bars besides: which entries a code
    // measure's bar stands for.
    property string note: ""
    // What a code measure's drawn chart is named: "reviewMeasureDrawn".
    property string drawnPrefix: "review"
    // A row of a group's list, before its chart is drawn over it.
    readonly property real row: 24
    readonly property real gap: 6

    readonly property bool split: chart.metric.groups.length > 1
    visible: Review.shownIn(chart.review, chart.metric, chart.pass)
    spacing: Theme.xs
    Accessible.role: Accessible.Section
    Accessible.name: chart.metric.label

    Text {
        width: parent.width
        text: chart.metric.label
        color: Theme.text
        font.family: Theme.sans
        font.size: Theme.bodySize
        font.weight: Font.DemiBold
        lineHeightMode: Text.FixedHeight
        lineHeight: Theme.bodyLine
        wrap: Text.Wrap
        readonly property int headingLevel: 3
        Accessible.role: Accessible.Heading
    }
    Text {
        objectName: "reviewUnit"
        width: parent.width
        text: chart.timed ? t`In ${chart.metric.unit}; lower is better.` : t`In ${chart.metric.unit}.`
        color: Theme.textMuted
        font.family: Theme.sans
        font.size: Theme.captionSize
        lineHeightMode: Text.FixedHeight
        lineHeight: Theme.captionLine
        wrap: Text.Wrap
    }
    Text {
        visible: chart.split
        width: parent.width
        text: t`Native and web apps are measured differently here, so each has a scale of its own: compare within a group, not across.`
        color: Theme.textMuted
        font.family: Theme.sans
        font.size: Theme.captionSize
        font.italic: true
        lineHeightMode: Text.FixedHeight
        lineHeight: Theme.captionLine
        wrap: Text.Wrap
    }

    Repeater {
        model: chart.metric.groups
        Column {
            id: group

            required property Review.Group modelData
            readonly property list<Review.Bar> bars: Review.barsIn(chart.review, group.modelData, chart.pass)
            readonly property list<string> failed: Review.failedIn(chart.review, group.modelData, chart.pass)
            readonly property list<string> partly: Review.partlyFailedIn(chart.review, group.modelData, chart.pass)
            readonly property list<string> unrecorded: Review.unrecordedIn(chart.review, group.modelData, chart.pass)
            readonly property list<string> partlyUnrecorded: Review.partlyUnrecordedIn(chart.review, group.modelData, chart.pass)
            readonly property list<string> during: Review.duringIn(chart.review, group.modelData, chart.pass)
            readonly property list<string> causes: Review.causesIn(chart.review, group.modelData, chart.pass)
            readonly property list<string> absent: Review.absentIn(chart.review, group.modelData, chart.pass)
            readonly property Review.Drawn drawn: Review.drawnOf(group.bars)

            visible: Review.standsIn(chart.review, group.modelData, chart.pass)
            width: parent.width
            topPadding: chart.split ? Theme.xs : 0
            spacing: Theme.xs

            Text {
                visible: chart.split
                width: parent.width
                text: group.modelData.kind === "web" ? t`Web apps` : t`Native apps`
                wrap: Text.Wrap
                color: Theme.text
                font.family: Theme.sans
                font.size: Theme.captionSize + 1
                font.weight: Font.DemiBold
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.captionLine
                readonly property int headingLevel: 4
                Accessible.role: Accessible.Heading
            }
            Text {
                visible: group.modelData.how !== ""
                width: parent.width
                text: group.modelData.how
                format: Text.PlainText
                color: Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.captionSize
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.captionLine
                wrap: Text.Wrap
            }

            // The group's entries and their numbers, the least first: what
            // a screen reader reads, and what the page shows until the
            // chart is drawn over it.
            Item {
                visible: group.bars.length > 0
                width: parent.width
                height: list.height

                Column {
                    id: list
                    width: parent.width
                    topPadding: Theme.xs
                    bottomPadding: Theme.xs
                    spacing: chart.gap
                    opacity: bars.drawn ? 0 : 1
                    Accessible.role: Accessible.List
                    Accessible.name: Review.groupName(chart.metric.label, chart.metric.unit, group.modelData.kind)

                    Repeater {
                        model: group.bars
                        Text {
                            required property Review.Bar modelData
                            objectName: "reviewItem"
                            width: list.width
                            // A long name wraps on a narrow window, never cut
                            // short: the chart over the list takes its height.
                            height: Math.max(chart.row, implicitHeight)
                            verticalAlignment: Text.AlignVCenter
                            text: `${modelData.name}: ${Review.tipOf(modelData.value.median, chart.metric.unit)}`
                            format: Text.PlainText
                            color: Theme.text
                            font.family: Theme.sans
                            font.size: Theme.captionSize + 1
                            font.features: { "tnum": 1 }
                            wrap: Text.Wrap
                            Accessible.role: Accessible.ListItem
                            Accessible.name: Review.barName(modelData, chart.metric.unit)
                        }
                    }
                }
                // Ljos.Charts' bars over the list, once the page has come
                // to life: never in the page the build writes.
                ReviewBarsLoader {
                    id: bars
                    anchors.fill: parent
                    active: Nav.inBrowser()
                    onLoaded: {
                        item.prefix = bind(() => chart.drawnPrefix);
                        item.unit = bind(() => chart.metric.unit);
                        item.names = bind(() => group.drawn.names);
                        item.values = bind(() => group.drawn.values);
                        item.lows = bind(() => group.drawn.lows);
                        item.highs = bind(() => group.drawn.highs);
                    }
                }
            }

            // An entry whose runs failed, by name and the reason the
            // results give: not a bar of nothing.
            Repeater {
                model: group.failed
                Text {
                    required property string modelData
                    objectName: "reviewFailed"
                    width: group.width
                    text: t`Failed in this run: ${modelData}`
                    format: Text.PlainText
                    color: Theme.text
                    font.family: Theme.sans
                    font.size: Theme.captionSize
                    lineHeightMode: Text.FixedHeight
                    lineHeight: Theme.captionLine
                    wrap: Text.Wrap
                }
            }
            // An entry some of whose runs failed: its bar stands for the
            // rest, and the failure is said beside it.
            Repeater {
                model: group.partly
                Text {
                    required property string modelData
                    objectName: "reviewPartly"
                    width: group.width
                    text: t`Some runs failed, the bar standing for the rest: ${modelData}`
                    format: Text.PlainText
                    color: Theme.text
                    font.family: Theme.sans
                    font.size: Theme.captionSize
                    lineHeightMode: Text.FixedHeight
                    lineHeight: Theme.captionLine
                    wrap: Text.Wrap
                }
            }
            // An entry a step could not be timed for, by name and the results'
            // reason: no bar.
            Repeater {
                model: group.unrecorded
                Column {
                    required property string modelData
                    width: group.width
                    Text {
                        objectName: "reviewNotRecorded"
                        width: parent.width
                        text: Review.notRecordedLabel(chart.review.copy, modelData)
                        format: Text.PlainText
                        color: Theme.text
                        font.family: Theme.sans
                        font.size: Theme.captionSize
                        font.weight: Font.DemiBold
                        lineHeightMode: Text.FixedHeight
                        lineHeight: Theme.captionLine
                        wrap: Text.Wrap
                    }
                    Text {
                        objectName: "reviewUnrecorded"
                        width: parent.width
                        text: modelData
                        format: Text.PlainText
                        color: Theme.text
                        font.family: Theme.sans
                        font.size: Theme.captionSize
                        lineHeightMode: Text.FixedHeight
                        lineHeight: Theme.captionLine
                        wrap: Text.Wrap
                    }
                }
            }
            // An entry some of whose runs could not be timed: its bar stands
            // for the rest, how many could not and why beside it.
            Repeater {
                model: group.partlyUnrecorded
                Text {
                    required property string modelData
                    objectName: "reviewPartlyUnrecorded"
                    width: group.width
                    text: modelData
                    format: Text.PlainText
                    color: Theme.text
                    font.family: Theme.sans
                    font.size: Theme.captionSize
                    lineHeightMode: Text.FixedHeight
                    lineHeight: Theme.captionLine
                    wrap: Text.Wrap
                }
            }
            // A bar measured during the store's load, in the results' words.
            Repeater {
                model: group.during
                Text {
                    required property string modelData
                    objectName: "reviewDuring"
                    width: group.width
                    text: modelData
                    format: Text.PlainText
                    color: Theme.textMuted
                    font.family: Theme.sans
                    font.size: Theme.captionSize
                    lineHeightMode: Text.FixedHeight
                    lineHeight: Theme.captionLine
                    wrap: Text.Wrap
                }
            }
            // The cause the review's notes give for a bar, quoted.
            Repeater {
                model: group.causes
                Text {
                    required property string modelData
                    objectName: "reviewCause"
                    width: group.width
                    text: modelData
                    format: Text.PlainText
                    color: Theme.text
                    font.family: Theme.sans
                    font.size: Theme.captionSize
                    lineHeightMode: Text.FixedHeight
                    lineHeight: Theme.captionLine
                    wrap: Text.Wrap
                }
            }
            Text {
                objectName: "reviewAbsent"
                visible: group.absent.length > 0
                width: parent.width
                text: t`Not measured in this run: ${group.absent.join(", ")}.`
                color: Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.captionSize
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.captionLine
                wrap: Text.Wrap
            }

            Text {
                width: parent.width
                text: t`Measured with`
                color: Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.captionSize
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.captionLine
                wrap: Text.Wrap
            }
            Text {
                width: parent.width
                text: group.modelData.command
                format: Text.PlainText
                color: Theme.codeFg
                font.family: Theme.mono
                font.size: Theme.captionSize
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.captionLine
                // Between words first, so a command stays one search
                // away; a path wider than the window still breaks.
                wrap: Text.Wrap
            }
            // How the pass ran this kind of app: what drew, what every app
            // shared, the machine, the runs and the load.
            Text {
                objectName: "reviewConditions"
                visible: chart.timed
                width: parent.width
                // Between words; inside a path just after a "/" that comes
                // before a letter, where the runtime breaks. No break
                // character is added, so a copy is the command as it runs.
                text: chart.timed ? Review.conditions(chart.review, chart.pass, group.modelData.kind) : ""
                format: Text.PlainText
                color: Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.captionSize
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.captionLine
                wrap: Text.Wrap
            }
        }
    }

    // Under the cold open, in the pass Ljós's bar is in: why its load
    // is last, in the copy's words.
    Text {
        objectName: "reviewLjosLoad"
        visible: Review.ljosLoadIn(chart.review, chart.metric, chart.pass)
        width: parent.width
        text: chart.review.copy.ljos_load
        format: Text.PlainText
        color: Theme.text
        font.family: Theme.sans
        font.size: Theme.captionSize
        lineHeightMode: Text.FixedHeight
        lineHeight: Theme.captionLine
        wrap: Text.Wrap
    }
    Text {
        visible: chart.note !== ""
        width: parent.width
        text: chart.note
        format: Text.PlainText
        color: Theme.textMuted
        font.family: Theme.sans
        font.size: Theme.captionSize
        lineHeightMode: Text.FixedHeight
        lineHeight: Theme.captionLine
        wrap: Text.Wrap
    }
}
