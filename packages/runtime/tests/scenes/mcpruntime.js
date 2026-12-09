// `mcp.qml`'s tools, made from the runtime's own `McpTool` and `McpResource`
// (`ljos-web/Ljos/Mcp`), as `qmlc` emits them once the type table it is
// built with has Ljos.Mcp (#427). Until then a page's QML gets the web's
// own McpTool.qml, so this scene is what keeps the runtime's types honest:
// mcp.spec.js runs the same tests on both.
import { $component, $define, $object, $signal } from "ljos-web/object";
import { McpResource, McpTool } from "ljos-web/Ljos/Mcp";
import { Item, Loader } from "ljos-web/Ljos/Ui";
import { make } from "../scene.js";

export const objects = {};

export default function McpRuntime() {
  for (const name of ["root", "loader"]) objects[name] = $object();
  const { root } = objects;
  const [title, setTitle] = $signal("Untitled");
  const [editing, setEditing] = $signal(true);
  const [renamed, setRenamed] = $signal("rename");
  const loads = $component(() =>
    make(Item, { width: 10, height: 10 }, () =>
      make(McpTool, {
        name: "loaded",
        description: "Goes with its Loader.",
        call: () => "here",
      }),
    ),
  );
  const made = make(Item, { $self: root, width: 200, height: 100 }, () => [
    make(McpTool, {
      get name() {
        return renamed();
      },
      description: "Gives the document a new title.",
      inputSchema:
        '{"type": "object", "properties": {"title": {"type": "string"}, "note": {"type": "string"}}, "required": ["title"], "additionalProperties": false}',
      outputSchema:
        '{"type": "object", "properties": {"title": {"type": "string"}, "length": {"type": "number"}}, "required": ["title", "length"], "additionalProperties": false}',
      call: (args) => {
        setTitle(args.title);
        return { title: title(), length: title().length };
      },
    }),
    make(McpTool, {
      name: "close",
      description: "Says whether the document can close, once it has finished saving.",
      outputSchema: '{"type": "boolean"}',
      call: async () => !editing(),
    }),
    make(McpTool, {
      name: "wrong",
      description: "Gives what it says it does not.",
      outputSchema: '{"type": "string"}',
      call: () => 3,
    }),
    make(McpTool, {
      name: "fails",
      description: "Throws.",
      call: () => {
        throw new Error("the disk is full");
      },
    }),
    make(McpResource, {
      uri: "document://title",
      name: "title",
      description: "The document's title.",
      mimeType: "text/plain",
      read: () => title(),
    }),
    make(Loader, { $self: objects.loader, component: loads }),
  ]);
  return $define(made, {
    title: [title, setTitle],
    editing: [editing, setEditing],
    renamed: [renamed, setRenamed],
    loader: objects.loader,
  });
}
