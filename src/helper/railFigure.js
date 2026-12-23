/*
 * railFigure — what a picture is on a breakout box's side-scrolling track
 * (OPENBRAIN-194; the track itself is helper/exploreRail.js).
 *
 * Stuart, 14 Nov, on the boxes: "you can get rid of the 'legend' button and
 * legend in the side scrolling breakout boxes, and then can make the images
 * bigger", and of the doctor with an icepick's two photographs: "you see
 * the images, plus their thumbnails, plus the pause/array buttons, then the
 * figure legends. This is too much for just 2 photos."
 *
 * So on a track a figure of one to three still images is drawn as plates
 * (RailFigure.vue): its label and title, then just the images, side by side
 * on the pinned track and a page each on a phone, each with a button that
 * opens it full screen, where the legend is. No thumbnails, no play/pause,
 * no view-all, no legend control. Anything else (a larger set, a video, a
 * widget, a Lottie) is still drawn by the figure shell (IllustrationInline).
 *
 * Pure functions: which figures are plates, what they are called, and how
 * wide a row of plates is for the height it has.
 */
import { figureImages, usesFigureShell } from "@/helper/figureCycle";

/** The most images a figure can have and still be shown as plates. */
export const RAIL_PLATES_MAX = 3;

/**
 * A figure's images when it can be shown as plates: an image figure of one
 * to RAIL_PLATES_MAX stills. Null for everything the figure shell must draw
 * (no record yet, a widget, a larger set, a video the reader plays or a
 * silent loop, a placeholder with no artwork).
 * @param {object | null | undefined} record the animation record
 * @returns {{ src: string, caption: string, alt: string }[] | null}
 */
export function railPlatesOf(record) {
  if (!record || record.widgetId || record.isTransition) return null;
  if (!usesFigureShell(record)) return null;
  const images = figureImages(record);
  if (!images.length || images.length > RAIL_PLATES_MAX) return null;
  if (images.some((image) => image.youtube)) return null;
  return images;
}

/** "FIG 03" (a number, zero-padded) or "FIG A" (a box letter); "" for a
 *  figure with no number, which is then named by its title alone. */
export function railFigureLabel(record) {
  const n = record?.figureNumber;
  if (n === undefined || n === null || n === "") return "";
  const numeric = typeof n === "number" || /^\d+$/.test(String(n));
  return `FIG ${numeric ? String(n).padStart(2, "0") : n}`;
}

/**
 * Whether every plate is a figure of its own (each image carries its own
 * figureNumber). Such a figure is drawn without the shared label row: each
 * plate is named on its own picture (OPENBRAIN-202).
 * @param {{ figureNumber?: string | number }[] | null} plates
 */
export function platesAreFigures(plates) {
  return (
    Array.isArray(plates) &&
    plates.length > 1 &&
    plates.every((plate) => railFigureLabel(plate) !== "")
  );
}

/**
 * How wide a row of plates is when each is `height` tall: the images'
 * widths at that height and the gaps between them. 0 when a ratio is
 * missing (an image that has not loaded).
 * @param {number[]} ratios each image's width / height
 * @param {number} height px
 * @param {number} gap px between plates
 */
export function railPlatesWidth(ratios, height, gap = 0) {
  const list = ratios || [];
  if (!list.length || !(height > 0)) return 0;
  if (list.some((r) => !(r > 0))) return 0;
  const sum = list.reduce((a, r) => a + r, 0);
  return sum * height + Math.max(0, gap) * (list.length - 1);
}

/**
 * How tall the plates are in a row `width` wide (the row above, turned
 * round), never taller than `max`.
 */
export function railPlatesHeight(ratios, width, gap = 0, max = Infinity) {
  const list = ratios || [];
  if (!list.length || !(width > 0)) return 0;
  if (list.some((r) => !(r > 0))) return 0;
  const sum = list.reduce((a, r) => a + r, 0);
  const inner = width - Math.max(0, gap) * (list.length - 1);
  return Math.max(0, Math.min(max, inner / sum));
}

/* ── A plate on a phone's page (OPENBRAIN-210) ─────────────────────────────
   Figma 3889:29994 / 30042: a photograph fills the page (cover crop, held on
   the image's own focal point), while line art and diagrams sit centred on
   a white page with 24px gutters. Nothing in the data says which a picture
   is, so it is read off the picture: art has a white ground. */

/** A border this light (0 black to 1 white, on average) is a white ground. */
export const PLATE_ART_LUMA = 0.9;

/**
 * "art" for a picture with a white ground, "photo" for any other.
 * @param {number[]} lumas luminance (0 to 1) of pixels sampled round the
 *   picture's border
 * @returns {"art" | "photo" | null} null when nothing was sampled
 */
export function plateToneFromBorder(lumas) {
  const list = (lumas || []).filter((n) => Number.isFinite(n));
  if (!list.length) return null;
  const mean = list.reduce((a, n) => a + n, 0) / list.length;
  return mean >= PLATE_ART_LUMA ? "art" : "photo";
}

/**
 * What a plate is on the page: a picture the author gave a focal point
 * (image.focus) is a photograph to crop; otherwise the border decides; when
 * the picture cannot be read (a canvas tainted by another origin) it is
 * treated as art, which crops nothing.
 * @param {{ focus?: string } | null | undefined} image
 * @param {"art" | "photo" | null} sampled plateToneFromBorder's answer
 */
export function plateTone(image, sampled = null) {
  if (image?.focus) return "photo";
  return sampled || "art";
}

/**
 * Sample a loaded picture's border and say what it is. Browser only; null
 * when the pixels cannot be read.
 * @param {HTMLImageElement} img
 */
export function sampleBorderTone(img) {
  try {
    const n = 24;
    const canvas = document.createElement("canvas");
    canvas.width = n;
    canvas.height = n;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, n, n);
    const { data } = ctx.getImageData(0, 0, n, n);
    const lumas = [];
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        if (x > 1 && x < n - 2 && y > 1 && y < n - 2) continue;
        const i = (y * n + x) * 4;
        const alpha = data[i + 3] / 255;
        // Transparent pixels show the white page.
        const l =
          (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) /
          255;
        lumas.push(l * alpha + (1 - alpha));
      }
    }
    return plateToneFromBorder(lumas);
  } catch {
    return null;
  }
}

/**
 * How tall the plates are drawn on the pinned track (desktop, OPENBRAIN-211):
 * the track's height less the same breathing room above and below, about
 * nine per cent of it (62px of a 659px track: Maura's Descartes frames have
 * a 535px picture there), never under 24px nor over 72px a side. The label
 * is over the picture's foot, so it takes no room of its own.
 * @param {number} room the figure's height, px
 */
export function railPlatesTarget(room) {
  if (!(room > 0)) return 0;
  const margin = Math.min(64, Math.max(20, room * 0.082));
  return Math.max(0, room - 2 * margin);
}
