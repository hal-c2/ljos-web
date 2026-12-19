// `import Ljos.Net`: what talks to other machines, in Ljós's own API. Its
// WebSocket is QtWebSockets' (ljos-ui's type table names the one type under
// both modules).
export { WebSocket } from "../../QtWebSockets/index.js";
// Whether and how the machine is online, as the browser tells it.
export { NetworkInformation } from "../../QtNetwork/index.js";
