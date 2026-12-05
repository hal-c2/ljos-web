// The site's faces, and which of them a page is set in from its first
// lines: a module of its own so a test can ask about them without
// running the build that imports them (scripts/build.mjs).

// The site's own faces (bundle/assets/fonts, served at the base's
// fonts/): the default shell's are fetched with the page, so its first
// lines are set in them; another shell's come when it shows. Its code
// too (a front page's hero, a docs page's blocks): the prerender lays
// code out in JetBrains Mono's measures, so code first drawn in a
// fallback is narrower than the page it hydrates into, and the replay
// that types it again paints larger than it first did (SITE-CLS).
export const faces = [
  { family: "Inter", file: "inter-var.woff2", weight: "100 900", style: "normal", early: true },
  { family: "JetBrains Mono", file: "jetbrains-mono-var.woff2", weight: "100 800", style: "normal", early: true },
  { family: "Chakra Petch", file: "chakra-petch-400.woff2", weight: "400", style: "normal" },
  { family: "Chakra Petch", file: "chakra-petch-600.woff2", weight: "600", style: "normal" },
];
// The family named, as one of the faces every page fetches first: a face
// fetched later would set the first lines in the machine's face, and the
// prerender measures them in the site's.
export function earlyFace(family) {
  if (!faces.some((face) => face.early && face.family === family)) {
    throw new Error(`bundle/tokens.js: defaultFamily ${JSON.stringify(family)} is not one of the faces every page fetches first (${faces.filter((face) => face.early).map((face) => face.family).join(", ")})`);
  }
  return family;
}
