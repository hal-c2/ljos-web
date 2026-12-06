pragma Scripts: JavaScript
import Ljos.Core
import Ljos.Ui
import Site
import "later.js" as Later

// A component card's code (ComponentCard): live where the build ran the
// card's block, given the package's files only once the reader runs or
// edits it; else the code alone, as the desktop shows it. A file of its
// own because CodeBlock is: its `live` is null where there is none,
// which a TypeScript file does not write.
CodeBlock {
    id: view

    // The card's live block as the build ran it, or undefined.
    property var made: undefined
    property string written: ""

    lang: "qml"
    code: view.made === undefined ? view.written : ""
    rich: ""
    pictured: false
    live: view.made === undefined ? null : Object.assign({}, view.made, {
        display: view.made.display.map((file) => Object.assign({}, file)),
        given: () => Later.componentFiles().then((module) => module.default)
    })
}
