pragma Scripts: JavaScript
import Ljos.Core

// One knob of a component card's made sample (ComponentCard), read and
// written by the knob's name: what the sample has now, as its control
// shows it, and the reader's change to it. A file of its own, in
// JavaScript, because which property that is is known only as the page
// runs: a TypeScript file reads an object's properties by their names
// as written.
Object {
    id: reach

    // The made sample, or null before it is.
    property var of: null
    property string name: ""

    readonly property var value: reach.of !== null && reach.of !== undefined ? reach.of[reach.name] : undefined

    function write(value) {
        if (reach.of !== null && reach.of !== undefined)
            reach.of[reach.name] = value;
    }
}
