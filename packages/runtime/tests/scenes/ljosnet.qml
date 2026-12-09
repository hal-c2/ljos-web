// `Ljos.Net`'s WebSocket in a file of Ljós's API (ljos-web#400): QtWebSockets'
// WebSocket under Ljós's module name.
import Ljos.Ui
import Ljos.Core
import Ljos.Net

Item {
    id: root
    width: 100
    height: 100

    // Where the test's server listens, and whether to connect there: set
    // apart, as a change of address to an active socket connects again.
    property string server
    property bool connected: false
    property alias socket: socket
    property var heard: []

    WebSocket {
        id: socket
        url: root.server
        active: root.connected
        onTextMessageReceived: (message) => root.heard.push(message)
    }
}
