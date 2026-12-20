// Two applications on one page, as a docs page's examples are: each one's
// tools that ask are asked about through its own McpConsent, never the
// other's. The scene is the first, with no consent; `objects.mountOther()`
// mounts the second beside it, whose consent allows every call.
import { $define, $signal, mount } from "ljos-web/object";
import { McpConsent, McpTool } from "ljos-web/Ljos/Mcp";
import { Item } from "ljos-web/Ljos/Ui";
import { make } from "../scene.js";

function Other() {
  const [erased, setErased] = $signal(false);
  const made = make(Item, { width: 10, height: 10 }, () => [
    make(McpConsent, { ask: () => true }),
    make(McpTool, {
      name: "erase",
      asks: true,
      description: "Erases the other document.",
      call: () => {
        setErased(true);
        return true;
      },
    }),
  ]);
  return $define(made, { erased: [erased, setErased] });
}

let other = null;
export const objects = {
  mountOther() {
    const host = document.createElement("div");
    document.body.append(host);
    other = mount(Other, host, {});
  },
  get other() {
    return other?.object ?? null;
  },
};

export default function McpConsentApps() {
  const [sent, setSent] = $signal(false);
  const made = make(Item, { width: 10, height: 10 }, () =>
    make(McpTool, {
      name: "send",
      asks: true,
      description: "Sends the document.",
      call: () => {
        setSent(true);
        return true;
      },
    }),
  );
  return $define(made, { sent: [sent, setSent] });
}
