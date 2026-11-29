import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import "logic/review.ts" as Review
import Site

// The rest of the framework review, which its first load leaves out
// (scripts/build.mjs, review-later.json): how much code each is, the same
// feature in every entry's code, each entry's MIME library, the same
// messages as each drew them, and each framework in a few words. ReviewPage fetches it once the
// page has come to life and gives it what came (Site/later.js).
Column {
    id: rest

    // What came later; the review whole is the first load's with it.
    property Review.Later more: Review.notYet()
    readonly property Review.Whole review: Review.wholeOf(Review.reviewOf(ReviewBuilt.data), rest.more)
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
            text: t`No lines of code: a line holds a closing brace in one language and a whole expression in another, and each formatter breaks lines its own way, so the same app is a different number of lines in each. These four count what the formatter and the language's style do not move.`
            color: Theme.text
            font.family: Theme.sans
            font.size: Theme.bodySize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine
            wrap: Text.Wrap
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
                    live: true
                }
            }
        }
    }

    Column {
        width: parent.width
        spacing: Theme.l
        Accessible.role: Accessible.Section
        Accessible.name: t`The same feature in each one's code`

        Text {
            width: parent.width
            text: t`The same feature in each one's code`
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
            text: t`What each entry parses the .eml files with, and what that handled and did not, in the entry's own words.`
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
            text: t`The newsletter before and after Load images, the hostile message and the survey's attachments, in each entry's own window at 1280 by 800. Each picture is captioned with how its entry draws HTML.`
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
            wide: rest.wide
        }
    }

    Column {
        width: parent.width
        spacing: Theme.xxl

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
        Repeater {
            model: rest.review.families
            ReviewSection {
                required property Review.Family modelData
                width: rest.width
                review: rest.review
                family: modelData
                wide: rest.wide
            }
        }
    }
}
