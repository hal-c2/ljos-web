import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import "logic/place.ts" as Place
import "logic/components.ts" as Cards
import Site

// The components page: every component of the package Ljos.Components,
// read from its registry, which the build writes from the commit
// site-ljos/ljos-components.sha pins. The page as written is its words,
// the components by name (ComponentsIndex) and a heading for each card;
// the look's panel and the live cards are a module of their own
// (ComponentsDeck), fetched once the page runs, so its first load holds
// neither Ljos.Components nor its catalogue. The page names no
// component itself.
Column {
    id: page

    property bool wide: Place.wideIn(parent)
    property Flickable scroller

    readonly property Cards.Index index: Cards.indexOf(ComponentsListed.data)

    width: parent !== null ? parent.width : 680
    spacing: page.wide ? Theme.xxxl : Theme.xxl
    topPadding: page.wide ? Theme.xl : Theme.m

    Column {
        width: parent.width
        spacing: Theme.s

        Text {
            width: parent.width
            text: t`Components`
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
        Repeater {
            model: [
                t`Ljos.Components is one QML module for native Ljós apps and the web. Adjust any component through its knobs from the file that uses it. Every component below runs live: press one to open its card, change a control, and the component and its QML code update at once.`,
                t`The theme switch moves every component on the page between Ljós's own look and 35 themes, in light and dark. You can also run or edit any card's code in the page: a change that does not compile leaves the last working version running.`
            ]
            // A phone's first screen keeps room for the running components:
            // the second paragraph's theme and code are said again where
            // they are, over the gallery and in each card.
            Text {
                required property string modelData
                required property int index
                visible: page.wide || index === 0
                x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
                width: Math.min(parent.width, Theme.measure)
                text: modelData
                color: Theme.textMuted
                font.family: Theme.sans
                font.size: Theme.bodySize
                lineHeightMode: Text.FixedHeight
                lineHeight: Theme.bodyLine
                wrap: Text.Wrap
            }
        }
        Text {
            width: Math.min(parent.width, Theme.measure)
            text: t`From ljos-components at ${page.index.pin.slice(0, 7)}.`
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.captionSize
            wrap: Text.Wrap
        }
    }

    // Every component in the package, by name, until the deck's gallery
    // shows each of them running in its place.
    Column {
        visible: deck.item === null
        width: parent.width
        spacing: Theme.s

        ComponentHeading {
            width: parent.width
            text: t`Every component`
            wide: page.wide
        }
        Text {
            x: App.layoutDirection === Direction.RightToLeft ? parent.width - width : 0
            width: Math.min(parent.width, Theme.measure)
            text: t`${page.index.components.length} components in the registry, listed by name with the types each gives. Those with an example also have a live card below.`
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.bodySize - 1
            lineHeightMode: Text.FixedHeight
            lineHeight: Theme.bodyLine - 2
            wrap: Text.Wrap
        }
        Flow {
            width: parent.width
            spacing: Theme.xs
            Accessible.role: Accessible.List
            Accessible.name: t`Every component`
            Repeater {
                model: page.index.components
                Rectangle {
                    id: chip
                    required property Cards.Entry modelData
                    width: chipText.implicitWidth + 2 * Theme.s
                    height: chipText.implicitHeight + Theme.xs
                    radius: Theme.radiusSmall
                    fill: chip.modelData.card ? Theme.surfaceSelected : Theme.surface
                    border.color: Theme.border
                    border.width: 1
                    Accessible.role: Accessible.ListItem
                    Accessible.name: chip.modelData.types.length > 0 ? `${chip.modelData.name}: ${chip.modelData.types.join(", ")}` : chip.modelData.name
                    Text {
                        id: chipText
                        anchors.centerIn: parent
                        text: chip.modelData.name
                        color: Theme.text
                        font.family: Theme.sans
                        font.size: Theme.captionSize + 1
                        Accessible.ignored: true
                    }
                }
            }
        }
    }

    // The look's panel and the cards, once their module is here; until
    // then each card is its heading.
    ComponentsLater {
        id: deck
        width: page.width
        onLoaded: {
            item.width = bind(() => page.width);
            item.wide = bind(() => page.wide);
            item.scroller = bind(() => page.scroller);
        }
    }
    Column {
        visible: deck.item === null
        width: page.width
        spacing: page.wide ? Theme.xxxl : Theme.xxl

        // A deck that did not come (the network dropped) says so, and
        // is asked for again from here.
        Column {
            visible: deck.status === Loader.Error
            width: parent.width
            spacing: Theme.s
            Text {
                width: Math.min(parent.width, Theme.measure)
                text: t`The live components did not load. Try again, or reload the page.`
                color: Theme.danger
                font.family: Theme.sans
                font.size: Theme.bodySize
                wrap: Text.Wrap
                Accessible.role: Accessible.AlertMessage
            }
            StageButton {
                text: t`Try again`
                onPressed: {
                    deck.active = false;
                    deck.active = true;
                }
            }
        }

        ComponentWaiting {
            width: parent.width
            name: t`Look`
            wide: page.wide
        }
        Repeater {
            model: page.index.components.filter((one: Cards.Entry) => one.card)
            ComponentWaiting {
                required property Cards.Entry modelData
                width: parent.width
                name: modelData.name
                wide: page.wide
            }
        }
    }
}
