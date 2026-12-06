pragma Scripts: JavaScript
import Ljos.Ui
import Ljos.Layout
import Site

// One knob of a chart (logic/charts.ts Knob): its name, then a chip for
// each of its choices, the one the chart is on pressed. A screen reader
// hears the row as a group named for the knob and each chip as a toggle.
Row {
    id: knob

    property var model: null
    property string value: ""
    signal picked(string to)

    spacing: Theme.xs
    Accessible.role: Accessible.Grouping
    Accessible.name: knob.model ? knob.model.label : ""

    Text {
        Layout.alignment: Align.VCenter
        width: 72
        text: knob.model ? knob.model.label : ""
        color: Theme.textMuted
        font.family: Theme.sans
        font.size: Theme.captionSize
        Accessible.ignored: true
    }
    Flow {
        width: knob.width - 72 - knob.spacing
        spacing: Theme.xxs
        Repeater {
            model: knob.model ? knob.model.choices : []
            delegate: StageButton {
                required property var modelData
                text: modelData.label
                label: (knob.model ? knob.model.label + ": " : "") + modelData.label
                checkable: true
                checked: modelData.id === knob.value
                enabled: knob.enabled
                onPressed: knob.picked(modelData.id)
            }
        }
    }
}
