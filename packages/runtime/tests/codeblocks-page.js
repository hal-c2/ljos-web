// The reader's page of codeblocks.spec.js: static figures as a build
// wrote them, hydrated where they stand. `?editor=on-demand` keeps the
// editor out until a reader reaches for the code (no idle load), so a
// test can watch it come in.
import "../codeblocks/codeblock.css";
import "../style.css";
import { hydrateLiveCodeBlocks, mountLiveCodeBlock } from "../codeblocks/live.js";

const editor = new URLSearchParams(location.search).get("editor") ?? undefined;
// A block of `data`'s, made in the page: one the build wrote no figure of.
window.mountBlock = async (data) => {
  const figure = document.createElement("figure");
  figure.className = "ljos-codeblock";
  figure.id = "made";
  document.body.prepend(figure);
  await mountLiveCodeBlock(figure, data, { editor });
};
window.codeblocks = hydrateLiveCodeBlocks(document, { editor });
window.ready = true;
