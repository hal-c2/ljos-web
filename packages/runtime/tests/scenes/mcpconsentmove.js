// A part of one application, with a tool that asks in it, moved into
// another application on the page while its person decides. The scene is
// the first application, whose consent, in the item `asking`, waits for
// `objects.answer(yes)`; the tool is in `held`, an item of its container
// `home`. `objects.mountOther(allows)` mounts the second beside it, whose
// root is `otherRoot`, with its container `away` and, when `allows`, a
// consent that allows every call.
import { $define, $object, $signal, mount } from "ljos-web/object";
import { McpConsent, McpTool } from "ljos-web/Ljos/Mcp";
import { Item } from "ljos-web/QtQuick";
import { Container } from "ljos-web/QtQuick/Templates";
import { make } from "../scene.js";

export const objects = { answer: null, asked: [] };

// A container shows its items in its content item.
const container = (self, items = () => []) =>
  make(Container, { $self: self, width: 10, height: 10, contentItem: make(Item, { width: 10, height: 10 }) }, items);

function Other(props) {
  return make(Item, { $self: objects.otherRoot, width: 10, height: 10 }, () => [
    ...(props.allows
      ? [
          make(McpConsent, {
            ask: (request) => {
              objects.asked.push(`other ${request.tool}`);
              return true;
            },
          }),
        ]
      : []),
    container(objects.away),
  ]);
}

objects.mountOther = (allows) => {
  const host = document.createElement("div");
  document.body.append(host);
  mount(Other, host, { allows });
};

export default function McpConsentMove() {
  for (const name of ["home", "away", "held", "asking", "otherRoot"]) objects[name] = $object();
  const [ran, setRan] = $signal(0);
  const [withdrawn, setWithdrawn] = $signal(0);
  const made = make(Item, { width: 10, height: 10 }, () => [
    make(Item, { $self: objects.asking, width: 10, height: 10 }, () =>
      make(McpConsent, {
        ask: (request) => {
          objects.asked.push(`home ${request.tool}`);
          return new Promise((resolve) => {
            objects.answer = resolve;
          });
        },
        onWithdrawn: () => setWithdrawn(withdrawn() + 1),
      }),
    ),
    container(objects.home, () =>
      make(Item, { $self: objects.held, width: 10, height: 10 }, () =>
        make(McpTool, {
          name: "move",
          asks: true,
          description: "Moves the document.",
          call: () => {
            setRan(ran() + 1);
            return true;
          },
        }),
      ),
    ),
  ]);
  return $define(made, { ran: [ran, setRan], withdrawn: [withdrawn, setWithdrawn] });
}
