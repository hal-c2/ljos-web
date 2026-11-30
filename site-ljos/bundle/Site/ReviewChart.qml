import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Site
import "logic/review.ts" as Review

// One metric of the framework review as a bar chart: a bar for each
// entry it has a number of in the pass shown, the least first, the
// median as the bar's length, the spread of the runs as a whisker across
// its end and the number at its tip. One measure on one axis, in the
// accent alone, as each bar names its entry; its unit and which way is
// better over the bars, the command that measured it and how the pass
// ran under them. An entry whose runs failed has no bar: it is named
// under the chart with the reason the results give, and an entry the
// pass did not measure is said to be not measured. An entry a step could
// not be timed for has no bar either: it is named with the reason the
// results give (aggregate3's not_recorded), and a bar measured during the
// store's load is named with the results' words for it. A group with no
// bar, no failure and no such reason is not drawn, and a chart with no
// group drawn in the pass is not drawn: no words stand in for a number
// not there.
//
// Native and web apps measured differently (a browser's whole process
// tree against an app's own, a first answering frame against a first
// frame shown) are two groups, each on a scale of its own with its own
// how and command, so no bar is read against one it does not compare
// with. A code measure is one group of every entry with one.
//
// The bars of a group are made anew when the pass changes: they grow to
// their length as they fade in, or with reduced motion only fade in (an
// animation of Ljós's API puts what grows at its end at once and fades
// what fades). The bars there as the page comes to life stand where the
// build drew them.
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
    // The page is running in a browser: a bar made from here on eases
    // in. False as the page is built and while it is taken over.
    property bool live: false
    // After this frame, for a bar: Ljós on the desktop (at the pinned
    // commit) has no `later` inside a delegate, only in the file's root.
    function soon(then: () => void): void {
        later(then);
    }

    readonly property bool split: chart.metric.groups.length > 1
    visible: Review.shownIn(chart.review, chart.metric, chart.pass)
    spacing: Theme.xs
    Accessible.role: Accessible.Section
    Accessible.name: chart.metric.label

    // The names' column: as wide as the longest name, so every name
    // stands whole and the column stays put from pass to pass, but no
    // more than two fifths of the chart; a name longer than that goes on
    // to a second line. Then the room after the longest bar for its
    // number.
    FontMetrics {
        id: nameMetrics
        font.family: Theme.sans
        font.size: Theme.captionSize + 1
    }
    readonly property real names: {
        // A call is not followed: the height is, and changes with the
        // font once it arrives.
        void nameMetrics.height;
        let widest = 0;
        for (const name of Review.allNames(chart.review)) {
            const width = nameMetrics.advanceWidth(name);
            if (typeof width === "number")
                widest = Math.max(widest, width);
        }
        return Math.min(Math.ceil(widest) + Theme.s, Math.max(84, Math.floor(chart.width * 0.4)));
    }
    readonly property real tip: 92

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
            readonly property real reach: Review.reach(group.bars)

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

            Column {
                visible: group.bars.length > 0
                width: parent.width
                topPadding: Theme.xs
                bottomPadding: Theme.xs
                spacing: 6
                Accessible.role: Accessible.List
                Accessible.name: Review.groupName(chart.metric.label, chart.metric.unit, group.modelData.kind)

                Repeater {
                    model: group.bars
                    Item {
                        id: item
                        objectName: "reviewItem"

                        required property Review.Bar modelData
                        readonly property Review.Value value: item.modelData.value
                        readonly property real track: Math.max(0, width - chart.names - chart.tip)
                        // How far it has grown and faded in: 1 for a bar there from
                        // the start; a bar made later starts at 0 and eases to 1.
                        property real grow: 1
                        property real seen: 1
                        property bool easing: false
                        // Where a value falls along the track, to the half
                        // pixel: no finer is drawn, and the first load's page
                        // carries every one of these numbers.
                        function at(v: real): real {
                            return Math.round(item.track * v / group.reach * item.grow * 2) / 2;
                        }

                        width: parent.width
                        height: Math.max(24, label.height)
                        opacity: item.seen
                        Accessible.role: Accessible.ListItem
                        Accessible.name: Review.barName(item.modelData, chart.metric.unit)

                        Component.onCompleted: {
                            if (!chart.live)
                                return;
                            // With less motion it stands at its length from its
                            // first frame and only fades in.
                            if (!Theme.calm)
                                item.grow = 0;
                            item.seen = 0;
                            chart.soon(() => {
                                item.easing = true;
                                item.grow = 1;
                                item.seen = 1;
                            });
                        }
                        Behavior on grow {
                            enabled: item.easing
                            NumberAnimation {
                                duration: Theme.enterSection
                                easing.type: Easing.OutQuart
                            }
                        }
                        // On opacity itself: with reduced motion only a fade of
                        // opacity still runs.
                        Behavior on opacity {
                            enabled: item.easing
                            NumberAnimation {
                                duration: Theme.enterPanel
                                easing.type: Easing.OutCubic
                            }
                        }

                        // Whole, never elided: on a second line where the
                        // column is narrower than the name.
                        Text {
                            id: label
                            width: chart.names - Theme.s
                            anchors.verticalCenter: parent.verticalCenter
                            text: item.modelData.name
                            format: Text.PlainText
                            color: Theme.text
                            font.family: Theme.sans
                            font.size: Theme.captionSize + 1
                            wrap: Text.Wrap
                            Accessible.ignored: true
                        }
                        // The baseline every bar starts from.
                        Rectangle {
                            x: chart.names
                            width: 1
                            height: parent.height
                            fill: Theme.border
                        }
                        // The bar: rounded at its data end only, square on the
                        // baseline.
                        Rectangle {
                            id: bar
                            objectName: "reviewBar"
                            x: chart.names
                            anchors.verticalCenter: parent.verticalCenter
                            width: Math.max(2, item.at(item.value.median))
                            height: 16
                            radius: 4
                            fill: Theme.accent
                            Rectangle {
                                width: Math.min(4, parent.width)
                                height: parent.height
                                fill: Theme.accent
                            }
                        }
                        // The spread of the runs: a whisker from the least to the
                        // most, at the bar's end.
                        Rectangle {
                            objectName: "reviewSpread"
                            visible: item.value.max > item.value.min
                            x: chart.names + item.at(item.value.min)
                            anchors.verticalCenter: parent.verticalCenter
                            width: Math.max(1, item.at(item.value.max) - item.at(item.value.min))
                            height: 2
                            fill: Theme.text
                            opacity: 0.6
                        }
                        Text {
                            objectName: "reviewNumber"
                            x: chart.names + item.at(item.value.max) + Theme.xs
                            anchors.verticalCenter: parent.verticalCenter
                            text: Review.tipOf(item.value.median, chart.metric.unit)
                            color: Theme.text
                            font.family: Theme.sans
                            font.size: Theme.captionSize
                            font.features: { "tnum": 1 }
                            Accessible.ignored: true
                        }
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
                Text {
                    required property string modelData
                    objectName: "reviewUnrecorded"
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
