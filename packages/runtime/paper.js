// How a picture drawn off the page reaches a canvas on it: a ShaderEffect
// and the JavaScript 3D renderer draw on one OffscreenCanvas's WebGL that
// they all share, and hand each picture to their own canvas here.
//
// A "bitmaprenderer" context takes the picture without a copy, but
// Chromium does not tell its compositor that such a canvas changed: the
// page has the new picture (a screenshot shows it), and the screen goes on
// showing the old one until something else on the page repaints. On
// ljos.dev the shader demo moved only while the reader scrolled. A "2d"
// context drawing the picture is a change the compositor always sees, for
// one copy on the GPU, so that is how a picture is handed over.
export function paper(canvas) {
  // A prerender's canvas has only a measuring context, and never a
  // picture to show.
  const context = canvas.getContext("2d");
  return {
    // `bitmap` is the canvas's picture from now on, at its own size; it is
    // closed here, as nothing reads it after.
    show(bitmap) {
      if (canvas.width !== bitmap.width) canvas.width = bitmap.width;
      if (canvas.height !== bitmap.height) canvas.height = bitmap.height;
      // Its clear pixels are clear on the canvas too, not the last
      // picture's showing through. Resizing a canvas resets this, so it is
      // set each time.
      context.globalCompositeOperation = "copy";
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
    },
  };
}
