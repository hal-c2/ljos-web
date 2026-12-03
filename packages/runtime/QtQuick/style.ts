// The little CSS an item needs: QML positions everything itself, so an item
// is taken out of the flow and measured from its parent's top left corner.
// An item that is one of HTML's own elements (tags.js: a heading, a
// button, a list) looks as a `div` would: none of the browser's margins,
// bold, bullets or button face, which the item draws itself or not at
// all. It is said in `:where`, which weighs nothing, so any rule of a
// class still wins.
const sheet = new CSSStyleSheet();
sheet.replaceSync(`
.q-scene { position: relative; overflow: hidden; }
.qq { position: absolute; left: 0; top: 0; box-sizing: border-box; transform-origin: 0 0; }
a.qq { color: inherit; text-decoration: none; }
:where(button.qq, h1.qq, h2.qq, h3.qq, h4.qq, h5.qq, h6.qq, ul.qq, ol.qq, li.qq, main.qq, header.qq, footer.qq, nav.qq, section.qq, aside.qq, form.qq, label.qq, blockquote.qq) {
  margin: 0; padding: 0; border: 0 none; background: none; appearance: none; list-style: none;
  font: inherit; color: inherit; text-align: inherit; line-height: inherit; letter-spacing: inherit;
  word-spacing: inherit; text-transform: inherit; text-indent: inherit; text-shadow: inherit; cursor: inherit;
}
.qq-under { background: none !important; box-shadow: none !important; }
.qq-under::before { content: ""; position: absolute; inset: 0; z-index: 0; border-radius: inherit; background: var(--qq-fill); box-shadow: var(--qq-edge); }
`);
document.adoptedStyleSheets.push(sheet);
