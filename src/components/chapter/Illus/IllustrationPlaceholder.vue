<script setup>
// Typed figure/diagram placeholder for the left illustration column.
//
// Fills the figure pane with a framed "diagram container": a toolbar (figure
// label + name, and a fullscreen-expand button unless the figure is still
// pictures, which open full screen when they are pressed: OPENBRAIN-82) and
// the diagram area. While a chapter's figures have no real artwork yet,
// the diagram area shows a labelled placeholder ("Artwork pending"). The shell
// is what every real diagram slots into: once the row carries artwork
// (config.images, or image_file_url for a single image; see
// helper/figureCycle.js) the same frame shows it, as a gallery when there are
// several (OPENBRAIN-41, OPENBRAIN-97). IllustrationsComp routes both states
// here.
//
// Expected props on `animation` (spread from animations.config in useAnimations.js):
//   placeholder: true        — routes IllustrationsComp here
//   figureNumber: 3          — "FIG 03" toolbar label (number | box letter)
//   diagramType: "photo"     — one of DIAGRAM_TYPES; renders a type chip
//   title: "Edwin Smith papyrus"  — diagram name in the toolbar + frame
//   description / caption    — optional supporting line
//   note                     — optional production note (what art to source)
//   images: [{ src, caption?, alt?, focus? }]  — real artwork; replaces the
//                              placeholder. An image's own focus ("50% 30%")
//                              is what its gallery thumbnail and a video's
//                              poster keep when they crop it (OPENBRAIN-87)
//   galleryStart: "grid" | "single"    — a set's opening view (else by its size)
//   tintFade: true           — in the pane, its photographs open washed in
//                              the chapter colour and clear with the scroll
//                              (OPENBRAIN-80, helper/figureTint.js)
//   fill: true, focus: "50% 15%" — in the pane, a single picture or film
//                              covers the whole pane above the toolbar row,
//                              cropped around the focal point (OPENBRAIN-84,
//                              figureFill in helper/figureCycle.js)
//
// The legend is folded behind a "Legend" control wherever the figure is
// shown, so the artwork gets the room and legends of different lengths never
// move it. It stays in the document while folded, so screen readers read it
// with the figure.
//   In the pane (OPENBRAIN-177) the control is on the toolbar: a hover or
//   focus floats the legend over the edge of the artwork for a look, a
//   click keeps it under the title.
//   In the text column and in a breakout box (OPENBRAIN-190; Stuart on his
//   phone, 12 Nov) the control sits under the artwork and a tap opens the
//   legend below it, so nothing above it moves.
// Kept open, a gallery's legend is as tall as its longest one (the others
// lie unseen in the same grid cell), so stepping through the images moves
// neither the image, the arrows, the thumbnails nor the controls.
import { ref, computed, inject, nextTick, useId } from "vue";
import ScrollTrigger from "gsap/ScrollTrigger";
import DemoModal from "@/components/chapter/demos/DemoModal.vue";
import FigureImages from "@/components/chapter/Illus/FigureImages.vue";
import {
  figureFill,
  figureImages,
  figureIsStills,
  galleryStartView,
} from "@/helper/figureCycle";
import { useFigureLegend } from "@/composables/useFigureLegend";
import { railFigureLabel } from "@/helper/railFigure";
import {
  FIGURE_TINT,
  imageTakesTint,
  wantsTintFade,
} from "@/helper/figureTint";
import { reducedMotionPreferred } from "@/helper/readerJump";

const props = defineProps({
  animation: { type: Object, required: true },
  /* Rendered in the text column (IllustrationInline), where the shell takes
     the height its content needs rather than filling a fixed pane. */
  inline: { type: Boolean, default: false },
  /* The pane is showing this figure as its section's card (SectionCards'
     hand-over): its art box opens in the chapter's colour. See `veiled`. */
  sectionWash: { type: Boolean, default: false },
  /* An image in the text with no number or title of its own (InlineImages,
     OPENBRAIN-70): no toolbar row. Its legend's control is in a row under
     the artwork (with the expand button, for a film). Only with `inline`. */
  bare: { type: Boolean, default: false },
});

// A breakout box is its own column: the figure keeps to it, and its title
// and legend start at the column's edge (see the styles).
const inBreakoutBox = inject("breakoutBox", false);

const DIAGRAM_TYPES = {
  photo: { label: "Photo", glyph: "▣" },
  portrait: { label: "Portrait", glyph: "☺" },
  manuscript: { label: "Manuscript", glyph: "✎" },
  diagram: { label: "Diagram", glyph: "◫" },
  illustration: { label: "Illustration", glyph: "✦" },
  map: { label: "Map", glyph: "⊕" },
  interactive: { label: "Interactive", glyph: "⊙" },
  chart: { label: "Chart", glyph: "▤" },
  // A video still to come, e.g. an interview the manuscript marks
  // (OPENBRAIN-107).
  video: { label: "Video", glyph: "▶" },
};

const type = computed(
  () => DIAGRAM_TYPES[props.animation.diagramType] || DIAGRAM_TYPES.diagram
);

// "FIG 03" (numeric, zero-padded) or "FIG A" (box letter).
const figureLabel = computed(() => railFigureLabel(props.animation) || "FIG");

const title = computed(() => props.animation.title || "Untitled figure");
// The fullscreen dialog's name: a bare image has neither label nor title.
const dialogLabel = computed(() => (props.bare ? "" : figureLabel.value));
const dialogName = computed(() => (props.bare ? "Illustration" : title.value));
const images = computed(() => figureImages(props.animation));
// Still pictures open full screen when they are pressed (FigureImages'
// `zoomable`), so the row has no expand button; a figure with a film in it,
// and one whose artwork is still to come, keeps the button (OPENBRAIN-82).
const pressToExpand = computed(() => figureIsStills(images.value));
const caption = computed(
  () => props.animation.caption || props.animation.description || ""
);
// A figure that fills the pane (config.fill): its focal point, or "". Never
// in the text column, and the fullscreen dialog is not told about it.
const fill = computed(() => (props.inline ? "" : figureFill(props.animation)));
/*
 * The section opener's wash (Maura, 26 Nov, OPENBRAIN-93). A figure that is
 * also its section's card opens with its whole art box in the chapter's
 * colour: a white ground under the picture and the chapter colour over it,
 * multiplied, so a cutout (the trepanned skull) stands on a full field of
 * colour instead of being tinted alone on the dark pane. The two layers
 * clear together with the scroll and leave the picture on the pane's
 * ground; the picture itself is never touched, so it cannot move.
 *
 * Both carry `data-figure-wash`, which is all the pane's scroll driver
 * looks for (useFigureTint): it writes one opacity to every such element,
 * and each takes the opacity of the moment as it mounts. Like the washed
 * copy before it, there is none without the pane or under reduced motion.
 */
const tint = inject(FIGURE_TINT, null);
const veiled = computed(
  () =>
    props.sectionWash &&
    !props.inline &&
    !!tint &&
    images.value.length === 1 &&
    imageTakesTint(images.value[0]) &&
    !reducedMotionPreferred()
);
const primeVeil = (el) => {
  if (el && tint) el.style.opacity = String(tint.current());
};
// The gallery's current image and view (all the images, or one), shared by
// the pane and the fullscreen dialog so expanding opens on the same plate
// in the same view (OPENBRAIN-144, OPENBRAIN-177).
const galleryIndex = ref(0);
// Empty until the reader chooses a view: until then the set's opening view
// stands, the same rule the gallery itself applies.
const galleryView = ref("");
const shownGalleryView = computed(
  () =>
    galleryView.value ||
    galleryStartView(images.value.length, props.animation.galleryStart)
);

// The legend sits with the title (OPENBRAIN-138): the shown image's own
// caption, else the figure's; over the grid of all the images, the figure's.
const legend = computed(() => {
  if (images.value.length > 1 && shownGalleryView.value === "grid")
    return caption.value;
  return (
    (images.value[galleryIndex.value] || images.value[0])?.caption ||
    caption.value
  );
});

// The legend folds away behind its control (useFigureLegend, shared with
// the figure widgets' own toolbar row). A click keeps it (`pinned`), and
// the choice stays while the reader steps through a gallery. In the pane a
// hover or keyboard focus is a look (`peek`): the legend floats over the
// edge of the artwork and nothing moves, and kept open it takes its place
// under the title, as the redesign draws it. In the text column there is no
// look: the legend opens under the artwork on a tap.
const inPane = computed(() => !props.inline);
const barLegend = computed(
  () => inPane.value || (inBreakoutBox && !props.bare)
);
const legendId = `fig-legend-${useId()}`;
// In the text column the legend is part of the page, so opening it moves
// what follows: scroll-linked figures re-measure, as for an Explore card.
function pageMoved() {
  if (props.inline) nextTick(() => ScrollTrigger.refresh());
}
const {
  pinned: legendPinned,
  peek: legendPeek,
  folded: legendFolded,
  floating: legendFloats,
  open: legendOpen,
  onHover: onLegendHover,
  onLeave: onToolbarLeave,
  onFocus: onLegendFocus,
  toggle: toggleLegend,
  close: closeLegend,
} = useFigureLegend({ floats: () => inPane.value, onMove: pageMoved });
// The other legends of a gallery, laid under the shown one while it is kept
// open: the box is then as tall as the longest, whichever image is showing.
const legendSizers = computed(() => {
  if (!legendPinned.value || images.value.length < 2) return [];
  const all = new Set(
    images.value.map((image) => image.caption || caption.value)
  );
  all.add(caption.value);
  all.delete(legend.value);
  all.delete("");
  return [...all];
});

// Fullscreen expand — overlay the diagram over the whole viewport. The
// dialog keeps the ground the chapter's figure pane has (OPENBRAIN-177):
// dark, as the History redesign draws its figures, unless the chapter's
// art was drawn for paper (figurePaneGround; the pane says so itself, and
// a figure in the text column or a breakout box asks its reader's pane).
const shellElement = ref(null);
const isFullscreen = ref(false);
const dialogGround = ref("dark");
function paneGround() {
  const element = shellElement.value;
  const pane =
    element?.closest?.(".figure-pane") ||
    element?.closest?.(".chapter-reader")?.querySelector?.(".figure-pane");
  return pane?.dataset?.ground === "paper" ? "paper" : "dark";
}
function openFullscreen() {
  // A playing film must stay in its original iframe: the gallery dialog
  // mounts another viewer, starting at the poster (and two players can
  // then play at once). The Fullscreen API enlarges this frame in place,
  // just as YouTube's own control does. Before playback, the gallery
  // still opens in the book's dialog, with its legend and other images.
  const player = shellElement.value?.querySelector(
    ".ve iframe, .ve video"
  )?.parentElement;
  if (player?.requestFullscreen) {
    try {
      const request = player.requestFullscreen();
      request?.catch(() => console.warn("Video fullscreen was unavailable"));
    } catch {
      console.warn("Video fullscreen was unavailable");
    }
    return;
  }
  openDialog();
}
// The book's own dialog, and never the browser's full screen: what a press
// on a still picture opens.
let pressedPicture = null;
function openDialog() {
  const from = document.activeElement;
  pressedPicture =
    from?.classList?.contains("figimg-zoom") &&
    shellElement.value?.contains(from)
      ? from
      : null;
  dialogGround.value = paneGround();
  isFullscreen.value = true;
}
// The dialog hands focus back to what opened it, if that is still there.
// "View all" in the dialog turns the pane to its grid too, and the picture's
// button goes with the picture: focus then returns to the picture now on
// show, or to the control that brings one back. Not decided by where focus
// is at this moment: the dialog is still fading out with focus inside it.
async function closeFullscreen() {
  isFullscreen.value = false;
  const opener = pressedPicture;
  pressedPicture = null;
  if (!opener) return;
  await nextTick();
  if (opener.isConnected) return;
  shellElement.value
    ?.querySelector(".figimg-zoom, .figimg-all, .figimg-tile.is-current")
    ?.focus({ preventScroll: true });
}
</script>

<template>
  <div ref="shellElement" class="fig-pane pointer-events-auto">
    <!-- Diagram container: toolbar + diagram area -->
    <figure
      class="fig-shell"
      :class="{
        'fig-shell--inline': inline,
        'fig-shell--boxed': inline && inBreakoutBox,
        'fig-shell--fill': !!fill,
        'fig-shell--leborgne': animation.id === 'animationFoundationsFig9',
      }"
    >
      <header
        v-if="!bare"
        class="fig-toolbar"
        :class="{
          'fig-toolbar--pane': inPane,
          'fig-toolbar--folded': legendFloats,
          'fig-toolbar--plain': pressToExpand,
        }"
        @pointerleave="onToolbarLeave"
        @keydown.esc="closeLegend"
      >
        <div class="fig-toolbar-left">
          <!-- pointerover, not pointerenter: on the dark pane the heading
               has no box of its own (display: contents). -->
          <p class="fig-heading" @pointerover="onLegendHover">
            <span class="fig-label">{{ figureLabel }}</span>
            <span class="fig-name">{{ title }}</span>
          </p>
        </div>
        <button
          v-if="!pressToExpand"
          class="fig-fs-btn"
          type="button"
          title="Expand to full screen"
          aria-label="Expand to full screen"
          @click="openFullscreen"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            stroke-width="1.4"
            stroke-linecap="round"
          >
            <path d="M1 5V1h4M13 5V1H9M1 9v4h4M13 9v4H9" />
          </svg>
        </button>
        <template v-if="barLegend && images.length && legend">
          <button
            type="button"
            class="fig-legend-btn"
            :class="{ 'is-lit': legendOpen }"
            :aria-expanded="legendPinned ? 'true' : 'false'"
            :aria-controls="legendId"
            :title="legendPinned ? 'Hide the legend' : 'Show the legend'"
            @click="toggleLegend"
            @pointerover="onLegendHover"
            @focus="onLegendFocus"
            @blur="legendPeek = false"
          >
            <span class="fig-legend-word">Legend</span>
            <svg
              class="fig-legend-caret"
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
          </button>
          <figcaption
            :id="legendId"
            class="fig-legend"
            :class="{
              'fig-legend--folds': legendFolded,
              'fig-legend--reserve': legendSizers.length,
              'is-open': legendOpen,
            }"
          >
            <span class="fig-legend-text">{{ legend }}</span>
            <span
              v-for="text in legendSizers"
              :key="text"
              class="fig-legend-sizer"
              aria-hidden="true"
              >{{ text }}</span
            >
          </figcaption>
        </template>
      </header>

      <!-- Diagram area: the artwork, or a placeholder until it lands -->
      <div
        class="fig-area"
        :class="{
          'fig-area--art': images.length,
          'fig-area--fill': fill,
          'fig-area--veiled': veiled,
        }"
      >
        <span
          v-if="veiled"
          :ref="primeVeil"
          class="fig-veil fig-veil--ground"
          data-figure-wash
          aria-hidden="true"
        ></span>
        <FigureImages
          v-if="images.length"
          :images="images"
          :caption="caption"
          :label="dialogLabel"
          :title="bare ? '' : title"
          v-model:index="galleryIndex"
          v-model:view="galleryView"
          :start="animation.galleryStart || ''"
          :fit="!inline"
          :suspended="isFullscreen"
          :wash="!inline && !sectionWash && wantsTintFade(animation)"
          :fill="fill"
          :paper-blend="animation.paperBlend === true"
          :grid-controls="inline"
          zoomable
          @zoom="openDialog"
          :data-section-zoom="veiled ? '' : undefined"
          :style="
            veiled ? { '--section-zoom': 1 + 0.08 * tint.current() } : undefined
          "
          legend-above
        />
        <div v-else class="fig-placeholder">
          <span class="fig-type-chip">
            <span aria-hidden="true">{{ type.glyph }}</span> {{ type.label }}
          </span>
          <span class="fig-glyph" aria-hidden="true">{{ type.glyph }}</span>
          <p class="fig-title">{{ title }}</p>
          <p v-if="caption" class="fig-caption">{{ caption }}</p>
          <p class="fig-status">Artwork pending</p>
          <p v-if="animation.note" class="fig-note">
            <span class="note-tag">NOTE</span> {{ animation.note }}
          </p>
        </div>
        <!-- After the artwork's v-if / v-else pair, never between them. -->
        <span
          v-if="veiled"
          :ref="primeVeil"
          class="fig-veil fig-veil--colour"
          data-figure-wash
          aria-hidden="true"
        ></span>
      </div>

      <!-- In the text column: the legend's control under the artwork, and
           the legend under it once it is opened. -->
      <div
        v-if="
          inline &&
          !barLegend &&
          images.length &&
          (legend || (bare && !pressToExpand))
        "
        class="fig-legend-row"
        :class="{ 'fig-legend-row--bare': bare && !pressToExpand }"
        @keydown.esc="closeLegend"
      >
        <button
          v-if="legend"
          type="button"
          class="fig-legend-btn"
          :aria-expanded="legendPinned ? 'true' : 'false'"
          :aria-controls="legendId"
          @click="toggleLegend"
        >
          <span>Legend</span>
          <svg
            class="fig-legend-caret"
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
        </button>
        <button
          v-if="bare && !pressToExpand"
          class="fig-fs-btn"
          type="button"
          title="Expand to full screen"
          aria-label="Expand to full screen"
          @click="openFullscreen"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            stroke-width="1.4"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M1 5V1h4M13 5V1H9M1 9v4h4M13 9v4H9" />
          </svg>
        </button>
        <figcaption
          v-if="legend"
          :id="legendId"
          class="fig-legend"
          :class="{
            'fig-legend--folds': legendFolded,
            'fig-legend--reserve': legendSizers.length,
          }"
        >
          <span class="fig-legend-text">{{ legend }}</span>
          <span
            v-for="text in legendSizers"
            :key="text"
            class="fig-legend-sizer"
            aria-hidden="true"
            >{{ text }}</span
          >
        </figcaption>
      </div>
    </figure>

    <!-- The shared reader dialog owns scroll lock, focus and navigation. -->
    <DemoModal
      :show="isFullscreen"
      :title="[dialogLabel, dialogName].filter(Boolean).join(': ')"
      wide
      :ground="dialogGround"
      @close="closeFullscreen"
    >
      <!-- On the dark ground the heading is the pane's toolbar: the label
           in the chapter's colour, then the title, both mono. -->
      <template v-if="dialogGround === 'dark'" #title>
        <span v-if="dialogLabel" class="fs-label">{{ dialogLabel }}</span>
        <span class="fs-name">{{ dialogName }}</span>
      </template>
      <div class="fs-content">
        <div
          class="fig-area fs-area"
          :class="{ 'fig-area--art': images.length }"
        >
          <FigureImages
            v-if="images.length"
            :images="images"
            :caption="caption"
            :label="dialogLabel"
            :title="bare ? '' : title"
            v-model:index="galleryIndex"
            v-model:view="galleryView"
            :start="animation.galleryStart || ''"
            :paper-blend="
              animation.paperBlend === true && dialogGround === 'paper'
            "
            large
          />
          <div v-else class="fig-placeholder">
            <span class="fig-type-chip">
              <span aria-hidden="true">{{ type.glyph }}</span>
              {{ type.label }}
            </span>
            <span class="fig-glyph fs-glyph" aria-hidden="true">{{
              type.glyph
            }}</span>
            <p class="fig-title fs-title">{{ title }}</p>
            <p v-if="caption" class="fig-caption">{{ caption }}</p>
            <p class="fig-status">Artwork pending</p>
          </div>
        </div>
      </div>
    </DemoModal>
  </div>
</template>

<style scoped>
/* Pane wrapper — fill the whole figure column, edge to edge */
.fig-pane {
  width: 100%;
  height: 100%;
  font-family: var(--font-mono);
  display: flex;
}

/* Diagram container fills the pane edge-to-edge — no detached frame or radius.
   The prose column's own left border provides the divider between the panes. */
.fig-shell {
  flex: 1;
  margin: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: rgb(var(--color-paper));
  overflow: hidden;
}
/* In the text column the figure has no frame of its own: no surface, and
   below the two-column reader it runs edge to edge, the title and legend
   kept on the prose's gutters (OPENBRAIN-138; the rules are with the
   toolbar's, below, which they must follow). */
.fig-shell--inline {
  background: transparent;
  overflow: visible;
}

/* Toolbar */
.fig-toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  align-items: flex-start;
  padding: 0.875rem 0.875rem 0.75rem;
  flex-shrink: 0;
  /* A long legend (Figure 6's runs to 900 characters) scrolls rather than
     squeezing the artwork out of the pane. */
  max-height: 45%;
  overflow-y: auto;
}
.fig-shell--inline .fig-toolbar {
  max-height: none;
  padding-inline: 0;
}
/* Below the two-column reader the figure runs the page's full width,
   centred, and its title and legend start where the text does
   (OPENBRAIN-195; Stuart on his phone, 13 Nov: "the word 'FIG' … a tiny bit
   too close to the left-most side" and "many figures hug the left side,
   instead of being centered").
   - The shell is a flex item, and one that may shrink was squeezed back to
     the column's width plus its negative margin: 375px of a 390px screen,
     starting at the left edge. `flex: none` keeps the width it is given.
   - The title's and the legend's side padding is the text column's own
     (TextComp .ml-text: --narrow-gutter from 768px, 0.9375rem on a phone),
     not the two-column reader's gutters; and these rules come after the
     toolbar's `padding-inline: 0` above, which used to win and left "FIG"
     on the edge of the screen.
   In a breakout box the figure keeps to the box's column (RailPart and
   ExploreCard size it), so its title and legend have no side padding: the
   legend's control used to start a gutter in from the label above it. */
@media (max-width: 1023px) {
  .fig-shell--inline {
    flex: none;
    width: var(--app-w, 100vw);
    margin-left: calc(50% - var(--app-w, 100vw) / 2);
  }
  .fig-shell--inline .fig-toolbar,
  .fig-shell--inline .fig-legend-row {
    padding-inline: var(--narrow-gutter, 0.9375rem);
  }
  .fig-shell--boxed .fig-toolbar,
  .fig-shell--boxed .fig-legend-row {
    padding-inline: 0;
  }
}
/* In the pane the legend is folded behind its control (OPENBRAIN-177), so
   the toolbar is one row and the artwork has the rest. While folded the
   toolbar is the floating panel's containing block and must not clip it;
   with the legend kept open it is the scrolling toolbar above again. */
.fig-toolbar--pane {
  grid-template-columns: minmax(0, 1fr) auto auto;
}
.fig-toolbar--folded {
  position: relative;
  max-height: none;
  overflow: visible;
}
.fig-legend-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  height: 28px;
  padding: 0 0.5rem;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: transparent;
  color: rgb(var(--color-ink));
  font-family: var(--font-mono);
  font-size: var(--figure-bar-size);
  font-weight: 600;
  line-height: 1;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  cursor: pointer;
  flex-shrink: 0;
  transition:
    border-color 0.12s ease,
    background 0.12s ease,
    color 0.12s ease;
}
.fig-legend-btn:hover {
  border-color: rgb(var(--color-ink));
  background: rgb(var(--color-ink) / 0.04);
}
.fig-legend-btn:focus-visible,
.fig-fs-btn:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}
/* Kept open in a gallery: the shown legend and every other one in the same
   cell, so the box is the longest one's height and stepping moves nothing. */
.fig-legend--reserve {
  display: grid;
}
.fig-legend--reserve > * {
  grid-area: 1 / 1;
}
.fig-legend-sizer {
  visibility: hidden;
}
/* In the text column: the control under the artwork, the legend under it.
   The control takes the ink it is given, so it reads on paper and in a
   dark or coloured breakout box alike. */
.fig-legend-row {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.5rem;
  padding-top: 0.5rem;
}
.fig-legend-row .fig-legend-btn {
  border-color: color-mix(in srgb, currentColor 28%, transparent);
  color: inherit;
}
.fig-legend-row .fig-legend-btn:hover {
  border-color: currentColor;
  background: color-mix(in srgb, currentColor 8%, transparent);
}
/* A finger needs 44px. */
@media (pointer: coarse) {
  .fig-legend-row .fig-legend-btn {
    height: 2.75rem;
    padding: 0 0.75rem;
  }
}
/* A bare film (no toolbar): the legend's control and the expand button
   share the row under the artwork, the legend under both when open. A
   bare still has no expand button, so its row is the legend's alone. */
.fig-legend-row--bare {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
}
.fig-legend-row--bare .fig-legend-btn {
  grid-column: 1;
  justify-self: start;
}
.fig-legend-row--bare .fig-fs-btn {
  grid-column: 2;
  border-color: color-mix(in srgb, currentColor 28%, transparent);
  color: inherit;
}
@media (pointer: coarse) {
  .fig-legend-row--bare .fig-fs-btn {
    width: 2.75rem;
    height: 2.75rem;
  }
}
.fig-legend-caret {
  transition: transform 0.16s ease;
}
/* The base caret opens below the inline artwork. The pane overrides it
   below to open upwards from the shared toolbar at the artwork's foot. */
.fig-legend-btn .fig-legend-caret {
  transform: rotate(180deg);
}
.fig-legend-btn[aria-expanded="true"] .fig-legend-caret {
  transform: none;
}
/* Folded: out of sight, still in the document for assistive technology. */
.fig-legend--folds:not(.is-open) {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
/* Open: a panel over the edge of the artwork, as wide as the pane. A long
   legend (Figure 6's run to 900 characters) scrolls inside it. It takes no
   grid area: an absolutely placed grid item measures from its area, and
   this one must measure from the whole toolbar. */
.fig-legend--folds.is-open {
  position: absolute;
  grid-area: auto;
  z-index: 3;
  top: 100%;
  left: 0;
  right: 0;
  width: auto;
  max-height: min(18rem, 45vh);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0.75rem 0.875rem;
  border-bottom: 1px solid rgb(var(--color-line));
  background: rgb(var(--color-paper) / 0.97);
  animation: fig-legend-in 0.16s ease;
}
@keyframes fig-legend-in {
  from {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  :root:not([data-reduce-motion="0"]) .fig-legend--folds.is-open {
    animation: none;
  }
  :root:not([data-reduce-motion="0"]) .fig-legend-caret {
    transition: none;
  }
}
.fig-toolbar-left {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  min-width: 0;
}
.fig-heading {
  display: flex;
  align-items: baseline;
  gap: 0.625rem;
  min-width: 0;
  margin: 0;
}
.fig-legend {
  margin: 0;
  grid-column: 1 / -1;
  width: 100%;
  font-family: var(--font-body);
  font-size: var(--ui-size-13);
  line-height: 1.45;
  color: rgb(var(--color-mute));
}
/* The label, the title and the legend's control are one size
   (--figure-bar-size), and the label is in the chapter's colour, at the
   step that reads on the ground it is on (--figure-label, index.css;
   OPENBRAIN-82, Maura, 8 Dec). In the text column that ground is paper. */
.fig-label {
  font-size: var(--figure-bar-size);
  text-transform: uppercase;
  letter-spacing: 0.12em;
  color: var(--figure-label, var(--figure-label-paper));
  flex-shrink: 0;
}
.fig-name {
  font-size: var(--figure-bar-size);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: rgb(var(--color-ink));
}
.fig-fs-btn {
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: transparent;
  color: rgb(var(--color-ink));
  cursor: pointer;
  flex-shrink: 0;
  transition:
    border-color 0.12s ease,
    background 0.12s ease;
}
.fig-fs-btn:hover {
  border-color: rgb(var(--color-ink));
  background: rgb(var(--color-ink) / 0.04);
}

/* Diagram area — fills remaining height; placeholder centered within */
.fig-area {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.25rem;
}
/* With artwork the viewer owns the whole area, edge to edge. */
.fig-area--art {
  align-items: stretch;
  padding: 0;
}
.fs-area.fig-area--art {
  padding: 1.25rem;
}
/* The section opener's wash (OPENBRAIN-93): two layers the size of the art
   box, padding included, so the colour reaches the pane's edges whatever
   margins the picture keeps. The white ground goes under the picture and
   the chapter colour over it, multiplied: white turns into the colour,
   the picture's darks stay dark. `isolation` makes the art box the whole
   of what the colour multiplies with, so the result is the same on any
   ground and while the shell itself is fading in. Only their opacity ever
   changes (useFigureTint), and they start cleared. */
.fig-area--veiled {
  position: relative;
  isolation: isolate;
}
.fig-area--veiled > [data-section-zoom] {
  transform: scale(var(--section-zoom, 1));
  transform-origin: 50% 40%;
  will-change: transform;
}
.fig-veil {
  position: absolute;
  inset: 0;
  opacity: 0;
  pointer-events: none;
  will-change: opacity;
}
.fig-veil--ground {
  z-index: -1;
  background: #fff;
}
.fig-veil--colour {
  z-index: 1;
  background: rgb(var(--color-chapter));
  mix-blend-mode: multiply;
}
.fig-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 0.625rem;
  max-width: 420px;
}
.fig-type-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3125rem;
  font-size: 0.65625rem;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: rgb(var(--color-accent));
  border: 1px solid rgb(var(--color-accent) / 0.5);
  border-radius: var(--radius-control);
  padding: 0.1875rem 0.5625rem;
}
.fig-glyph {
  font-size: 3.125rem;
  line-height: 1;
  color: rgb(var(--color-mute) / 0.5);
  margin-top: 0.375rem;
}
.fig-title {
  font-family: var(--font-body);
  font-size: var(--ui-size-20);
  font-weight: 500;
  line-height: 1.2;
  letter-spacing: -0.01em;
  color: rgb(var(--color-ink));
  margin: 0;
}
.fig-caption {
  font-family: var(--font-body);
  font-size: var(--ui-size-14);
  line-height: 1.45;
  color: rgb(var(--color-mute));
  margin: 0;
}
.fig-status {
  font-size: var(--ui-size-10);
  text-transform: uppercase;
  letter-spacing: 0.16em;
  color: rgb(var(--color-mute) / 0.8);
  margin: 0.125rem 0 0;
}
.fig-note {
  font-size: var(--ui-size-11);
  line-height: 1.5;
  color: rgb(var(--color-mute));
  margin: 0.625rem 0 0;
  max-width: 360px;
}
.note-tag {
  font-size: 0.59375rem;
  letter-spacing: 0.12em;
  color: rgb(var(--color-complete));
  margin-right: 0.25rem;
}

.figure-pane--paper .fig-shell {
  --figure-pane-ink: var(--color-ink);
  --figure-toolbar-accent: var(--color-chapter-deep);
}

/*
 * In either pane (IllustrationsComp; OPENBRAIN-66),
 * as the History redesign draws the figure (Figma Yv7WvZSoabK2t5fNtsChvf,
 * Toolbar 2730:8241): the artwork keeps its own ground, and the toolbar
 * below it as one row, the expand icon, then "FIG 05" in the chapter's
 * colour (--figure-label), then the title with its legend under it, all
 * IBM Plex Mono — label and title SemiBold, the legend Text, all one size
 * (--figure-bar-size). Paper uses its own ink; the dark pane keeps white
 * ink, and amber for the legend's control while it is kept open. The
 * toolbar's borders are transparent.
 * The legend is folded behind the "Legend" control that ends the row
 * (OPENBRAIN-177). The text column's inline figure never matches these
 * selectors and keeps the paper shell. The fullscreen dialog carries the
 * class when the chapter's pane is dark (DemoModal `ground`), but it has no
 * toolbar: its heading is .fs-label / .fs-name below.
 */
:is(.figure-pane--dark, .figure-pane--paper) .fig-shell {
  background: transparent;
}
:is(.figure-pane--dark, .figure-pane--paper) .fig-toolbar,
.fig-shell--boxed .fig-toolbar {
  order: 1;
  display: grid;
  grid-template-columns: auto auto minmax(0, 1fr) auto;
  column-gap: 0.5rem;
  row-gap: 0.5rem;
  align-items: start;
  padding: 1.875rem 0.875rem;
}
/* The artwork keeps a little air under the top bar (Anton, 11 Nov), and
   stands clear of the pane's sides (Maura, 25 Nov, OPENBRAIN-83: a wide
   picture, the Edwin Smith papyrus, ran from edge to edge). 1.5rem is the
   papyrus card's own margin, so the picture and the card that follows it
   in the pane share their edges. */
:is(.figure-pane--dark, .figure-pane--paper) .fig-shell .fig-area--art {
  padding: 1rem 1.5rem 0;
}
:is(.figure-pane--dark, .figure-pane--paper)
  .fig-shell--leborgne
  .fig-area--art {
  padding-inline: clamp(2.5rem, 4vw, 4rem);
}
/* A figure that fills the pane starts right under the top bar and runs to
   the pane's sides (Maura, 25 Nov, OPENBRAIN-84): it opts out of the side
   margins pictures keep (OPENBRAIN-83). */
:is(.figure-pane--dark, .figure-pane--paper) .fig-shell .fig-area--fill {
  padding: 0;
}
/* Label and title become grid items of the toolbar, so the icon can lead
   the row and the legend can sit under the title. */
:is(.figure-pane--dark, .figure-pane--paper) .fig-toolbar-left,
.fig-shell--boxed .fig-toolbar-left,
.fig-shell--boxed .fig-heading,
:is(.figure-pane--dark, .figure-pane--paper) .fig-heading {
  display: contents;
}
/* The bare 14px icon flush with the padding, in the label's colour; the
   28px hit area reaches 7px around it, into the padding. */
:is(.figure-pane--dark, .figure-pane--paper) .fig-fs-btn,
.fig-shell--boxed .fig-fs-btn {
  grid-row: 1;
  grid-column: 1;
  margin: -7px;
  border-color: transparent;
  color: var(--figure-label);
}
:is(.figure-pane--dark, .figure-pane--paper) .fig-fs-btn:hover {
  border-color: transparent;
  background: rgb(var(--figure-pane-ink) / 0.08);
  color: rgb(var(--figure-pane-ink));
}
/* The label's column is 50px in the Figma, so the title starts at 94px
   whatever the number. */
:is(.figure-pane--dark, .figure-pane--paper) .fig-label,
.fig-shell--boxed .fig-label {
  grid-row: 1;
  grid-column: 2;
  min-width: 3.125rem;
  font-weight: 600;
  line-height: 1.3;
}
.fig-shell--boxed .fig-label {
  color: var(--bx-fig-label, var(--figure-label-paper));
}
/* Still pictures have no expand icon (they open when pressed,
   OPENBRAIN-82): the label leads the row, from the padding's edge. It
   takes the icon's column with its own, so the title starts after the
   label's 50px and one gap. */
.fig-toolbar--plain .fig-label {
  grid-column: 1 / 3;
}
:is(.figure-pane--dark, .figure-pane--paper) .fig-name,
.fig-shell--boxed .fig-name {
  grid-row: 1;
  grid-column: 3;
  font-weight: 600;
  line-height: 1.3;
  color: rgb(var(--figure-pane-ink));
}
:is(.figure-pane--dark, .figure-pane--paper) .fig-legend,
.fig-shell--boxed .fig-legend {
  grid-row: 2;
  grid-column: 3 / -1;
  font-family: var(--font-mono);
  font-size: var(--figure-bar-size);
  line-height: 1.3;
  letter-spacing: 0.06em;
  color: rgb(var(--figure-pane-ink));
}
.fig-shell--boxed .fig-name,
.fig-shell--boxed .fig-legend {
  color: inherit;
}
.fig-shell--boxed .fig-legend-btn {
  grid-row: 1;
  grid-column: 4;
  margin-top: -5px;
  padding-inline: 0;
  border-color: transparent;
  color: var(--bx-ink, inherit);
}
.fig-shell--boxed .fig-fs-btn {
  color: var(--bx-fig-label, inherit);
}
/* The legend's control ends the row, bare like the expand icon; amber while
   the legend is kept open. */
:is(.figure-pane--dark, .figure-pane--paper) .fig-legend-btn {
  grid-row: 1;
  grid-column: 4;
  margin: -8px -0.5rem -8px 0;
  border-color: transparent;
  color: rgb(var(--figure-pane-ink) / 0.72);
}
:is(.figure-pane--dark, .figure-pane--paper) .fig-legend-btn:hover {
  border-color: transparent;
  background: rgb(var(--figure-pane-ink) / 0.08);
  color: rgb(var(--figure-pane-ink));
}
:is(.figure-pane--dark, .figure-pane--paper)
  .fig-legend-btn[aria-expanded="true"] {
  color: rgb(var(--figure-toolbar-accent, var(--color-warn)));
}
:is(.figure-pane--dark, .figure-pane--paper) .fig-legend-btn .fig-legend-caret {
  transform: none;
}
:is(.figure-pane--dark, .figure-pane--paper)
  .fig-legend-btn[aria-expanded="true"]
  .fig-legend-caret {
  transform: rotate(180deg);
}
/* The toolbar is under the artwork here, so the panel opens upwards over
   the artwork's foot, on the pane's own ground; its text starts where the
   title does (14px padding, the 14px icon, the label's 50px, two gaps). */
:is(.figure-pane--dark, .figure-pane--paper) .fig-legend--folds.is-open {
  grid-area: auto;
  top: auto;
  bottom: 100%;
  padding: 1rem 0.875rem 1rem 5.875rem;
  border: 0;
  border-top: 1px solid rgb(var(--figure-pane-ink) / 0.14);
  background: rgb(var(--color-figure-ground) / 0.94);
  line-height: 1.45;
  backdrop-filter: blur(8px);
}
/* Without the icon the title starts 22px sooner, and so does the panel's
   text (14px padding, the label's 50px, one gap). */
:is(.figure-pane--dark, .figure-pane--paper)
  .fig-toolbar--plain
  .fig-legend--folds.is-open {
  padding-left: 4.5rem;
}
/* The "artwork pending" state in the pane's ink. */
:is(.figure-pane--dark, .figure-pane--paper) .fig-title {
  color: rgb(var(--figure-pane-ink));
}
:is(.figure-pane--dark, .figure-pane--paper) .fig-caption,
:is(.figure-pane--dark, .figure-pane--paper) .fig-note,
:is(.figure-pane--dark, .figure-pane--paper) .fig-status {
  color: rgb(var(--figure-pane-ink) / 0.62);
}
:is(.figure-pane--dark, .figure-pane--paper) .fig-glyph {
  color: rgb(var(--figure-pane-ink) / 0.3);
}

/*
 * The caption bar in the pane (OPENBRAIN-212; Maura, Figma 3768:20963 and
 * 3925:33007): one 52px bar at the foot of the figure, the pane's ground at
 * 90% (--figure-bar-ground, index.css: #272727 on the dark pane, the page
 * on paper, so the label's step and the ink read at AA on either), the
 * label, the title and, at the right, only a chevron: the word "Legend" is
 * the control's accessible name, no longer drawn.
 * - Artwork that is contained (diagrams, line art, widgets, any picture
 *   that is not `fill`) ends above the bar, so nothing is covered at rest.
 *   A `fill` picture (a cover-cropped photograph) runs to the pane's foot
 *   and the bar lies over it, as drawn.
 * - A look (hover on the heading, focus on the control) floats the legend
 *   over the foot of the artwork on a 120px gradient that ends in the bar's
 *   colour; the chevron turns over. A click keeps it under the title, as
 *   before (useFigureLegend).
 */
:is(.figure-pane--dark, .figure-pane--paper) .fig-shell {
  position: relative;
}
:is(.figure-pane--dark, .figure-pane--paper) .fig-toolbar--pane {
  align-items: center;
  min-height: var(--figure-bar-h, 52px);
  padding: 1.1875rem 0.875rem;
  background: var(--figure-bar-ground, transparent);
}
:is(.figure-pane--dark, .figure-pane--paper)
  .fig-shell--fill
  .fig-toolbar--pane {
  position: absolute;
  z-index: 2;
  left: 0;
  right: 0;
  bottom: 0;
}
:is(.figure-pane--dark, .figure-pane--paper) .fig-toolbar--pane .fig-fs-btn {
  align-self: center;
}
:is(.figure-pane--dark, .figure-pane--paper)
  .fig-toolbar--pane
  .fig-legend-btn {
  align-self: center;
  justify-content: center;
  min-width: 28px;
  margin: -8px -0.5rem -8px 0;
}
:is(.figure-pane--dark, .figure-pane--paper)
  .fig-toolbar--pane
  .fig-legend-word {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
/* The chevron is 8 x 4 in the design: the 10px glyph's path is 6 x 3. */
:is(.figure-pane--dark, .figure-pane--paper)
  .fig-toolbar--pane
  .fig-legend-caret {
  width: 13px;
  height: 13px;
}
:is(.figure-pane--dark, .figure-pane--paper)
  .fig-toolbar--pane
  .fig-legend-btn.is-lit {
  color: rgb(var(--figure-pane-ink));
}
:is(.figure-pane--dark, .figure-pane--paper)
  .fig-toolbar--pane
  .fig-legend-btn.is-lit
  .fig-legend-caret {
  transform: rotate(180deg);
}
:is(.figure-pane--dark, .figure-pane--paper)
  .fig-toolbar--pane
  .fig-legend--folds.is-open {
  display: flex;
  align-items: flex-end;
  box-sizing: border-box;
  min-height: 7.5rem;
  padding: 2.5rem 0.875rem 1.1875rem 5.875rem;
  border: 0;
  background: linear-gradient(
    to bottom,
    rgb(var(--figure-bar-rgb) / 0),
    rgb(var(--figure-bar-rgb) / 0.72) 45%,
    rgb(var(--figure-bar-rgb) / 0.9)
  );
  backdrop-filter: none;
}
:is(.figure-pane--dark, .figure-pane--paper)
  .fig-toolbar--pane.fig-toolbar--plain
  .fig-legend--folds.is-open {
  padding-left: 4.5rem;
}

/* Fill the shared full-viewport dialog's body. */
.fs-content {
  height: 100%;
  display: flex;
  flex-direction: column;
}
/* The dark dialog's heading, as the pane's toolbar: the label in the
   chapter's colour, the title after it, IBM Plex Mono SemiBold, one size. */
.fs-label,
.fs-name {
  font-family: var(--font-mono);
  font-weight: 600;
  line-height: 1.3;
  text-transform: uppercase;
}
.fs-label {
  margin-right: 0.75rem;
  font-size: var(--figure-bar-size);
  letter-spacing: 0.12em;
  color: var(--figure-label-dark);
}
.fs-name {
  font-size: var(--figure-bar-size);
  letter-spacing: 0.06em;
}
.fs-glyph {
  font-size: 5rem;
}
.fs-title {
  font-size: 1.875rem;
}
</style>
