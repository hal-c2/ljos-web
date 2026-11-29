pragma Scripts: JavaScript
import Ljos.Ui
import Ljos.Core
import Ljos.Components

// What shows a sample that is a popup (a dialog, a sheet, a menu, the
// palette) or a toaster: each draws in the window's overlay, and only
// once it is opened, so at rest the sample is the button that opens it,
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
    // visible until it is opened, or a toaster with no notice, an item of
    // no size. A combo box or a file field also has an open() or a
    // show(), and draws itself.
    readonly property bool sampled: opener.sample !== null && opener.sample !== undefined
    readonly property bool popup: opener.sampled && typeof opener.sample.open === "function" && (opener.sample.visible === false || opener.sample.opened === true)
    readonly property bool toaster: opener.sampled && !opener.popup && typeof opener.sample.show === "function" && !(opener.sample.width > 0 && opener.sample.height > 0)

    visible: opener.popup || opener.toaster
    text: opener.toaster ? t`Show a toast` : t`Open ${opener.name}`
    variant: "outline"
    onClicked: {
        if (!opener.opens) opener.asked();
        else if (opener.popup) opener.sample.open();
        else opener.sample.show(t`Saved`, t`Your changes are kept.`);
    }
}
