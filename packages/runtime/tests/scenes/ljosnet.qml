// `Ljos.Net`'s WebSocket in a file of Ljós's API (ljos-web#400): QtWebSockets'
// WebSocket under Ljós's module name.
import Ljos.Ui
import Ljos.Core
import Ljos.Net

Item {
    id: root
    width: 100
    height: 100

    property string server
    property alias socket: socket
    property var heard: []

    WebSocket {
        id: socket
        url: root.server
        active: root.server !== ""
        onTextMessageReceived: (message) => root.heard.push(message)
    }
}
