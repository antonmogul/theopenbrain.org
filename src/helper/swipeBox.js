/*
 * swipeBox — a breakout box on a phone (OPENBRAIN-210; Maura's mobile board,
 * Figma 3889:29894, thirteen 390 x 844 frames).
 *
 * Below the two-column reader a sideways box is full screens swiped across:
 * a cover, then a page of text or a figure at a time, with one bar over the
 * foot of the page (SwipeBar.vue). The track itself is the native swipe of
 * helper/exploreRail.js (one stop per page); this file is the part with no
 * framework in it: what the bar says about where the reader is, and when the
 * box counts as "landed" (it fills the screen, so the book's own chrome
 * steps aside).
 */

/** The bar's height at rest, px: 3px of progress and a 68px row. */
export const SWIPE_BAR_H = 71;
/** The box is landed once this much of it is on screen. */
export const SWIPE_LANDED_RATIO = 0.6;

/**
 * What the bar shows for a track resting on stop `stop` of `stopCount`.
 * With a cover the first stop is the cover (no bar, no segment): the pages
 * after it are the segments. Without one, every stop is a page.
 * @param {{ stop?: number, stopCount?: number, cover?: boolean }} track
 * @returns {{ onCover: boolean, segments: number, current: number,
 *   page: number, atFirst: boolean, atLast: boolean }}
 *   `current` is the page's 0-based place among the segments (-1 on the
 *   cover), `page` its 1-based number.
 */
export function swipeBarState({ stop = 0, stopCount = 1, cover = false } = {}) {
  const first = cover ? 1 : 0;
  const segments = Math.max(0, (Number(stopCount) || 0) - first);
  const onCover = !!cover && (Number(stop) || 0) < 1;
  const current = onCover
    ? -1
    : Math.min(
        Math.max(0, segments - 1),
        Math.max(0, (Number(stop) || 0) - first)
      );
  return {
    onCover,
    segments,
    current,
    page: current + 1,
    atFirst: current <= 0,
    atLast: segments > 0 && current >= segments - 1,
  };
}

/** One segment's state: "done" (before the page), "current" or "todo". */
export function segmentState(index, current) {
  if (index < current) return "done";
  return index === current ? "current" : "todo";
}

/**
 * The page the reader is on, read off the track: which figure plate is at
 * stop `stop` (a page is as wide as the track), as { label, name, legend,
 * tone } from the plate's data-attributes, or null on a page of text.
 * @param {HTMLElement | null} track
 * @param {number} stop 0-based stop index
 */
export function plateAtStop(track, stop) {
  if (!track?.querySelectorAll) return null;
  const page = track.clientWidth || 0;
  if (!(page > 0)) return null;
  const max = Math.max(0, track.scrollWidth - page);
  const at = Math.min(max, Math.max(0, (Number(stop) || 0) * page));
  const origin = track.getBoundingClientRect().left - track.scrollLeft;
  for (const plate of track.querySelectorAll("[data-rail-plate]")) {
    const rect = plate.getBoundingClientRect();
    // A plate nobody sees (the cover's own picture, kept for its expand
    // button) has no box.
    if (!(rect.width > 0)) continue;
    const x = rect.left - origin;
    if (Math.abs(x - at) < page / 2) {
      const d = plate.dataset;
      return {
        label: d.plateLabel || "",
        name: d.plateName || "",
        legend: d.plateLegend || "",
        tone: d.plateTone || "photo",
      };
    }
  }
  return null;
}
