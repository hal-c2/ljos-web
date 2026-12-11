// A program that reads what its page was started with (ljos-web#406), and
// imports nothing to read it: the Vite plugin brings the reading of them to
// compiled code that reads `.arguments`.
import Ljos.Ui
import Ljos.Core

Item {
    property var startedWith: App.arguments
}
