/*
 * coverHandoff — the full logo on a chapter's cover becomes the top bar's
 * mark as the reader scrolls (OPENBRAIN-95), softly (OPENBRAIN-79).
 *
 * Maura, 2 Dec: "Can we make the transition from the full open brain logo to
 * the nav bar smoother, and a bit later on the page? Right now one small
 * scroll moves it straight from the logo to the nav bar. It would be nice if
 * it felt soft and fluid." The whole change used to happen inside the first
 * 56px of scroll, with nothing between two scroll events: one notch of a
 * mouse wheel is about 100px, so it was over in a frame.
 *
 * Two things make it soft:
 *
 * - Distance. The logo rests for the first COVER_HOLD_Y px, then travels
 *   until COVER_REVEAL_Y, four times the old distance and later on the
 *   page. The bar's ground fades in under it over the last stretch
 *   (barReveal) and the logo takes the bar's white ink a little behind the
 *   ground (inkBlend), so it never sits grey on grey.
 * - Time. What is drawn follows the scroll with a short ease (easeToward),
 *   so a wheel notch or a key press glides instead of stepping. A jump of
 *   most of a screen (a link, the timeline) is not eased: see coverJump.
 *
 * With animations off nothing travels: the full logo stays still and the
 * bar takes over at COVER_REVEAL_Y, as before.
 *
 * Pure numbers; ReaderTopBar.vue draws them.
 */

/** Px of scroll the full logo rests for. */
export const COVER_HOLD_Y = 80;
/** Px of scroll at which the bar has taken over. */
export const COVER_REVEAL_Y = 320;
/** Seconds for the drawn value to close 63% of its gap to the scroll's. */
export const COVER_EASE = 0.14;

const clamp01 = (value) => Math.min(1, Math.max(0, Number(value) || 0));

/** How far the logo has travelled at scroll position `y`: 0 at rest, 1 in the bar. */
export function coverProgress(y) {
  return clamp01((y - COVER_HOLD_Y) / (COVER_REVEAL_Y - COVER_HOLD_Y));
}

/**
 * The wordmark's opacity at progress `p`: gone before the bar's ground
 * starts to show, because it would lie across the bar's search button.
 */
export function wordmarkFade(p) {
  return 1 - clamp01(clamp01(p) / 0.5);
}

/** The bar's opacity at progress `p`: it arrives over the last stretch. */
export function barReveal(p) {
  return clamp01((clamp01(p) - 0.55) / 0.3);
}

/** How much of the bar's white the logo's ink has taken at progress `p`. */
export function inkBlend(p) {
  return clamp01((clamp01(p) - 0.7) / 0.3);
}

/**
 * The drawn progress one frame later: an exponential ease toward `target`,
 * landing exactly on it once within a thousandth.
 * @param {number} shown what is drawn now
 * @param {number} target what the scroll position says
 * @param {number} dt seconds since the last frame
 */
export function easeToward(shown, target, dt) {
  const step = dt > 0 ? Math.min(dt, 0.1) : 1 / 60;
  const next = shown + (target - shown) * (1 - Math.exp(-step / COVER_EASE));
  return Math.abs(target - next) < 0.001 ? target : next;
}

/** A scroll of `delta` px in one event is a jump, not a scroll: nothing is eased. */
export function coverJump(delta, viewportHeight) {
  return Math.abs(delta) > Math.max(1, Number(viewportHeight) || 0) * 0.75;
}
