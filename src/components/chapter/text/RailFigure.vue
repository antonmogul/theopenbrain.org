<script setup>
import { publicAsset } from "@/helper/publicAsset.mjs";
/*
 * RailFigure — a picture on a breakout box's side-scrolling track
 * (OPENBRAIN-194; which figures are drawn this way is helper/railFigure.js).
 *
 * One to three still images as plates, without gallery thumbnails or
 * playback controls. Every plate has a row underneath with its figure
 * number, title and folded legend/credit details (OPENBRAIN-88).
 * Unnumbered Explore images use that same row. The picture itself is the
 * button that opens it full screen (OPENBRAIN-82; Maura, 8 Dec: "make the
 * image itself clickable to go full screen ... including the ones in
 * breakout boxes"); the row has no expand icon.
 *
 * Two layouts, by the box's mode (BreakoutBox provides it as exploreRail):
 * - "track": the plates side by side, as tall as the track allows, the
 *   whole figure centred in the track's height, so a short image (the four
 *   humours' diagram) sits in the middle and not at the top. The track
 *   sizes the figure to its images (fitRailFigures, helper/exploreRail.js:
 *   --rp-figure-w, --rp-plates-h); until it has, the images fit the column
 *   the CSS gives them.
 * - "swipe" (a phone, OPENBRAIN-210; Figma 3889:29968, 30042): every plate
 *   is a whole page as wide as the track. A photograph fills it (cover
 *   crop, held on the image's focal point); line art and diagrams, which
 *   have a white ground, sit centred on a white page with 24px gutters. The
 *   label's row is not here: the box's bar carries it beside its arrows
 *   (BreakoutBox reads it from the plate's data-plate-* attributes), and
 *   opens the legend over the picture.
 *
 * The label's row is under the picture (Maura, 25 Nov, OPENBRAIN-83: "could
 * we always place them at the bottom, like we do on the regular half-and-half
 * screen?"), except on the pinned track, where since OPENBRAIN-211 it is a
 * toolbar over the picture's foot (Figma 3889:28286) and the legend opens
 * over the picture. Every plate has its own row, including unnumbered
 * Explore pictures and each page of a swipe set.
 */
import { computed, inject, ref, unref } from "vue";
import DemoModal from "@/components/chapter/demos/DemoModal.vue";
import FigureImages from "@/components/chapter/Illus/FigureImages.vue";
import {
  plateTone,
  railFigureLabel,
  sampleBorderTone,
} from "@/helper/railFigure";

const props = defineProps({
  /** "FIG E"; empty for a picture with no number. */
  label: { type: String, default: "" },
  /** The figure's title; empty for an Explore part's own picture. */
  title: { type: String, default: "" },
  /** [{ src, alt, caption }], one to three. */
  images: { type: Array, required: true },
  /** The figure's legend, for an image with none of its own. */
  caption: { type: String, default: "" },
  /** The dialog's name when the figure has neither label nor title. */
  name: { type: String, default: "" },
  inline: { type: Boolean, default: false },
});

const boxRail = inject("exploreRail", null);
const mode = computed(() =>
  props.inline ? "flow" : unref(boxRail) || "track"
);

const hasBar = computed(() => !!(props.label || props.title));

const figureName = computed(
  () =>
    [props.label, props.title].filter(Boolean).join(": ") ||
    props.name ||
    props.images[0]?.alt ||
    "Figure"
);
/* Each plate may carry its own figure number (Descartes: D and E). */
const plateLabel = (image) => railFigureLabel(image);
const legendOf = (image) => image?.caption || props.caption || "";
const legends = computed(() => [
  ...new Set(props.images.map(legendOf).filter(Boolean)),
]);
/* "FIG E" as it is said: "Figure E"; "FIG 03" is "Figure 3". */
const spoken = (label) => {
  const [, n] = /^FIG\s+0*(\w+)$/i.exec(String(label || "").trim()) || [];
  return n ? `Figure ${n}` : "";
};
/* The picture's name as a button: "Open Figure E full screen". A plate
   with a number of its own is named by it; plates that share one say
   which image they are. */
function openLabel(image, i) {
  const own = spoken(plateLabel(image));
  if (own) return `Open ${own} full screen`;
  const what = spoken(props.label) || props.title || props.name || "the image";
  return props.images.length > 1
    ? `Open ${what}, image ${i + 1} of ${props.images.length}, full screen`
    : `Open ${what} full screen`;
}

/* Each image's width / height, known once it has loaded: the plates are
   sized by it (the CSS here, and the track's fit). */
const ratios = ref({});
/* What each picture is on a phone's page: "photo" or "art" (railFigure.js). */
const tones = ref({});
function onLoad(i, event) {
  const { naturalWidth: w, naturalHeight: h } = event.target || {};
  if (w > 0 && h > 0) ratios.value = { ...ratios.value, [i]: w / h };
  if (mode.value === "swipe" && event.target && !tones.value[i])
    tones.value = {
      ...tones.value,
      [i]: plateTone(props.images[i], sampleBorderTone(event.target)),
    };
}
const toneOf = (image, i) =>
  tones.value[i] || (image?.focus ? "photo" : undefined);
const plateStyle = (i) =>
  ratios.value[i] ? { "--rf-ratio": String(ratios.value[i]) } : undefined;
/* The tallest image's ratio, once every image has loaded: on the phone's
   pages the row of plates is then as tall as that image and no taller, so
   the label sits under the picture and not at the page's foot. */
const tallest = computed(() => {
  const all = props.images.map((_, i) => ratios.value[i] || 0);
  return all.length && all.every((r) => r > 0) ? Math.min(...all) : 0;
});
const figureStyle = computed(() => ({
  "--rf-count": props.images.length,
  ...(tallest.value ? { "--rf-ratio-min": String(tallest.value) } : {}),
}));

/* Full screen: the book's viewer, on the image that was opened, on the
   ground the chapter's figure pane has (as the figure shell's dialog). */
const root = ref(null);
const shown = ref(false);
const index = ref(0);
const view = ref("single");
const ground = ref("dark");
/* A drag of the track that ends on the picture is not a press. */
let press = null;
function onPressDown(e) {
  press = { x: e.clientX, y: e.clientY };
}
function onPress(i, e) {
  const from = press;
  press = null;
  // A keyboard press has no pointer and no place (detail 0).
  if (from && e?.detail > 0) {
    if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > 8) return;
  }
  open(i);
}
function open(i) {
  const pane = root.value
    ?.closest?.(".chapter-reader")
    ?.querySelector?.(".figure-pane");
  ground.value = pane?.dataset?.ground === "paper" ? "paper" : "dark";
  index.value = i;
  view.value = "single";
  shown.value = true;
}
</script>

<template>
  <figure
    ref="root"
    class="rf"
    :class="[
      `rf--${mode}`,
      {
        'rf--set': images.length > 1,
        'rf--bare': !hasBar,
        'rf--sized': tallest > 0,
      },
    ]"
    :style="figureStyle"
    :data-rail-plates="images.length"
    :aria-label="figureName"
  >
    <div class="rf-plates">
      <div
        v-for="(image, i) in images"
        :key="image.src + i"
        class="rf-plate"
        data-rail-plate
        :data-plate-label="plateLabel(image) || label || undefined"
        :data-plate-name="image.title || title || name || image.alt"
        :data-plate-legend="legendOf(image) || undefined"
        :data-plate-tone="toneOf(image, i)"
        :style="plateStyle(i)"
      >
        <div class="rf-frame">
          <img
            class="rf-img"
            :src="publicAsset(image.src)"
            :alt="image.alt || legendOf(image) || figureName"
            :style="
              image.focus && mode === 'swipe'
                ? { objectPosition: image.focus }
                : undefined
            "
            decoding="async"
            draggable="false"
            @load="onLoad(i, $event)"
          />
          <!-- Over the picture, not around it: the picture keeps its own
               description for a screen reader. -->
          <button
            type="button"
            class="rf-zoom"
            :aria-label="openLabel(image, i)"
            @pointerdown="onPressDown"
            @click="onPress(i, $event)"
          ></button>
        </div>
        <footer
          class="rf-bar"
          :class="{ 'rf-bar--legend': !!legendOf(image) }"
          data-rail-figure-bar
        >
          <p
            class="rf-heading"
            :data-rail-plate-label="plateLabel(image) ? '' : undefined"
          >
            <span v-if="plateLabel(image) || label" class="rf-label">{{
              plateLabel(image) || label
            }}</span>
            <span class="rf-name">{{
              image.title || title || name || image.alt
            }}</span>
          </p>
          <details v-if="legendOf(image)" class="rf-details">
            <summary>
              <span>Legend</span>
              <svg
                width="10"
                height="10"
                viewBox="0 0 10 10"
                fill="none"
                stroke="currentColor"
                stroke-width="1.4"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M2 6.5l3-3 3 3" />
              </svg>
            </summary>
            <p>{{ legendOf(image) }}</p>
          </details>
        </footer>
      </div>
    </div>
    <!-- The legend is read with the figure; sighted readers find it in the
         full-screen view. -->
    <figcaption v-if="legends.length" class="sr-only">
      {{ legends.join(" ") }}
    </figcaption>
    <DemoModal
      :show="shown"
      :title="figureName"
      wide
      :ground="ground"
      @close="shown = false"
    >
      <template v-if="ground === 'dark' && hasBar" #title>
        <span v-if="label" class="rf-fs-label">{{ label }}</span>
        <span class="rf-fs-name">{{ title }}</span>
      </template>
      <div class="rf-full">
        <FigureImages
          v-model:index="index"
          v-model:view="view"
          :images="images"
          :caption="caption"
          :label="label"
          :title="title || name"
          large
        />
      </div>
    </DemoModal>
  </figure>
</template>

<style scoped>
.rf {
  display: flex;
  flex-direction: column;
  justify-content: center;
  box-sizing: border-box;
  height: 100%;
  min-width: 0;
  min-height: 0;
  margin: 0;
  color: var(--bx-ink, rgb(var(--color-ink)));
}
.rf-bar {
  position: relative;
  flex: none;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 0.5rem;
  align-items: start;
  width: 100%;
  padding-top: 0.75rem;
}
.rf-bar--legend {
  grid-template-columns: auto minmax(0, 1fr) 4.75rem;
}
.rf-heading {
  display: contents;
  min-width: 0;
  margin: 0;
  font-family: var(--font-mono);
  line-height: 1.3;
  text-transform: uppercase;
}
.rf-label {
  grid-area: 1 / 1;
  min-width: 3.125rem;
  flex: none;
  font-size: var(--figure-bar-size);
  letter-spacing: 0.12em;
  color: var(--bx-fig-label, var(--figure-label-paper));
}
.rf-name {
  grid-area: 1 / 2;
  font-size: var(--figure-bar-size);
  letter-spacing: 0.06em;
}
.rf-details summary:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -2px;
}
.rf-details {
  grid-area: 2 / 2 / auto / -1;
  font: 400 var(--figure-bar-size) / 1.4 var(--font-mono);
}
.rf-details summary {
  position: absolute;
  grid-area: auto;
  top: 4px;
  right: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  cursor: pointer;
  height: 28px;
  margin: 0 -0.5rem 0 0;
  padding: 0 0.5rem;
  list-style: none;
  border: 1px solid transparent;
  font: 600 var(--figure-bar-size) / 1 var(--font-mono);
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--bx-ink-soft, currentColor);
}
.rf-details summary::-webkit-details-marker {
  display: none;
}
.rf-details summary:hover {
  background: var(--bx-wash, rgb(var(--color-ink) / 0.06));
  color: var(--bx-ink, currentColor);
}
.rf-details[open] summary {
  color: var(--bx-legend-lit, currentColor);
}
.rf-details[open] summary svg {
  transform: rotate(180deg);
}
.rf-details p {
  margin: 0;
  max-height: 12rem;
  overflow-y: auto;
}
/* A picture with no label takes the label's column too. A plate that has
   a number of its own (Descartes: D and E) keeps it clear of its name,
   though the figure itself has none. */
.rf--bare .rf-heading:not([data-rail-plate-label]) .rf-name {
  grid-column: 1 / 3;
}
.rf-plates {
  display: flex;
  flex: 1 1 0;
  align-items: center;
  justify-content: center;
  gap: var(--rf-gap, 1rem);
  min-height: 0;
  max-height: 100%;
}
/* The footer can grow after fitting (fonts or opening a credit). Let the
   image give up height immediately, before the next rail measurement. */
.rf[data-rail-fitted] .rf-plates {
  flex: 0 1 auto;
}
.rf-plate {
  display: flex;
  flex-direction: column;
  justify-content: center;
  flex: calc(var(--rf-ratio, 1) * 100) 1 0;
  min-width: 0;
  min-height: 0;
  max-height: 100%;
}
.rf-frame {
  position: relative;
  width: 100%;
  min-height: 0;
  aspect-ratio: var(--rf-ratio, 1);
  max-height: var(--rp-plates-h, 100%);
}
/* The picture is pressed to open it full screen: a button over the whole
   frame, with nothing drawn until it has focus. */
.rf-zoom {
  position: absolute;
  inset: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  cursor: zoom-in;
}
.rf-zoom:focus-visible {
  outline: 3px solid var(--bx-fig-label, currentColor);
  outline-offset: -3px;
}
.rf-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.rf.rf--swipe {
  width: calc(var(--rf-count, 1) * 100cqw);
}
.rf--swipe .rf-plates {
  gap: 0;
}
.rf--swipe .rf-plate {
  box-sizing: border-box;
  flex: 1 1 0;
}
/* ── A phone's page (OPENBRAIN-210), clearly apart from the track's rules
   above: the plate is the whole page and the box's bar lies over its foot
   (--bx-bar-h, BreakoutBox). */
.rf--swipe .rf-plates {
  flex: 1 1 auto;
  align-items: stretch;
  height: 100%;
  max-height: none;
}
.rf--swipe .rf-plate {
  position: relative;
  justify-content: stretch;
  height: 100%;
  max-height: none;
  padding: 0;
  background: rgb(var(--color-dark-surface));
}
.rf--swipe .rf-plate[data-plate-tone="photo"] {
  background: #000;
}
.rf--swipe .rf-plate[data-plate-tone="art"] {
  background: #fff;
}
.rf--swipe .rf-frame {
  position: absolute;
  inset: 0;
  width: auto;
  aspect-ratio: auto;
  max-height: none;
}
.rf--swipe .rf-plate[data-plate-tone="art"] .rf-frame {
  inset: 24px 24px calc(var(--bx-bar-h, 71px) + 24px);
}
.rf--swipe .rf-img {
  object-fit: cover;
  object-position: center;
}
.rf--swipe .rf-plate:not([data-plate-tone]) .rf-img {
  opacity: 0;
}
.rf--swipe .rf-plate[data-plate-tone="art"] .rf-img {
  object-fit: contain;
}
.rf--swipe .rf-bar {
  display: none;
}
.rf--flow {
  height: auto;
}
.rf--flow .rf-plates {
  flex: none;
}
.rf--flow .rf-bar {
  box-sizing: border-box;
  padding: 0.75rem;
}

/* ── On the pinned track (desktop, OPENBRAIN-211) ────────────────────────
   Maura's Figma 3889:28286 and 3889:28385: the label is not a row under
   the picture but a 52px toolbar over its foot, on a gradient: the figure
   number, the name, and a chevron with no word (the control keeps its
   name, "Legend", for assistive technology). The legend opens over the
   picture's foot, above the toolbar. The picture takes the whole height,
   so the track fits it larger (fitPlates); the press-to-open-full-screen
   button still covers all of it, as the toolbar takes no clicks but its
   own chevron and an open legend. The phone's swipe pages are untouched. */
.rf--track .rf-plates {
  gap: var(--rf-gap, clamp(1.5rem, 3vw, 2.75rem));
}
.rf--track .rf-plate {
  position: relative;
}
.rf--track .rf-bar {
  position: absolute;
  inset: auto 0 0;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
  min-height: 52px;
  padding: 12px 14px;
  background: linear-gradient(
    to bottom,
    rgb(var(--color-topbar) / 0),
    rgb(var(--color-topbar) / 0.86) 70%
  );
  color: #fff;
  pointer-events: none;
}
.rf--track .rf-label {
  min-width: 50px;
  font-weight: 600;
  color: var(--bx-fig-label, var(--figure-label-dark));
}
.rf--track .rf-name {
  flex: 1 1 0;
  min-width: 0;
  font-weight: 600;
}
.rf--track .rf-details {
  flex: none;
  margin-left: auto;
  font: 600 var(--figure-bar-size) / 1.45 var(--font-mono);
}
.rf--track .rf-details summary {
  position: static;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin: -8px -8px -8px 0;
  padding: 0;
  color: #fff;
  pointer-events: auto;
}
.rf--track .rf-details summary:hover {
  background: rgb(255 255 255 / 0.18);
  color: #fff;
}
.rf--track .rf-details[open] summary {
  color: #fff;
}
.rf--track .rf-details summary > span {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
.rf--track .rf-details p {
  position: absolute;
  inset: auto 0 100%;
  box-sizing: border-box;
  max-height: 12rem;
  padding: 12px 14px;
  background: rgb(var(--color-topbar) / 0.88);
  font-weight: 400;
  letter-spacing: 0.02em;
  text-transform: none;
  pointer-events: auto;
}

/* Full screen. */
.rf-full {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 1.25rem;
  box-sizing: border-box;
}
.rf-fs-label,
.rf-fs-name {
  font-family: var(--font-mono);
  font-weight: 600;
  line-height: 1.3;
  text-transform: uppercase;
}
.rf-fs-label {
  margin-right: 0.75rem;
  font-size: var(--figure-bar-size);
  letter-spacing: 0.12em;
  color: var(--figure-label-dark);
}
.rf-fs-name {
  font-size: var(--figure-bar-size);
  letter-spacing: 0.06em;
}

@media print {
  .rf {
    height: auto;
    width: auto;
  }
  .rf-plates {
    container-type: normal;
    flex: none;
  }
  .rf-plate {
    height: auto;
  }
  .rf-frame {
    width: 100%;
    max-height: none;
  }
}
</style>
