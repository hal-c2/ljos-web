import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Ljos.Components
import Site
import "logic/components.ts" as Cards

// A component's card on the components page: its example, live, drawn
// by the page's look; a control for each knob a reader can set on it;
// the code that makes what the sample shows, which a reader runs and
// edits; what else it takes (its parts, signals, font and icon), each
// with how a using file reaches it; and the table of all its knobs.
// What the card knows of the component is its registry entry alone.
Column {
    id: card

    required property Cards.Card modelData
    required property ComponentSamples samples
    // The look's knobs the page set, as code, for the card's file.
    property list<Cards.Setting> lookSets: []
    property string singleton: "Look"
    // The card's live block, where the build ran it (none on the
    // desktop).
    property unknown live: undefined
    property bool wide: false
    property Flickable scroller

    // What the reader set, by knob: [name, code] in the order first set.
    property list<Cards.Setting> sets: []
    readonly property list<Cards.Knob> controls: Cards.controlled(card.modelData)
    readonly property list<Cards.Knob> others: Cards.others(card.modelData)
    // A popup's or a toaster's file has the button that shows it, as the
    // card's sample does.
    readonly property string code: Cards.fileOf(card.modelData, card.sets, card.lookSets, card.singleton, Cards.WIDTH, Cards.HEIGHT, opener.kind)

    // The page's head draws a card only near the screen (head.html).
    objectName: `componentCard-${card.modelData.id}`
    spacing: Theme.m
    Accessible.role: Accessible.Section
    Accessible.name: card.modelData.name

    onCodeChanged: {
        if (block.isLive)
            block.rewrite(0, card.code);
    }
    // A card made once the reader picked a theme starts from the build's
    // block, in the build's theme: its code is the card's from the start.
    Component.onCompleted: {
        const live = card.live;
        const first = typeof live === "object" && live !== null && "display" in live && Array.isArray(live.display) ? live.display[0] : undefined;
        const built = typeof first === "object" && first !== null && "code" in first ? first.code : undefined;
        if (block.isLive && built !== card.code)
            block.rewrite(0, card.code);
    }

    // A knob set by its control, in the code and on every sample made of
    // the example (its tile's too), through the samples' Bindings.
    function set(knob: Cards.Knob, value: unknown): void {
        card.samples.setPart(card.modelData.id + "/" + knob.name, card.held(knob, value));
        card.sets = Cards.withSetting(card.sets, knob.name, Cards.codeOf(knob, value));
    }

    // A control's value as the sample holds it: a choice of an enum's
    // key is what the key names.
    function held(knob: Cards.Knob, value: unknown): unknown {
        return knob.kind === "choice" ? card.samples.enumOf(Cards.textOf(value)) : value;
    }

    // Back to the example as written.
    function reset(): void {
        card.sets = [];
        card.samples.resetParts(card.modelData.id);
        stage.active = false;
        stage.active = true;
    }

    Column {
        width: parent.width
        spacing: Theme.xxs

        ComponentHeading {
            width: parent.width
            text: card.modelData.name
            wide: card.wide
        }
        Text {
            width: parent.width
            visible: card.modelData.needs.length > 0
            text: t`Draws with ${card.modelData.needs.join(", ")}.`
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.captionSize + 1
            wrap: Text.Wrap
        }
    }

    // The sample and its controls: side by side where there is room,
    // the controls under it on a phone.
    Flow {
        width: parent.width
        spacing: Theme.m
        visible: card.modelData.sampled

        Rectangle {
            objectName: `componentSample-${card.modelData.id}`
            width: card.wide ? Math.floor((card.width - Theme.m) / 2) : card.width
            height: Math.max(Cards.HEIGHT, stage.item !== null ? stage.height + 2 * Theme.l : 0)
            radius: Theme.radius
            fill: Look.base100
            border.color: Theme.border
            border.width: 1
            clip: true
            Accessible.role: Accessible.Grouping
            Accessible.name: t`${card.modelData.name}, live`

            Loader {
                id: stage
                anchors.centerIn: parent
                component: card.samples.of(card.modelData.id)
            }
            // A popup's sample, opened from here as an app opens one.
            ComponentOpener {
                id: opener
                anchors.centerIn: parent
                sample: stage.item
                name: card.modelData.name
            }
        }

        Column {
            width: card.wide ? Math.floor((card.width - Theme.m) / 2) : card.width
            spacing: Theme.s
            Accessible.role: Accessible.Grouping
            Accessible.name: t`Set ${card.modelData.name}`

            Repeater {
                model: card.controls
                ComponentKnob {
                    id: knobbed
                    required property Cards.Knob modelData
                    width: parent.width
                    knob: modelData
                    // What the made sample has: its default, or what the
                    // example set. A part's knob has what the reader set,
                    // if anything: its parts can each have their own.
                    // A choice of an enum's key holds what the key names,
                    // and its control says the key.
                    value: card.samples.wordOf(modelData, Cards.partOf(modelData) !== "" ? Cards.partIn(card.samples.parts, card.modelData.id + "/" + modelData.name) : reach.value)
                    onChanged: (value: unknown) => card.set(knobbed.modelData, value)

                    ComponentReach {
                        id: reach
                        of: stage.item
                        name: knobbed.modelData.name
                    }
                }
            }
            // Always in its place, and pressable once a knob is set: one
            // that came and went moved the code under it as the reader
            // pressed it, and on their first change of a knob.
            StageButton {
                enabled: card.sets.length > 0
                text: t`Back to the example`
                onPressed: card.reset()
            }
        }
    }

    ComponentCode {
        id: block
        width: parent.width
        scroller: card.scroller
        written: card.code
        made: card.live
        what: card.modelData.name
    }

    // What else it takes: not set from here, said with the line of the
    // using file that reaches it.
    Column {
        visible: card.others.length > 0
        width: parent.width
        spacing: Theme.xs

        Text {
            text: t`Also takes`
            color: Theme.text
            font.family: Theme.sans
            font.size: Theme.bodySize
            font.weight: Font.DemiBold
            readonly property int headingLevel: 3
            Accessible.role: Accessible.Heading
        }
        Text {
            width: parent.width
            text: t`Replace a part whole or handle a signal from the file that uses the component; each line shows how.`
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.bodySize
            wrap: Text.Wrap
        }
        Column {
            width: parent.width
            spacing: Theme.xxs
            Accessible.role: Accessible.List
            Repeater {
                model: card.others
                Column {
                    id: other
                    required property Cards.Knob modelData
                    width: parent.width
                    Accessible.role: Accessible.ListItem
                    Accessible.name: `${other.modelData.name}: ${other.modelData.what}`
                    Accessible.description: Cards.usageOf(other.modelData)
                    Text {
                        width: parent.width
                        text: `${other.modelData.name} (${other.modelData.kind}): ${other.modelData.what.replace(/`/g, "")}`
                        color: Theme.text
                        font.family: Theme.sans
                        font.size: Theme.bodySize - 1
                        lineHeightMode: Text.FixedHeight
                        lineHeight: Theme.bodyLine - 2
                        wrap: Text.Wrap
                        Accessible.ignored: true
                    }
                    Text {
                        width: parent.width
                        text: Cards.usageOf(other.modelData)
                        color: Theme.textMuted
                        font.family: Theme.mono
                        font.size: Theme.captionSize
                        wrap: Text.WrapAnywhere
                        Accessible.ignored: true
                    }
                }
            }
        }
    }

    ComponentTable {
        width: parent.width
        card: card.modelData
    }
}
