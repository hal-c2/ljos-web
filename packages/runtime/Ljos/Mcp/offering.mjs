// What `McpTool.qml` calls: a module of plain JavaScript, which QML imports
// as it is (a `.ts` or `.js` one would be compiled as QML's script), and
// which is the same module the runtime's `ljos-web/Ljos/Mcp` is.
export { offer, withdraw } from "./index.js";
