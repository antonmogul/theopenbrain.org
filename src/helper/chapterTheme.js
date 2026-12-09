/*
 * Chapter colour ramps in brand.css are keyed off [data-chapter="<ramp>"] on
 * <html>, where <ramp> is one of the five *subject* ramps from the Figma
 * Assets Library (book/fund, perc, move, lear, deve). Ramps are subjects, not
 * positions in the book: The Retina is Perception whichever chapter number it
 * sits at, so the ramp must come from the module, never from the route number
 * (OPENBRAIN-30 — keying off the URL painted Retina purple and Foundations
 * blue).
 *
 * Resolution order: modules.ramp (migration 20260911000000) → RAMP_BY_SLUG
 * fallback → null. The fallback exists so the reader paints correctly before
 * the migration is applied in production; the DB value wins once it is.
 */

import { contrastRatio, mixHex } from "./contrast.js";

// Keep in sync with the [data-chapter="<ramp>"] blocks in src/styles/brand.css.
export const RAMPS = Object.freeze(["fund", "perc", "move", "lear", "deve"]);

/*
 * The ramps as hex (OPENBRAIN-157): one table for everything that needs the
 * values outside CSS. brand.css paints the same numbers, the widget kit
 * hands them to uploaded widgets as --ob-* (widgetHost.js), and
 * src/helper/__tests__/chapterRamps.test.js holds all three equal, so a ramp
 * can't change in one place and not the others.
 *
 * `on` is the text colour on a fill of `main`: white on the violet and
 * blue, the dark surface on the light teal, red and yellow, where white is
 * unreadable (1.8:1 on the Retina's teal). Measured on main: fund 4.67,
 * perc 9.50, move 4.44, lear 4.74, deve 9.70. Move's white is just under
 * AA's 4.5 for body text, which is why a text panel asks rampGround().
 */
export const AA_TEXT = 4.5;
export const RAMP_HEX = Object.freeze({
  fund: Object.freeze({
    main: "#8D4CF6",
    deep: "#7615F5",
    soft: "#BF97FC",
    pale: "#DCCDF9",
    on: "#ffffff",
  }),
  perc: Object.freeze({
    main: "#39D8BA",
    deep: "#08AFA3",
    soft: "#4BEACC",
    pale: "#9BF9E7",
    on: "#1c1c1c",
  }),
  move: Object.freeze({
    main: "#1A72F2",
    deep: "#0E61C4",
    soft: "#5EA7EF",
    pale: "#9AC0EF",
    on: "#ffffff",
  }),
  lear: Object.freeze({
    main: "#FF3351",
    deep: "#C1062A",
    soft: "#FC708A",
    pale: "#FFC7D2",
    on: "#1c1c1c",
  }),
  deve: Object.freeze({
    main: "#F2BB40",
    deep: "#C98F1B",
    soft: "#FFD788",
    pale: "#FFE6BB",
    on: "#1c1c1c",
  }),
});

/**
 * The step a panel of body text in the chapter's colour stands on: `main`,
 * or `deep` where `on` can't reach AA on main (move: white on #1A72F2 is
 * 4.44:1, on #0E61C4 it is 5.96:1). Derived, not listed, so a ramp whose
 * Figma value moves can't keep an unreadable ground. brand.css carries the
 * answer as --color-chapter-ground; the test pins it to this.
 */
export function rampGround(ramp) {
  const r = RAMP_HEX[ramp] || RAMP_HEX.fund;
  return contrastRatio(r.main, r.on) >= AA_TEXT ? "main" : "deep";
}

/**
 * The step a link in the chapter's text takes on white paper (OPENBRAIN-91;
 * Maura, 25 Nov: "make the link color purple as well instead of pink"):
 * `main` where it reaches AA as text (fund, 4.67:1), else `deep` (move
 * 5.96:1, lear 6.31:1), else null: neither step of the teal or the amber
 * can be read as text on white (2.74:1 and 2.83:1 at best), so those
 * chapters keep the interaction accent for their links. Derived like
 * rampGround; index.css carries the answer as --reader-link and the test
 * pins it to this.
 */
export const PAPER_HEX = "#ffffff";
export function rampLink(ramp) {
  const r = RAMP_HEX[ramp];
  if (!r) return null;
  if (contrastRatio(r.main, PAPER_HEX) >= AA_TEXT) return "main";
  if (contrastRatio(r.deep, PAPER_HEX) >= AA_TEXT) return "deep";
  return null;
}

/**
 * A figure's label ("FIG 01") in the chapter's colour (OPENBRAIN-82; Maura,
 * 8 Dec: "'FIG 01' should be in the chapter color"). It is 11px type, so
 * it takes the step that reads at AA on the ground it stands on:
 *
 * - `dark`: the soft step, on every dark ground a figure has (the figure
 *   pane, the dark surface of a widget band or breakout box, the plate).
 *   Main can't: fund is 3.20:1 on the pane, move 3.37:1.
 * - `paper` and `pale`: the deep step, and where even that is too light
 *   (the teal is 2.74:1 on white, the amber 2.83:1), deep with ink mixed
 *   in, as little as it takes. Each is that share of deep in percent, in
 *   steps of 5: 100 is the deep step itself. `paper` holds on the white of
 *   the text column and on the page ground of the paper pane; `pale` on
 *   the ramp's own pale step, a pale breakout box's ground.
 *
 * Null for no ramp: the label is then the interaction accent. index.css
 * carries the answers as --figure-label-{dark,paper,pale} and
 * chapterRamps.test.js holds them to this.
 */
export const INK_HEX = "#0a0a0a";
export const PAGE_HEX = "#f7f5f0";
export const DARK_GROUNDS_HEX = Object.freeze({
  "figure-ground": "#272727",
  "dark-surface": "#1c1c1c",
  "dark-surface-2": "#2a2a2a",
});
export function rampFigureLabel(ramp) {
  const r = RAMP_HEX[ramp];
  if (!r) return null;
  const deepShare = (grounds) => {
    for (let share = 100; share > 0; share -= 5) {
      const colour = mixHex(r.deep, INK_HEX, share / 100);
      if (grounds.every((g) => contrastRatio(colour, g) >= AA_TEXT))
        return share;
    }
    return 0;
  };
  return {
    dark: "soft",
    paper: deepShare([PAPER_HEX, PAGE_HEX]),
    pale: deepShare([r.pale]),
  };
}

// Human names as the Assets Library labels them (chapter-primary-colors).
export const RAMP_NAMES = Object.freeze({
  fund: "Fundamentals",
  perc: "Perception",
  move: "Movement",
  lear: "Learning, Cognition & Memory",
  deve: "Development & Degeneration",
});

// Code-side fallback until modules.ramp is populated. Unknown slugs resolve
// to null (neutral :root ramp) rather than guessing.
export const RAMP_BY_SLUG = Object.freeze({
  "the-retina": "perc",
  "foundations-of-neuroscience": "fund",
  "attention-and-working-memory": "lear",
});

export function isRamp(value) {
  return typeof value === "string" && RAMPS.includes(value);
}

/**
 * Resolve the ramp key for a module row (or any object carrying `ramp` /
 * `slug`). Returns one of RAMPS, or null when nothing usable is present —
 * null means "remove the attribute" so the neutral :root ramp applies.
 */
export function rampForModule(module) {
  if (!module || typeof module !== "object") return null;
  if (isRamp(module.ramp)) return module.ramp;
  const bySlug = RAMP_BY_SLUG[module.slug];
  return isRamp(bySlug) ? bySlug : null;
}

/**
 * Apply a module's ramp to an element (the real <html> in the app, a stub in
 * tests). Removing the attribute — rather than setting a sentinel — is what
 * lets :root's neutral ramp take over.
 */
export function applyChapterRamp(module, el = document.documentElement) {
  const value = rampForModule(module);
  if (value === null) {
    el.removeAttribute("data-chapter");
  } else {
    el.setAttribute("data-chapter", value);
  }
  return value;
}

/** Clear the ramp (non-chapter routes, and on entry to any chapter route). */
export function clearChapterRamp(el = document.documentElement) {
  el.removeAttribute("data-chapter");
}

/**
 * Pick the catalog module a route refers to. The reader route carries a slug
 * and loads its content by slug, so the ramp must resolve by slug too —
 * resolving by :number there would let a stale or hand-edited URL paint one
 * module's colour over another's content (last response wins). Only the
 * overview route, which has no slug, resolves by number.
 */
export function moduleForRoute(route, catalog) {
  if (!route || !catalog) return null;
  const params = route.params || {};
  if (route.name === "chapter") {
    return (params.slug && catalog.findBySlug?.(params.slug)) || null;
  }
  if (route.name === "chapter-overview") {
    return (
      (params.number !== undefined && catalog.findByNumber?.(params.number)) ||
      null
    );
  }
  return null;
}
