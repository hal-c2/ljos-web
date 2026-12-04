export type Scene = { yaw: number };
export type MaybeScene = Scene | undefined;
export const made = (yaw: number): Scene => ({ yaw });
