/*
 * How much the contents' gaps give so the list fits its column
 * (OPENBRAIN-182). Pure: OpenerTocArt measures and asks.
 *
 * The opener's contents (OPENBRAIN-174) are one screen tall and the list is
 * anchored at its top. The list must fit the column, or its last rows are
 * cut off on a short window. The text cannot give, so the space between
 * rows does: every gap is multiplied by one factor, 1 when the list fits as
 * drawn, less when it does not, never below FIT_MIN (past that the column
 * scrolls inside itself, which the component leaves to CSS).
 *
 * The list is section titles only since OPENBRAIN-193; while a section's
 * parts opened under its row, the tallest of those states was what had to
 * fit.
 */

/** The tightest the gaps go: below this rows read as one block of text. */
export const FIT_MIN = 0.35;

/**
 * @param {object} m  Measured in px, with the gaps as drawn (factor 1):
 *   room   height the list may take in its column
 *   rows   height of all the section rows together
 *   gaps   the gaps between those rows together
 * @returns {number} the factor for every gap, FIT_MIN..1
 */
export function listFit({ room, rows, gaps } = {}) {
  if (![room, rows, gaps].every(Number.isFinite) || room <= 0) return 1;
  if (rows + gaps <= room) return 1;
  const fit = gaps > 0 ? (room - rows) / gaps : FIT_MIN;
  return Math.min(1, Math.max(FIT_MIN, fit));
}

/** Does the list fit at this factor? (False: the column scrolls.) */
export function listFits({ room, rows, gaps } = {}, fit = 1) {
  return rows + fit * gaps <= room + 0.5;
}

/**
 * The text gives too, but only after the gaps have (OPENBRAIN-213). The
 * rows start at the size the design draws (Figma "TOC" 3889:30157, 38px at
 * 1440 × 960). A list that needs its gaps tighter than GAP_COMFORT of what
 * is drawn steps the text down through ROW_SCALES until the gaps can stay
 * that open, or the smallest step if none can.
 */
export const GAP_COMFORT = 0.6;
export const ROW_SCALES = [1, 0.92, 0.85, 0.78, 0.7, 0.62, 0.55, 0.5];

/**
 * @param {(scale: number) => object} measureAt  measures the list drawn at
 *   a text scale: `{ room, rows, gaps }` as `listFit` takes them
 * @returns {{ scale: number, fit: number }} the first scale whose gaps fit
 *   at GAP_COMFORT or better, else the smallest, with its gap factor
 */
export function pickRowScale(measureAt) {
  // Nothing measured (no room, no layout): leave the text as drawn.
  if (!(measureAt(1)?.room > 0)) return { scale: 1, fit: 1 };
  let last = { scale: 1, fit: 1 };
  for (const scale of ROW_SCALES) {
    const measured = measureAt(scale);
    const fit = listFit(measured);
    last = { scale, fit };
    if (listFits(measured, fit) && fit >= Math.min(1, GAP_COMFORT)) return last;
  }
  return last;
}
