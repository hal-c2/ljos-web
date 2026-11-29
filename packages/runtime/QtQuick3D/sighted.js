// Whether a view's canvas can be seen: on screen, in a page that is shown.
// A view nobody can see draws nothing (0 % CPU when hidden): what it was
// asked to draw meanwhile waits, and `shown` is told as it can be seen
// again, to draw it then. A view whose picture something else reads (a
// Texture's item) is drawn either way; its renderer asks that itself.
//
// Seen until told otherwise, so the first picture is never held back for
// the observer's first answer.
export function sighted(canvas, shown) {
  let inView = true;
  let hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
  const seen = () => inView && !hidden;
  const became = (change) => {
    const was = seen();
    change();
    if (!was && seen()) shown();
  };
  const observer =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver((entries) => {
          const last = entries[entries.length - 1];
          if (last) became(() => (inView = last.isIntersecting));
        })
      : null;
  observer?.observe(canvas);
  const visibility = () => became(() => (hidden = document.visibilityState === "hidden"));
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", visibility);
  return {
    seen,
    end() {
      observer?.disconnect();
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", visibility);
    },
  };
}
