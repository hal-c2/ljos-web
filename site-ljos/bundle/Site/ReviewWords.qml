import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import "logic/review.ts" as Review
import Site

// A framework's words in its entry card: what it is in a line, its
// model, its ecosystem, building the app in it, what it fits and what of
// the spec it does not do, then what its picked entries' own summaries
// say past the charts' numbers. The words come with the rest of the
// review (review-later.json), so the card stands without them first.
Column {
    id: words

    required property Review.Whole review
    required property Review.Family family
    readonly property Review.Words said: Review.wordsOf(words.family)

    spacing: Theme.s

    Column {
        objectName: "reviewProse"
        width: parent.width
        spacing: Theme.s
        Text {
            visible: words.said.blurb !== ""
            width: parent.width
            text: words.said.blurb
            format: Text.PlainText
            color: Theme.text
            font.family: Theme.sans
            font.size: Theme.bodySize
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine
            wrap: Text.Wrap
        }
        Repeater {
            model: Review.partsOf(words.said, { model: t`Its model`, ecosystem: t`Its ecosystem`, building: t`Building the app in it`, fits: t`What it fits` })
            Column {
                id: part
                required property Review.Part modelData
                visible: part.modelData.text !== ""
                width: words.width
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
            visible: words.said.does_not_do.length > 0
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
                    model: words.said.does_not_do
                    Text {
                        required property string modelData
                        width: words.width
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
        model: Review.summariesOf(words.review, words.family)
        Text {
            required property string modelData
            objectName: "reviewSummary"
            width: words.width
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
