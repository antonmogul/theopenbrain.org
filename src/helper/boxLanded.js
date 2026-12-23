/*
 * boxLanded — "a phone's breakout box fills the screen" as one attribute on
 * <html> (OPENBRAIN-210). While any swipe box is landed the book's own
 * chrome (the top bar, the timeline dock, the floating feedback button)
 * fades out, because the box carries its own bar; the reader scrolling on
 * brings it all back. Several boxes can be on screen at once during a
 * scroll, so each reports under its own key and the attribute follows the
 * set. Whatever removes a box (unmount, a resize to desktop, a route change)
 * must call `clearBoxLanded`.
 */
const landed = new Set();

const sync = () => {
  if (typeof document === "undefined") return;
  document.documentElement.toggleAttribute("data-box-landed", landed.size > 0);
};

/** Mark a box (by key) as landed or not. */
export function markBoxLanded(key, on) {
  if (on) landed.add(key);
  else landed.delete(key);
  sync();
}

/** The box is gone or no longer a swipe box. */
export function clearBoxLanded(key) {
  markBoxLanded(key, false);
}

export const boxesLanded = () => landed.size;
