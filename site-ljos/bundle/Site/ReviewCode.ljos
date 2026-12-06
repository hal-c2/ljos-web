import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Site
import "../nav.js" as Nav
import "logic/review.ts" as Review

// The same feature of the mail app in the picked entries' own code: a
// tab for each feature, then a tab for each folder of code, held by its
// first picked entry, and that entry's whole path through the feature,
// step by step, each step's heading its title and its file and lines,
// linked to them at the commit the page is built from, and its lines
// coloured as code. The lines are the app's own, cut by the build from
// the file they name (scripts/review-data.mjs); an entry the review's
// repository gives no path through the feature says so.
Column {
    id: code

    required property Review.Whole review
    property bool wide: true
    property Flickable scroller
    // The feature shown, and the entry whose path through it stands.
    property string feature: Review.featureOf(code.review, "").id
    property string entry: ""

    readonly property Review.Feature chosen: Review.featureOf(code.review, code.feature)
    readonly property list<Review.Path> every: Review.pathsThrough(code.review, code.chosen)
    readonly property list<Review.Choice> entries: Review.pathChoices(code.every)
    // The entry's path, or the first where the entry has none here.
    readonly property string shown: Review.pathChosen(code.every, code.entry)
    readonly property list<string> without: Review.withoutOf(code.review, code.chosen)
    readonly property real side: width

    spacing: Theme.m
    Accessible.role: Accessible.Section
    Accessible.name: t`Each entry's code of the feature`

    ReviewTabs {
        width: parent.width
        Accessible.name: t`Feature`
        choices: Review.featureChoices(code.review)
        chosen: code.chosen.id
        onChoose: (id) => code.feature = id
    }
    Text {
        objectName: "reviewFeatureAbout"
        x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
        width: Math.min(parent.width, Theme.measure)
        text: code.chosen.about
        color: Theme.textMuted
        font.family: Theme.sans
        font.size: Theme.bodySize - 1
        lineHeightMode: Text.FixedHeight
        lineHeight: Theme.bodyLine - 2
        wrap: Text.Wrap
    }

    ReviewTabs {
        visible: code.entries.length > 0
        width: parent.width
        Accessible.name: t`Entry`
        choices: code.entries
        chosen: code.shown
        onChoose: (id) => code.entry = id
    }

    Item {
        width: parent.width
        height: childrenRect.height

        Repeater {
            model: code.every
            Loader {
                id: one
                required property Review.Path modelData
                // Read here: inside the CodeBlock, `code` is its own text.
                readonly property Flickable scroller: code.scroller
                width: code.side
                active: code.shown === one.modelData.id
                visible: one.active
                component: Column {
                    objectName: "reviewPath"
                    width: one.width
                    spacing: Theme.xs

                    Text {
                        width: parent.width
                        text: one.modelData.name
                        format: Text.PlainText
                        color: Theme.text
                        font.family: Theme.sans
                        font.size: Theme.bodySize
                        font.weight: Font.DemiBold
                        wrap: Text.Wrap
                        readonly property int headingLevel: 3
                        Accessible.role: Accessible.Heading
                    }
                    // An entry built from another's folder has no path of
                    // its own: it is named here, under the one it shares.
                    Text {
                        objectName: "reviewAlso"
                        visible: one.modelData.also.length > 0
                        width: parent.width
                        text: t`The same code also builds ${one.modelData.also.join(", ")}.`
                        format: Text.PlainText
                        color: Theme.textMuted
                        font.family: Theme.sans
                        font.size: Theme.captionSize
                        lineHeightMode: Text.FixedHeight
                        lineHeight: Theme.captionLine
                        wrap: Text.Wrap
                    }
                    Repeater {
                        model: one.modelData.steps
                        Column {
                            id: step
                            objectName: "reviewStep"
                            required property Review.Step modelData
                            width: one.width
                            spacing: Theme.xxs

                            // Its title, then its file and lines, linked to
                            // them at the commit.
                            Text {
                                objectName: "reviewWhere"
                                width: parent.width
                                format: Text.RichText
                                text: `${Review.stepTitle(step.modelData)} ${Nav.anchor(step.modelData.href, Review.whereOf(step.modelData), true, Theme.link)}`
                                color: Theme.text
                                linkColor: Theme.link
                                font.family: Theme.sans
                                font.size: Theme.captionSize + 1
                                font.weight: Font.DemiBold
                                lineHeightMode: Text.FixedHeight
                                lineHeight: Theme.captionLine + 2
                                wrap: Text.Wrap
                                onLinkActivated: (to) => Nav.go(to)
                                readonly property int headingLevel: 4
                                Accessible.role: Accessible.Heading
                            }
                            Loader {
                                width: parent.width
                                active: step.modelData.rich !== undefined || step.modelData.code !== undefined
                                component: CodeBlock {
                                    width: step.width
                                    wraps: true
                                    scroller: one.scroller
                                    lang: step.modelData.lang
                                    code: Review.codeOf(step.modelData)
                                    rich: step.modelData.rich ?? ""
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    Repeater {
        model: code.without
        Text {
            required property string modelData
            objectName: "reviewWithout"
            width: code.width
            text: t`${modelData} has no ${code.chosen.id} path in excerpts.json.`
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
