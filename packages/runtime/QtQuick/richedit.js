// Rich text a TextEdit shows and does not edit: Text's markup, with a
// selection that is counted as Qt counts it, in the characters of the
// document's plain text. Blocks are apart by a paragraph separator, a line
// break is a line separator and a picture is an object character; spaces
// run together, outside text that keeps them, and none starts a line.

const PARAGRAPH = " ";
const LINE = " ";
const OBJECT = "￼";

const BLOCKS = new Set(
  "address blockquote dd div dl dt h1 h2 h3 h4 h5 h6 li ol p pre table tbody td tfoot th thead tr ul".split(" "),
);
// HTML's white space, which runs together: not a no-break space.
const blank = (char) => char === " " || char === "\t" || char === "\n" || char === "\r" || char === "\f";
const kept = (element) => element.localName === "pre" || /^pre(-wrap)?$/.test(element.style.whiteSpace);

// The plain text of the nodes made of some markup (richtext.js `elements`),
// and where in it each node is: from where its first character is to where
// its last ends, and for a text, where each of its own characters went.
export function plain(nodes) {
  const marks = new Map();
  let text = "";
  let blocks = 0;
  // Whether the block being written has begun: an empty one is no block.
  let open = false;
  // Elements that start where their first character will go, which a
  // separator may come before.
  let waiting = [];
  const begin = () => {
    if (open) return;
    if (blocks > 0) text += PARAGRAPH;
    blocks++;
    open = true;
    for (const mark of waiting) mark.start = text.length;
    waiting = [];
  };
  const close = () => void (open = false);
  const walk = (children, keeping) => {
    for (const node of children) {
      if (node.nodeType === 3) {
        const data = node.data;
        const at = new Array(data.length + 1);
        for (let index = 0; index < data.length; index++) {
          const char = data[index];
          if (keeping && (char === "\n" || char === "\r")) {
            at[index] = text.length;
            begin();
            close();
          } else if (!keeping && blank(char)) {
            at[index] = text.length;
            const last = text[text.length - 1];
            if (open && last !== " " && last !== LINE) text += " ";
          } else {
            begin();
            at[index] = text.length;
            text += char;
          }
        }
        at[data.length] = text.length;
        marks.set(node, { start: at[0], end: text.length, at });
        continue;
      }
      if (node.nodeType !== 1) continue;
      const name = node.localName;
      const mark = { start: text.length, end: text.length };
      marks.set(node, mark);
      if (name === "br" || name === "img") {
        begin();
        mark.start = text.length;
        text += name === "br" ? LINE : OBJECT;
        mark.atom = true;
      } else if (name === "hr") {
        // A rule is a block of its own, with nothing in it.
        close();
        begin();
        mark.start = text.length;
        mark.atom = true;
        close();
      } else {
        const block = BLOCKS.has(name);
        if (block) close();
        if (open) mark.start = text.length;
        else waiting.push(mark);
        walk(node.childNodes, keeping || kept(node));
        if (waiting.includes(mark)) {
          waiting = waiting.filter((each) => each !== mark);
          mark.start = text.length;
        }
        if (block) close();
      }
      mark.end = text.length;
    }
  };
  walk(nodes, false);
  return { text, marks };
}

// Where a point of the page's (a node and an offset in it) is in the text.
export function offsetOf(made, node, offset) {
  const mark = made.marks.get(node);
  if (node.nodeType === 3) return mark ? mark.at[Math.min(offset, mark.at.length - 1)] : 0;
  const child = node.childNodes[offset];
  const after = child && made.marks.get(child);
  if (after) return after.start;
  return mark ? mark.end : made.text.length;
}

// Where a place in the text is in the page: in a text, or beside a line
// break or a picture.
export function pointOf(made, position, root) {
  for (const [node, mark] of made.marks) {
    if (node.nodeType === 3) {
      if (mark.end < position) continue;
      let index = 0;
      while (mark.at[index] < position) index++;
      return [node, index];
    }
    if (!mark.atom || mark.end < position) continue;
    const index = [...node.parentNode.childNodes].indexOf(node);
    return [node.parentNode, position <= mark.start ? index : index + 1];
  }
  return [root, root.childNodes.length];
}

// The word around a place in the text, as a double click selects it.
export function wordAt(text, position) {
  const word = (char) => char !== undefined && /[\p{L}\p{N}\p{M}_]/u.test(char);
  let start = position;
  let end = position;
  if (!word(text[position]) && word(text[position - 1])) start = end = position - 1;
  if (!word(text[start])) return [position, Math.min(position + 1, text.length)];
  while (word(text[start - 1])) start--;
  while (word(text[end])) end++;
  return [start, end];
}
