import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Site
import "../nav.js" as Nav
import "logic/review.ts" as Review

// The same messages as each entry drew them, side by side: a message and
// a theme to choose, a grid of every entry's picture of them, each
// captioned with the entry's name and how it draws HTML, and under the
// grid what each entry lists it could not render. The pictures are the
// review's repository's (screenshots/<entry>/<message>-<theme>.png, at
// 1280 by 800), served from its site, fetched only as a reader scrolls
// to them, each linked to the whole picture; an entry with none says
// why.
Column {
    id: rendering

    required property Review.Whole review
    property bool wide: true

    property string shot: Review.firstOf(Review.shotChoices(rendering.review))
    property string theme: Review.firstOf(Review.themeChoices(rendering.review))
    // As many pictures a row as hold 280 pixels each, one on a phone.
    readonly property int columns: Math.max(1, Math.floor((rendering.width + Theme.m) / (280 + Theme.m)))
    readonly property int cell: Math.floor((rendering.width - (rendering.columns - 1) * Theme.m) / rendering.columns)

    spacing: Theme.m

    Column {
        width: parent.width
        spacing: Theme.s
        ReviewChoices {
            width: rendering.width
            name: t`Message`
            choices: Review.shotChoices(rendering.review)
            chosen: rendering.shot
            onChose: (id) => rendering.shot = id
        }
        ReviewChoices {
            width: rendering.width
            name: t`Theme`
            choices: Review.themeChoices(rendering.review)
            chosen: rendering.theme
            onChose: (id) => rendering.theme = id
        }
    }

    Flow {
        objectName: "reviewShots"
        width: parent.width
        spacing: Theme.m
        Accessible.role: Accessible.List
        Accessible.name: t`Each entry's picture`

        Repeater {
            model: rendering.review.frameworks
            Column {
                id: card
                objectName: "reviewShotCard"
                required property Review.Framework modelData
                readonly property string picture: Review.shotOf(rendering.review, card.modelData, rendering.shot, rendering.theme, rendering.cell)
                width: rendering.cell
                spacing: Theme.xxs
                Accessible.role: Accessible.ListItem
                Accessible.name: card.modelData.name

                Rectangle {
                    width: parent.width
                    height: Math.round(parent.width * 800 / 1280)
                    radius: Theme.radiusSmall
                    fill: Theme.surfaceRaised
                    border.color: Theme.border
                    border.width: 1
                    clip: true
                    Text {
                        objectName: "reviewShot"
                        visible: card.picture !== ""
                        width: parent.width
                        height: parent.height
                        format: Text.RichText
                        text: card.picture
                        // The picture is a link to itself at full size,
                        // opened as any other address the page links.
                        onLinkActivated: (to) => Nav.go(to)
                    }
                    Text {
                        objectName: "reviewNoShot"
                        visible: card.picture === ""
                        x: Theme.s
                        width: parent.width - 2 * Theme.s
                        anchors.verticalCenter: parent.verticalCenter
                        align: Text.AlignHCenter
                        text: t`no picture: ${Review.noShotOf(card.modelData, rendering.shot, rendering.theme)}`
                        format: Text.PlainText
                        color: Theme.textMuted
                        font.family: Theme.sans
                        font.size: Theme.captionSize
                        lineHeightMode: Text.FixedHeight
                        lineHeight: Theme.captionLine
                        wrap: Text.Wrap
                    }
                }
                Text {
                    width: parent.width
                    text: card.modelData.name
                    format: Text.PlainText
                    color: Theme.text
                    font.family: Theme.sans
                    font.size: Theme.captionSize + 1
                    font.weight: Font.DemiBold
                    wrap: Text.Wrap
                }
                Text {
                    objectName: "reviewHtmlWay"
                    width: parent.width
                    text: card.modelData.html.way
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
    }

    Text {
        width: parent.width
        text: t`What each could not render`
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
    Column {
        width: parent.width
        spacing: Theme.xs
        Accessible.role: Accessible.List
        Accessible.name: t`What each could not render`
        Repeater {
            model: rendering.review.frameworks
            Text {
                required property Review.Framework modelData
                objectName: "reviewCannot"
                x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
                width: Math.min(parent.width, Theme.measure)
                text: `${modelData.name}: ${Review.cannotOf(modelData)}.`
                format: Text.PlainText
                color: Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.captionSize + 1
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.captionLine + 2
                wrap: Text.Wrap
                Accessible.role: Accessible.ListItem
                Accessible.name: text
            }
        }
    }
}
