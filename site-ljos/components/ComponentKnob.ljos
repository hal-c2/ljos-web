import Ljos.Ui
import Ljos.Core
import Ljos.Layout
import Ljos.Components
import Site
import "logic/components.ts" as Cards

// One knob's control on the components page, drawn with the package's
// own controls: a choice is a Select of its values, a number a Slider in
// its range, a bool a Switch, a text an Input, a colour an Input of its
// hex beside a swatch of it. Named by the knob, as the code names it.
// `value` is what the knob is now; a reader's change is `changed`.
Item {
    id: control

    required property Cards.Knob knob
    property unknown value: undefined
    // What a choice of "" is called: the component's own default.
    property string none: t`default`
    signal changed(value: var)

    readonly property string kind: control.knob.kind
    readonly property list<string> values: Cards.valuesOf(control.knob)

    // What the knob holds can change from elsewhere (Back to the example)
    // while the reader is still in its field, whose text their typing
    // took over from the knob's: the field then reads what it holds.
    onValueChanged: {
        if (control.kind === "text" || control.kind === "color") {
            const now = Cards.fieldTextOf(control.kind, control.value);
            if (Cards.fieldTextOf(control.kind, input.text) !== now)
                input.text = now;
        }
    }

    implicitHeight: choice.visible ? choice.implicitHeight : ranged.visible ? ranged.implicitHeight : toggle.visible ? toggle.implicitHeight : field.implicitHeight
    height: implicitHeight

    Select {
        id: choice
        visible: control.kind === "choice"
        width: control.width
        size: "sm"
        label: control.knob.name
        hint: control.knob.what
        model: control.values.map((value: string) => Cards.choiceName(value, control.none))
        currentIndex: control.values.indexOf(Cards.textOf(control.value))
        onActivated: (index: int) => control.changed(Cards.valueAt(control.knob, index))
    }

    // A slider's label is what a screen reader calls it, and it draws no
    // hint: its name, value and what it is are written over and under it.
    Column {
        id: ranged
        visible: control.kind === "number"
        width: control.width
        spacing: 2

        Text {
            width: parent.width
            // What it is, which may be past the slider's end (a radius of
            // 999 for a pill).
            text: `${control.knob.name}: ${Math.round(Cards.numberOf(control.value) * 100) / 100}`
            color: Look.baseContent
            font.family: Theme.sans
            font.size: Theme.captionSize
            elide: Text.ElideRight
            Accessible.ignored: true
        }
        Slider {
            id: number
            readonly property Cards.Range range: Cards.rangeOf(control.knob, Cards.numberOf(control.value))
            width: parent.width
            size: "sm"
            label: control.knob.name
            hint: control.knob.what
            from: number.range.from
            to: number.range.to
            stepSize: number.range.step
            value: Cards.numberOf(control.value)
            onMoved: control.changed(number.value)
        }
        Text {
            width: parent.width
            visible: control.knob.what.length > 0
            text: control.knob.what
            color: Theme.textMuted
            font.family: Theme.sans
            font.size: Theme.captionSize - 1
            wrap: Text.Wrap
            Accessible.ignored: true
        }
    }

    Switch {
        id: toggle
        visible: control.kind === "bool"
        size: "sm"
        text: control.knob.name
        hint: control.knob.what
        checked: control.value === true
        onToggled: control.changed(toggle.checked)
    }

    Row {
        id: field
        visible: control.kind === "text" || control.kind === "color"
        width: control.width
        spacing: Theme.xs

        Rectangle {
            id: swatch
            visible: control.kind === "color"
            y: input.height - height - (input.hint.length > 0 ? 22 : 0)
            width: 32
            height: 32
            radius: Look.radiusSelector
            fill: control.kind === "color" ? Cards.hexOf(control.value) : "transparent"
            border.color: Look.base300
            border.width: 1
            Accessible.ignored: true
        }
        Input {
            id: input
            width: field.width - (swatch.visible ? swatch.width + field.spacing : 0)
            size: "sm"
            label: control.knob.name
            hint: control.knob.what
            text: Cards.fieldTextOf(control.kind, control.value)
            // A colour is taken once it is one; a text as it is typed.
            onTextChanged: {
                // Text that reads as the knob already does is no change:
                // the reader's own, or what the knob was given.
                if (!input.field.activeFocus || Cards.fieldTextOf(control.kind, input.text) === Cards.fieldTextOf(control.kind, control.value))
                    return;
                if (control.kind === "text" || Cards.isHex(input.text))
                    control.changed(input.text);
            }
        }
    }
}
