// An application whose McpConsent is declared in its window, with tools
// that ask where an application puts its parts: in the window's content, in
// its header, in a Flickable's content and in an open Popup. Each is the
// window's application, asked about through that one consent.
import QtQuick
import QtQuick.Controls
import Ljos.Mcp

ApplicationWindow {
    id: root
    width: 200
    height: 100
    visible: true
    property var asked: []
    property var ran: []

    function done(name) {
        root.ran = [...root.ran, name]
        return name
    }

    McpConsent {
        ask: (request) => {
            root.asked = [...root.asked, request.tool]
            return true
        }
    }
    header: Item {
        height: 10
        McpTool { name: "inheader"; asks: true; call: (args) => root.done("inheader") }
    }
    Item {
        width: 10
        height: 10
        McpTool { name: "incontent"; asks: true; call: (args) => root.done("incontent") }
    }
    Flickable {
        width: 50
        height: 50
        contentHeight: 100
        Item {
            width: 10
            height: 10
            McpTool { name: "inflickable"; asks: true; call: (args) => root.done("inflickable") }
        }
    }
    Popup {
        visible: true
        Item {
            width: 10
            height: 10
            McpTool { name: "inpopup"; asks: true; call: (args) => root.done("inpopup") }
        }
    }
}
