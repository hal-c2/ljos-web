// The light page's data (Light/light.json, carried in LightBuilt.data) as
// Site/LightPage.ljos reads it, and how the page says a size or a memory.

// When and from what the numbers were measured.
export interface Measured {
  readonly line: string;
  readonly commit: string;
  readonly date: string;
  readonly source: string;
}

// One app: its program's size, the size the guest fetches, and its memory
// once settled and at its peak, in kB as the kernel counts them.
export interface App {
  readonly name: string;
  readonly what: string;
  readonly bytes: number;
  readonly download: number;
  readonly pssKb: number;
  readonly peakKb: number;
}

// One build of the smartwatch: a step from a release build to the program
// shipped, or one built beside them to compare.
export interface Step {
  readonly what: string;
  readonly bytes: number;
}

// One app built twice with the small profile: with nothing shaken out, and
// shaken to the types its QML reaches, as it ships.
export interface Shaken {
  readonly name: string;
  readonly none: number;
  readonly types: number;
}

// A setting the measuring run gave, and why.
export interface Setting {
  readonly name: string;
  readonly why: string;
}

// A picture with a dark version where there is one.
export interface Picture {
  readonly light: string;
  readonly dark: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
  readonly caption: string;
}

export interface Poster {
  readonly light: string;
  readonly dark: string;
  readonly alt: string;
}

// Where the guest is served, what booting it fetches, its kernel's source.
export interface Guest {
  readonly address: string;
  // Whether the programs the desktop's Ljós apps fetch are published where
  // they fetch them: until they are, the page promises no launch.
  readonly programsHosted: boolean;
  readonly download: string;
  readonly kernelSource: string;
}

export interface Light {
  readonly measured: Measured;
  readonly apps: readonly App[];
  readonly stepsIntro: string;
  readonly steps: readonly Step[];
  // Builds beside the steps, to compare: not one of them.
  readonly beside: readonly Step[];
  // What is left in the program shipped, and why.
  readonly left: readonly string[];
  // Every app with nothing shaken and shaken by type, and what was built.
  readonly shakenIntro: string;
  readonly shaken: readonly Shaken[];
  readonly settings: readonly Setting[];
  readonly how: readonly string[];
  readonly pictures: readonly Picture[];
  readonly poster: Poster;
  readonly guest: Guest;
  readonly licence: string;
}

function isLight(value: unknown): value is Light {
  return typeof value === "object" && value !== null && "measured" in value && "apps" in value && "steps" in value && "beside" in value && "left" in value && "shaken" in value && "shakenIntro" in value && "settings" in value && "how" in value && "pictures" in value && "poster" in value && "guest" in value && "licence" in value;
}

// The data the build carries, as the page reads it.
export function lightOf(data: unknown): Light {
  if (!isLight(data)) throw new Error("LightBuilt.data is not the light page's data");
  return data;
}

// A program's size, in the units the table says: MB of 1,000,000 bytes.
export function megabytes(bytes: number): string {
  return (bytes / 1000000).toFixed(1) + " MB";
}

// A process's memory, counted by the kernel in kB of 1,024 bytes, in MB.
export function memory(kilobytes: number): string {
  return ((kilobytes * 1024) / 1000000).toFixed(1) + " MB";
}

// What a step left out: the bytes the step before it had and it has not,
// or 0 for the first step. Fewer bytes than the step before is a positive
// number, more a negative one.
export function savedAt(steps: readonly Step[], index: number): number {
  const before = steps[index - 1];
  const now = steps[index];
  if (before === undefined || now === undefined) return 0;
  return before.bytes - now.bytes;
}

// How much smaller shaking by type left an app, in per cent to one
// decimal: "28.2".
export function shakenPercent(row: Shaken): string {
  if (row.none <= 0) return "0.0";
  return ((100 * (row.none - row.types)) / row.none).toFixed(1);
}

// One cell of an app's row: the app itself (strong) or one of its numbers.
export interface Cell {
  readonly label: string;
  readonly value: string;
  readonly strong: boolean;
}

export function cellsOf(app: App, labels: readonly string[]): Cell[] {
  return [
    { label: app.name, value: app.what, strong: true },
    { label: labels[0] ?? "", value: megabytes(app.bytes), strong: false },
    { label: labels[1] ?? "", value: megabytes(app.download), strong: false },
    { label: labels[2] ?? "", value: memory(app.pssKb), strong: false },
    { label: labels[3] ?? "", value: memory(app.peakKb), strong: false },
  ];
}
