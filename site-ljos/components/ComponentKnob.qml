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
    property var value: undefined
    // What a choice of "" is called: the component's own default.
    property string none: t`default`
    signal changed(value: var)

    readonly property string kind: control.knob.kind

    implicitHeight: choice.visible ? choice.implicitHeight : number.visible ? number.implicitHeight : toggle.visible ? toggle.implicitHeight : field.implicitHeight
    height: implicitHeight

    Select {
        id: choice
        visible: control.kind === "choice"
        width: control.width
        size: "sm"
        label: control.knob.name
        hint: control.knob.what
        model: visible ? (control.knob.values ?? []).map((value: string) => Cards.choiceName(value, control.none)) : []
        currentIndex: visible ? (control.knob.values ?? []).indexOf(String(control.value ?? "")) : -1
        onActivated: (index: int) => control.changed((control.knob.values ?? [])[index])
    }

    Slider {
        id: number
        readonly property list<real> range: Cards.rangeOf(control.knob, Number(control.value ?? 0))
        visible: control.kind === "number"
        width: control.width
        size: "sm"
        label: control.knob.name
        hint: control.knob.what
        from: number.range[0]
        to: number.range[1]
        stepSize: number.range[2]
        value: Number(control.value ?? 0)
        onMoved: control.changed(number.value)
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
            text: control.kind === "color" ? Cards.hexOf(control.value) : String(control.value ?? "")
            // A colour is taken once it is one; a text as it is typed.
            onTextChanged: {
                if (!input.field.activeFocus)
                    return;
                if (control.kind === "text")
                    control.changed(input.text);
                else if (/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(input.text))
                    control.changed(input.text);
            }
        }
    }
}
