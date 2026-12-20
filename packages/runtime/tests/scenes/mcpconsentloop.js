// Items page code puts in a loop: `outer` declares `inner`, and once
// `inner` is given no parent it is in `outer`, which can then be given
// `inner` as its parent. `inner` has a tool that asks and `asking` the
// application's consent, which allows every call; `fine` has a tool that
// asks and stays where it is.
import { $define, $object, $signal } from "ljos-web/object";
import { McpConsent, McpTool } from "ljos-web/Ljos/Mcp";
import { Item } from "ljos-web/QtQuick";
import { make } from "../scene.js";

export const objects = { asked: [] };

const tool = (name, ran, setRan) =>
  make(McpTool, {
    name,
    asks: true,
    description: `Runs ${name}.`,
    call: () => {
      setRan([...ran(), name]);
      return true;
    },
  });

export default function McpConsentLoop() {
  for (const name of ["outer", "inner", "asking", "askingInner"]) objects[name] = $object();
  const [ran, setRan] = $signal([]);
  const made = make(Item, { width: 10, height: 10 }, () => [
    make(Item, { $self: objects.asking, width: 10, height: 10 }, () =>
      make(Item, { $self: objects.askingInner, width: 10, height: 10 }, () =>
        make(McpConsent, {
          ask: (request) => {
            objects.asked.push(request.tool);
            return true;
          },
        }),
      ),
    ),
    make(Item, { $self: objects.outer, width: 10, height: 10 }, () =>
      make(Item, { $self: objects.inner, width: 10, height: 10 }, () => tool("looped", ran, setRan)),
    ),
    make(Item, { width: 10, height: 10 }, () => tool("fine", ran, setRan)),
  ]);
  return $define(made, { ran: [ran, setRan] });
}
