import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import "../nav.js" as Nav
import "logic/review.ts" as Review
import Site

// The rest of the framework review, which its first load leaves out
// (scripts/build.mjs, review-later.json): how much code each is, the same
// feature in every entry's code, each entry's MIME library, the same
// messages as each drew them, and each framework's words, each its own
// tab; the picked entries' alone. ReviewPage fetches it once the page has
// come to life and gives it what came, and the pick (Site/later.js).
Column {
    id: rest

    // What came later; the review whole is the first load's with it, and
    // the pick shows what of it is picked.
    property Review.Later more: Review.notYet()
    property list<string> picked: Review.reviewOf(ReviewBuilt.data).picked
    readonly property Review.Whole whole: Review.wholeOf(Review.reviewOf(ReviewBuilt.data), rest.more)
    readonly property Review.Whole review: Review.pickedWhole(rest.whole, rest.picked)
    // Where the code's heading stands, for a reader who opened the page
    // at it (ReviewPage.scrollToAnchor).
    readonly property real codeAt: codeSection.y
    // The framework whose words stand, by id.
    property string family: ""
    readonly property string shownFamily: Review.familyChosen(rest.review, rest.family)
    property bool wide: true
    property Flickable scroller
    // The page's reading measure and its headings' size (ReviewPage).
    property real measure: Theme.measure
    property real headingSize: Theme.headlineSize
    property real headingLine: Theme.headlineLine

    spacing: rest.wide ? Theme.xxxl : Theme.xxl

    // How much code each entry is, by measures that compare across
    // languages. Later, not in the first load: its bars, written wide and
    // narrow, would take the review's first load past every page's
    // budget once the charts are drawn. Made once the page is live, its
    // bars ease in.
    Column {
        visible: rest.review.measures.length > 0
        width: parent.width
        spacing: Theme.l
        Accessible.role: Accessible.Section
        Accessible.name: t`How much code each is`

        Text {
            width: parent.width
            text: t`How much code each is`
            color: Theme.text
            font.family: Theme.sans
            font.size: rest.headingSize
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: rest.headingLine
            wrap: Text.Wrap
            readonly property int headingLevel: 2
            Accessible.role: Accessible.Heading
        }
        Text {
            objectName: "reviewLoc"
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, rest.measure)
            text: rest.review.copy.sections.code_measures
            format: Text.PlainText
            color: Theme.text
            font.family: Theme.sans
            font.size: Theme.bodySize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine
            wrap: Text.Wrap
        }
        // The script that counted every measure, named once for them all.
        Column {
            width: parent.width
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
                objectName: "reviewMeasuresScript"
                width: parent.width
                text: Review.MEASURES_COMMAND
                format: Text.PlainText
                color: Theme.codeFg
                font.family: Theme.mono
                font.size: Theme.captionSize
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.captionLine
                wrap: Text.Wrap
            }
        }
        Flow {
            id: measures
            width: parent.width
            spacing: Theme.xl
            readonly property real half: Math.floor((measures.width - Theme.xl) / 2)
            readonly property bool paired: rest.wide && measures.half >= 420
            Repeater {
                model: rest.review.measures
                ReviewChart {
                    required property Review.Measure modelData
                    objectName: "reviewMeasure"
                    width: measures.paired ? measures.half : measures.width
                    review: rest.review
                    metric: Review.measureMetric(rest.review, modelData)
                    timed: false
                    note: Review.sharedOf(rest.review, modelData)
                    drawnPrefix: "reviewMeasure"
                }
            }
        }
    }

    Column {
        id: codeSection
        width: parent.width
        spacing: Theme.l
        Accessible.role: Accessible.Section
        Accessible.name: t`The same feature in each one's code`

        Text {
            width: parent.width
            format: Text.RichText
            text: `<a name="the-code"></a>${Nav.escape(t`The same feature in each one's code`)}`
            color: Theme.text
            font.family: Theme.sans
            font.size: rest.headingSize
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: rest.headingLine
            wrap: Text.Wrap
            readonly property int headingLevel: 2
            Accessible.role: Accessible.Heading
        }
        Text {
            objectName: "reviewCodeAbout"
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, rest.measure)
            text: rest.review.copy.sections.code
            format: Text.PlainText
            color: Theme.text
            font.family: Theme.sans
            font.size: Theme.bodySize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine
            wrap: Text.Wrap
        }
        ReviewCode {
            width: parent.width
            review: rest.review
            wide: rest.wide
            scroller: rest.scroller
        }
    }

    Column {
        width: parent.width
        spacing: Theme.m
        Accessible.role: Accessible.Section
        Accessible.name: t`Reading the mail: MIME`

        Text {
            width: parent.width
            text: t`Reading the mail: MIME`
            color: Theme.text
            font.family: Theme.sans
            font.size: rest.headingSize
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: rest.headingLine
            wrap: Text.Wrap
            readonly property int headingLevel: 2
            Accessible.role: Accessible.Heading
        }
        Text {
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, rest.measure)
            text: rest.review.copy.sections.mime
            format: Text.PlainText
            color: Theme.text
            font.family: Theme.sans
            font.size: Theme.bodySize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine
            wrap: Text.Wrap
        }
        ReviewFacts {
            objectName: "reviewMime"
            width: parent.width
            wide: rest.wide
            name: t`Each entry's MIME handling`
            columns: [t`Entry`, t`Library and version`, t`What it handled and what it did not`]
            shares: [1, 1.6, 4]
            rows: Review.mimeRows(rest.review)
        }
    }

    Column {
        width: parent.width
        spacing: Theme.m
        Accessible.role: Accessible.Section
        Accessible.name: t`The same messages, as each drew them`

        Text {
            width: parent.width
            text: t`The same messages, as each drew them`
            color: Theme.text
            font.family: Theme.sans
            font.size: rest.headingSize
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: rest.headingLine
            wrap: Text.Wrap
            readonly property int headingLevel: 2
            Accessible.role: Accessible.Heading
        }
        Text {
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, rest.measure)
            text: rest.review.copy.sections.renderings
            format: Text.PlainText
            color: Theme.text
            font.family: Theme.sans
            font.size: Theme.bodySize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine
            wrap: Text.Wrap
        }
        ReviewRendering {
            width: parent.width
            review: rest.review
            whole: rest.whole
            wide: rest.wide
        }
    }

    // Each picked framework's words, a tab each: its name linked to its
    // site, what it is in a line, its model, its ecosystem, building the
    // app in it, what it fits and what of the spec it does not do, then
    // what its entries' own summaries say past the charts' numbers.
    Column {
        width: parent.width
        spacing: Theme.m
        Accessible.role: Accessible.Section
        Accessible.name: t`Each framework in a few words`

        Text {
            width: parent.width
            text: t`Each framework in a few words`
            color: Theme.text
            font.family: Theme.sans
            font.size: rest.headingSize
            font.weight: Font.Bold
            lineHeightMode: Text.FixedHeight
            lineHeight: rest.headingLine
            wrap: Text.Wrap
            readonly property int headingLevel: 2
            Accessible.role: Accessible.Heading
        }
        Text {
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, rest.measure)
            text: rest.review.copy.sections.frameworks
            format: Text.PlainText
            color: Theme.text
            font.family: Theme.sans
            font.size: Theme.bodySize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine
            wrap: Text.Wrap
        }
        ReviewTabs {
            width: parent.width
            Accessible.name: t`Framework`
            choices: Review.familyChoices(rest.review)
            chosen: rest.shownFamily
            onChoose: (id) => rest.family = id
        }
        Repeater {
            model: rest.review.families
            Column {
                id: panel
                required property Review.Family modelData
                readonly property Review.Words words: Review.wordsOf(panel.modelData)
                readonly property string site: Review.familySite(rest.whole, panel.modelData.id)
                visible: panel.modelData.id === rest.shownFamily
                x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
                width: Math.min(parent.width, rest.measure)
                spacing: Theme.s
                Accessible.role: Accessible.PropertyPage
                Accessible.name: panel.modelData.name

                Text {
                    width: parent.width
                    format: Text.RichText
                    text: panel.site === "" ? Nav.escape(panel.modelData.name) : Nav.anchor(panel.site, panel.modelData.name, true, Theme.link)
                    color: Theme.text
                    linkColor: Theme.link
                    font.family: Theme.sans
                    font.size: rest.wide ? Theme.headlineSize - 6 : Theme.headlineSize - 8
                    font.weight: Font.Bold
                    lineHeightMode: Text.FixedHeight
                    lineHeight: rest.wide ? Theme.headlineLine - 8 : Theme.headlineLine - 10
                    wrap: Text.Wrap
                    onLinkActivated: (to) => Nav.go(to)
                    readonly property int headingLevel: 3
                    Accessible.role: Accessible.Heading
                }
                Column {
                    objectName: "reviewProse"
                    width: parent.width
                    spacing: Theme.s
                    Text {
                        visible: panel.words.blurb !== ""
                        width: parent.width
                        text: panel.words.blurb
                        format: Text.PlainText
                        color: Theme.text
                        font.family: Theme.sans
                        font.size: Theme.bodySize
                        lineHeightMode: Text.FixedHeight
                        lineHeight: Theme.bodyLine
                        wrap: Text.Wrap
                    }
                    Repeater {
                        model: Review.partsOf(panel.words, { model: t`Its model`, ecosystem: t`Its ecosystem`, building: t`Building the app in it`, fits: t`What it fits` })
                        Column {
                            id: part
                            required property Review.Part modelData
                            visible: part.modelData.text !== ""
                            width: panel.width
                            spacing: Theme.xxs
                            Text {
                                width: parent.width
                                text: part.modelData.label
                                format: Text.PlainText
                                color: Theme.text
                                font.family: Theme.sans
                                font.size: Theme.bodySize
                                font.weight: Font.DemiBold
                                wrap: Text.Wrap
                                readonly property int headingLevel: 4
                                Accessible.role: Accessible.Heading
                            }
                            Text {
                                width: parent.width
                                text: part.modelData.text
                                format: Text.PlainText
                                color: Theme.text
                                font.family: Theme.sans
                                font.size: Theme.bodySize
                                lineHeightMode: Text.FixedHeight
                                lineHeight: Theme.bodyLine
                                wrap: Text.Wrap
                            }
                        }
                    }
                    Column {
                        visible: panel.words.does_not_do.length > 0
                        width: parent.width
                        spacing: Theme.xxs
                        Text {
                            width: parent.width
                            text: t`What of the spec it does not do`
                            color: Theme.text
                            font.family: Theme.sans
                            font.size: Theme.bodySize
                            font.weight: Font.DemiBold
                            wrap: Text.Wrap
                            readonly property int headingLevel: 4
                            Accessible.role: Accessible.Heading
                        }
                        Column {
                            width: parent.width
                            spacing: Theme.xxs
                            Accessible.role: Accessible.List
                            Repeater {
                                model: panel.words.does_not_do
                                Text {
                                    required property string modelData
                                    width: panel.width
                                    text: `• ${modelData}`
                                    format: Text.PlainText
                                    color: Theme.text
                                    font.family: Theme.sans
                                    font.size: Theme.bodySize
                                    lineHeightMode: Text.FixedHeight
                                    lineHeight: Theme.bodyLine
                                    wrap: Text.Wrap
                                    Accessible.role: Accessible.ListItem
                                    Accessible.name: modelData
                                }
                            }
                        }
                    }
                }
                Repeater {
                    model: Review.summariesOf(rest.review, panel.modelData)
                    Text {
                        required property string modelData
                        objectName: "reviewSummary"
                        width: panel.width
                        text: modelData
                        format: Text.PlainText
                        color: Theme.textMuted
                        font.family: Theme.sans
                        font.size: Theme.bodySize - 1
                        lineHeightMode: Text.FixedHeight
                        lineHeight: Theme.bodyLine - 2
                        wrap: Text.Wrap
                    }
                }
            }
        }
    }
}
