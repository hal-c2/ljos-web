// What a page was started with, read by destructuring as a helper might:
// it never names them as a property read, so only the plugin seeing the
// destructuring brings their reading (ljos-web#431). No comment here may
// name them as one either: the plugin reads comments too.
type Started = Record<"arguments", string[]>;

export function given(app: Started): string[] {
  const { arguments: args } = app;
  return args;
}
