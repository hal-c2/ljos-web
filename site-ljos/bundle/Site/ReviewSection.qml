import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Site
import "logic/review.ts" as Review

// One framework of the review in a few words: its name, each of its
// entries' facts (what it is written in, the version measured, where it
// runs, how it was built and what of the spec it does not do), and,
// where they are written, four parts of words: its model, its
// ecosystem, what building the app in it was like and what it fits.
// The words give no number: the charts do.
Column {
    id: section

    required property Review.Whole review
    required property Review.Family family
    property bool wide: true

    readonly property list<Review.Framework> entries: Review.entriesOf(section.review, section.family)

    spacing: Theme.s
    Accessible.role: Accessible.Section
    // Named past the framework alone: the shell names its own region
    // "Ljós", and two landmarks of one name are one too many.
    Accessible.name: t`${section.family.name} in a few words`

    Text {
        width: parent.width
        text: section.family.name
        color: Theme.text
        font.family: Theme.sans
        font.size: section.wide ? Theme.headlineSize - 6 : Theme.headlineSize - 8
        font.weight: Font.Bold
        lineHeightMode: Text.FixedHeight
        lineHeight: section.wide ? Theme.headlineLine - 8 : Theme.headlineLine - 10
        wrap: Text.Wrap
        readonly property int headingLevel: 3
        Accessible.role: Accessible.Heading
    }

    Repeater {
        model: section.entries
        Column {
            id: entry
            objectName: "reviewEntry"
            required property Review.Framework modelData
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(section.width, Theme.measure)
            spacing: Theme.xxs

            Text {
                // An entry's own name, where the framework has more than one.
                visible: section.entries.length > 1
                width: parent.width
                text: entry.modelData.name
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
                text: [entry.modelData.language, entry.modelData.version, entry.modelData.platform].filter((part: string) => part !== "").join(" · ")
                format: Text.PlainText
                color: Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.captionSize + 1
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.captionLine + 2
                wrap: Text.Wrap
            }
            Text {
                width: parent.width
                text: entry.modelData.summary
                format: Text.PlainText
                color: Theme.text
                font.family: Theme.sans
                font.size: Theme.bodySize
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.bodyLine
                wrap: Text.Wrap
            }
            Text {
                visible: entry.modelData.strategy !== ""
                width: parent.width
                text: entry.modelData.strategy
                format: Text.PlainText
                color: Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.bodySize - 1
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.bodyLine - 2
                wrap: Text.Wrap
            }
            Text {
                objectName: "reviewMissing"
                visible: entry.modelData.missing.length > 0
                width: parent.width
                text: t`What of the spec it does not do: ${entry.modelData.missing.join("; ")}.`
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

    // The four parts of words, each under its own heading, where they
    // are written; a framework without them shows none.
    Repeater {
        model: section.family.prose !== undefined ? [
            { id: "model", label: t`Its model`, text: section.family.prose.model },
            { id: "ecosystem", label: t`Its ecosystem`, text: section.family.prose.ecosystem },
            { id: "building", label: t`Building the app in it`, text: section.family.prose.building },
            { id: "fits", label: t`What it fits`, text: section.family.prose.fits }
        ] : []
        Column {
            id: part
            objectName: "reviewProse"
            required property Review.Part modelData
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(section.width, Theme.measure)
            topPadding: Theme.xs
            spacing: Theme.xxs
            Text {
                width: parent.width
                text: part.modelData.label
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
}
