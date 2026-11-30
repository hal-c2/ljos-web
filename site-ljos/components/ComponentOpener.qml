pragma Scripts: JavaScript
import Ljos.Ui
import Ljos.Core
import Ljos.Components

// What shows a sample that is a popup (a dialog, a sheet, a menu, the
// palette, a sidebar on a phone) or a toaster: each draws in the
// window's overlay, and only once it is opened, so at rest the sample is the button that opens it,
// as an app shows one. In a card it opens the sample; in a tile it is a
// picture of it, and pressing it goes to the card (`opens` false). A
// file of its own, in JavaScript, because what the sample is is asked of
// it as it is made: a popup is no item and has no type the page knows.
Button {
    id: opener

    // The made sample, an object, or null before it is.
    property var sample: null
    property string name: ""
    property bool opens: true
    signal asked()

    // A sample that draws nothing in its place: a popup, which is not
    // visible until it is opened, an item that opens and has no size (a
    // sidebar, which a phone makes a sheet), or a toaster with no notice,
    // an item of no size. A combo box or a file field also has an open()
    // or a show(), and draws itself.
    readonly property bool sampled: opener.sample !== null && opener.sample !== undefined
    readonly property bool sized: opener.sampled && opener.sample.width > 0 && opener.sample.height > 0
    readonly property bool popup: opener.sampled && typeof opener.sample.open === "function" && (opener.sample.visible === false || opener.sample.opened === true || !opener.sized)
    readonly property bool toaster: opener.sampled && !opener.popup && typeof opener.sample.show === "function" && !opener.sized

    // What the sample is, "popup", "toaster" or "": what it is at rest,
    // kept from the first press on. Opening it changes what it is asked
    // (a toaster showing a toast has a size), and a card's code, which
    // is written from this, must not change under the reader's edits.
    property string held: ""
    readonly property string kind: opener.held !== "" ? opener.held : opener.popup ? "popup" : opener.toaster ? "toaster" : ""
    onSampleChanged: opener.held = ""

    visible: opener.kind !== ""
    text: opener.kind === "toaster" ? t`Show a toast` : t`Open ${opener.name}`
    variant: "outline"
    onClicked: {
        opener.held = opener.kind;
        if (!opener.opens) opener.asked();
        else if (opener.kind === "popup") opener.sample.open();
        else opener.sample.show(t`Saved`, t`Your changes are kept.`);
    }
}
