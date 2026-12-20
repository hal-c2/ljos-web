import QtQuick
import Ljos.Mcp

// A tool that asks its person first (ljos-ui's
// features/tooling/mcp/app-consent.feature), through the page's one
// McpConsent. `mode` is how the person answers: "yes", "no", "throw", a
// "truthy" object that only writes itself as true, or "later", a promise
// that `answer` settles. `consents` is how many consents there are.
Item {
    id: root
    width: 200
    height: 100
    property string title: "Untitled"
    property string asked: ""
    property string mode: "yes"
    property var answer: null
    property int timeout: 60000
    property int withdrawn: 0
    property int consents: 1
    property bool strict: false
    property bool second: false
    property string ran: ""

    McpTool {
        name: "rename"
        asks: true
        description: "Gives the document a new title."
        inputSchema: root.strict
            ? '{"type": "object", "properties": {"title": {"type": "string"}, "reason": {"type": "string"}}, "required": ["title", "reason"]}'
            : '{"type": "object", "properties": {"title": {"type": "string"}}, "required": ["title"]}'
        call: (args) => {
            root.title = args.title
            return { title: root.title }
        }
    }
    McpTool {
        name: "count"
        description: "Counts the letters of the title."
        call: (args) => root.title.length
    }
    Repeater {
        model: root.consents
        Item {
            McpConsent {
                timeout: root.timeout
                ask: (request) => {
                    root.asked = `${request.id > 0} ${request.tool} ${JSON.stringify(request.arguments)} ${"client" in request}`
                    if (root.mode === "throw") throw new Error("the dialog is closed")
                    if (root.mode === "truthy") return { toJSON: () => true }
                    if (root.mode === "strict") root.strict = true
                    if (root.mode === "later" || root.mode === "swap") {
                        if (root.mode === "swap") root.second = true
                        return new Promise((resolve) => { root.answer = resolve })
                    }
                    return root.mode === "yes" || root.mode === "strict"
                }
                onWithdrawn: root.withdrawn += 1
            }
        }
    }
    Loader {
        active: !root.second
        sourceComponent: McpTool {
            name: "tidy"; asks: true; description: "Removes empty lines."
            call: (args) => { root.ran = "first"; return root.ran }
        }
    }
    Loader {
        active: root.second
        sourceComponent: McpTool {
            name: "tidy"; asks: true; description: "Removes every line."
            call: (args) => { root.ran = "second"; return root.ran }
        }
    }
}
