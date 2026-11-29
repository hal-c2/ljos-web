import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Ljos.Components
import Site
import "logic/components.ts" as Cards
import "later.js" as Later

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
    property list<var> lookSets: []
    property string singleton: "Look"
    // Each card's live block, by component id, where the build ran it
    // (none on the desktop).
    property var live: null
    property bool wide: false
    property Flickable scroller

    // What the reader set, by knob: [name, code] in the order first set.
    property list<var> sets: []
    readonly property list<Cards.Knob> controls: Cards.controlled(card.modelData)
    readonly property list<Cards.Knob> others: Cards.others(card.modelData)
    readonly property string code: Cards.fileOf(card.modelData, card.sets, card.lookSets, card.singleton, Cards.WIDTH, Cards.HEIGHT)
    // The made sample, once it is: an object, as a popup's is no item.
    readonly property QtObject sample: stage.item

    spacing: Theme.m
    Accessible.role: Accessible.Section
    Accessible.name: card.modelData.name

    onCodeChanged: {
        if (block.isLive)
            block.rewrite(0, card.code);
    }

    // A knob set by its control: on the sample now, and in the code.
    function set(knob: Cards.Knob, value: var): void {
        if (Cards.partOf(knob) !== "")
            card.samples.setPart(card.modelData.id + "/" + knob.name, value);
        else if (card.sample !== null)
            card.sample[knob.name] = value;
        const code = Cards.codeOf(knob, value);
        const at = card.sets.findIndex((one) => one[0] === knob.name);
        const next = card.sets.slice();
        if (at >= 0)
            next[at] = [knob.name, code];
        else
            next.push([knob.name, code]);
        card.sets = next;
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
            height: Math.max(Cards.HEIGHT, stage.item !== null ? stage.item.height + 2 * Theme.l : 0)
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
                sourceComponent: card.samples.of(card.modelData.id)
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
                    required property Cards.Knob modelData
                    width: parent.width
                    knob: modelData
                    // What the made sample has: its default, or what the
                    // example set.
                    // A part's knob has what the reader set, if anything: its
                    // parts can each have their own.
                    value: Cards.partOf(modelData) !== "" ? card.samples.parts[card.modelData.id + "/" + modelData.name] : card.sample !== null ? card.sample[modelData.name] : undefined
                    onChanged: (value) => card.set(modelData, value)
                }
            }
            StageButton {
                visible: card.sets.length > 0
                text: t`Back to the example`
                onPressed: card.reset()
            }
        }
    }

    CodeBlock {
        id: block
        width: parent.width
        scroller: card.scroller
        lang: "qml"
        code: card.live === null ? card.code : ""
        rich: ""
        what: card.modelData.name
        pictured: false
        live: card.live === null ? null : Object.assign({}, card.live, {
            display: card.live.display.map((file) => Object.assign({}, file)),
            // The package's files, fetched once the reader runs or edits
            // the block: the page draws its sample without them.
            given: () => Later.componentFiles().then((module) => module.default)
        })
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
            wrapMode: Text.Wrap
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
