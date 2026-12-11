// A program that reads what its page was started with (ljos-web#406), and
// imports nothing to read it: the build brings the reading of them to
// compiled code that reads `.arguments`.
import QtQuick
import Ljos.Core

Text { text: "started " + App.arguments.slice(1).join(" ") }
