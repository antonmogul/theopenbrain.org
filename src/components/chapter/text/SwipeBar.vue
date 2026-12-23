<script setup>
/*
 * SwipeBar — the one bar over the foot of a breakout box on a phone
 * (OPENBRAIN-210; Maura's mobile board, Figma 3889:29894, nodes 3889:29932,
 * 29970, 29995 "Overlay").
 *
 * A strip of #1c1c1c at 86% laid over the page, never a row of its own:
 * a 3px progress of one segment per page (4px gaps; the chapter's colour up
 * to the page the reader is on, white at 30% after it), then a 68px row of
 * two 36px round arrows. On a figure's page the row also carries the
 * caption, "FIG 03 BUST OF HIPPOCRATES" and a chevron: the whole caption is
 * one button, and opening it grows the bar upward over the picture with the
 * legend and takes the arrows away. A figure with no legend has no chevron.
 *
 * The arrows: Previous turns back a page (from the first page, to the
 * cover); Next turns on, and on the last page becomes a down arrow that
 * carries on down the chapter ("Continue reading"), so the box is never a
 * trap. Every arrow is a real button with a 44px press area around its 36px
 * circle. BreakoutBox owns the track; this only says and asks.
 */
import { computed, ref, watch } from "vue";
import { segmentState } from "@/helper/swipeBox";

const props = defineProps({
  /** How many pages (segments) the box has after its cover. */
  segments: { type: Number, default: 1 },
  /** The page's place among them, 0-based; -1 for none. */
  current: { type: Number, default: 0 },
  /** Previous has nowhere to go (a box with no cover, on its first page). */
  atFirst: { type: Boolean, default: false },
  /** The last page: Next becomes "Continue reading". */
  atLast: { type: Boolean, default: false },
  /** The figure on this page: { label, name, legend }, or null. */
  caption: { type: Object, default: null },
  /** What Previous does on the first page, for a screen reader. */
  firstBack: { type: String, default: "Back to the cover" },
});
const emit = defineEmits(["prev", "next", "continue"]);

const open = ref(false);
const legendId = `swipe-bar-legend-${Math.random().toString(36).slice(2, 8)}`;
const hasLegend = computed(() => !!props.caption?.legend);
const nameOf = computed(() => props.caption?.name || "");
const labelOf = computed(() => props.caption?.label || "");
const showCaption = computed(() => !!(labelOf.value || nameOf.value));
/* A page that has no legend, or another page, closes the legend. */
watch(
  () => [props.current, props.caption?.legend],
  () => {
    open.value = false;
  }
);
const pageText = computed(
  () => `Page ${Math.max(0, props.current) + 1} of ${props.segments}`
);
const prevLabel = computed(() =>
  props.current <= 0 && props.firstBack ? props.firstBack : "Previous page"
);
</script>

<template>
  <nav
    class="sb"
    :class="{ 'sb--open': open && hasLegend }"
    aria-label="This box"
    data-swipe-bar
    @keydown.esc="open = false"
  >
    <ol class="sb-progress" aria-hidden="true">
      <li
        v-for="i in segments"
        :key="i"
        class="sb-seg"
        :data-state="segmentState(i - 1, current)"
      ></li>
    </ol>
    <p class="sr-only" aria-live="polite">{{ pageText }}</p>
    <div class="sb-row">
      <div v-if="!(open && hasLegend)" class="sb-arrows">
        <button
          type="button"
          class="sb-btn"
          data-swipe-prev
          :aria-label="prevLabel"
          :disabled="atFirst && !firstBack"
          @click="emit('prev')"
        >
          <span class="sb-circle">
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="1.4"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M13 8H3m4-4L3 8l4 4" />
            </svg>
          </span>
        </button>
        <button
          v-if="!atLast"
          type="button"
          class="sb-btn"
          data-swipe-next
          aria-label="Next page"
          @click="emit('next')"
        >
          <span class="sb-circle">
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="1.4"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M3 8h10M9 4l4 4-4 4" />
            </svg>
          </span>
        </button>
        <button
          v-else
          type="button"
          class="sb-btn"
          data-swipe-continue
          aria-label="Continue reading"
          @click="emit('continue')"
        >
          <span class="sb-circle">
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="1.4"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M8 3v10M4 9l4 4 4-4" />
            </svg>
          </span>
        </button>
      </div>
      <component
        :is="hasLegend ? 'button' : 'p'"
        v-if="showCaption"
        class="sb-caption"
        :type="hasLegend ? 'button' : undefined"
        :aria-expanded="hasLegend ? String(open) : undefined"
        :aria-controls="hasLegend ? legendId : undefined"
        data-swipe-caption
        @click="hasLegend && (open = !open)"
      >
        <span v-if="labelOf" class="sb-label">{{ labelOf }}</span>
        <span class="sb-name">{{ nameOf }}</span>
        <svg
          v-if="hasLegend"
          class="sb-chevron"
          width="14"
          height="14"
          viewBox="0 0 14 14"
          fill="none"
          stroke="currentColor"
          stroke-width="1.4"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M3 8.5l4-4 4 4" />
        </svg>
      </component>
    </div>
    <p
      v-if="hasLegend"
      v-show="open"
      :id="legendId"
      class="sb-legend"
      data-swipe-legend
    >
      {{ caption.legend }}
    </p>
  </nav>
</template>

<style scoped>
/* The overlay: the foot of the page, #1c1c1c at 86%. Its heights are the
   design's: 3px of progress and a 68px row (14 above, 18 below). */
.sb {
  position: absolute;
  inset: auto 0 0;
  z-index: 4;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  background: rgb(var(--color-dark-surface) / 0.86);
  color: #fff;
}
.sb-progress {
  display: flex;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.sb-seg {
  flex: 1 1 0;
  height: 3px;
  background: rgb(255 255 255 / 0.3);
}
.sb-seg[data-state="done"],
.sb-seg[data-state="current"] {
  background: rgb(var(--color-chapter));
}
.sb-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 68px;
  box-sizing: border-box;
  padding: 14px 20px calc(18px + env(safe-area-inset-bottom, 0px));
}
.sb-arrows {
  display: flex;
  flex: none;
  gap: 8px;
}
/* A 36px circle with a 44px press area: the button is the area, the circle
   is drawn inside it (the buttons sit 44px apart, so the areas meet). */
.sb-btn {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  margin: -4px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #131313;
  cursor: pointer;
}
.sb-circle {
  display: grid;
  place-items: center;
  box-sizing: border-box;
  width: 36px;
  height: 36px;
  border: 1px solid #131313;
  border-radius: 50%;
  background: #fff;
  transition: background-color 0.15s ease;
}
.sb-btn:disabled {
  opacity: 0.4;
  cursor: default;
}
@media (hover: hover) {
  .sb-btn:hover:not(:disabled) .sb-circle {
    background: rgb(255 255 255 / 0.85);
  }
}
.sb-btn:focus-visible,
.sb-caption:is(button):focus-visible {
  outline: 2px solid #fff;
  outline-offset: -2px;
}
.sb-btn:focus-visible .sb-circle {
  box-shadow:
    0 0 0 2px rgb(var(--color-dark-surface)),
    0 0 0 4px #fff;
}
.sb-btn:focus-visible {
  outline: 0;
}
/* The caption (Figma "FIG 03 BUST OF HIPPOCRATES"): Plex Mono SemiBold,
   --figure-bar-size (11px), tracking .69px, the label in the chapter's
   soft step (#a98bf5 on violet), the name white, a 14px chevron at the
   right. The whole row is the button. */
.sb-caption {
  display: flex;
  flex: 1 1 0;
  align-items: center;
  gap: 8px;
  min-width: 0;
  min-height: 44px;
  margin: 0;
  padding: 0 0 0 6px;
  border: 0;
  background: transparent;
  color: #fff;
  font: 600 var(--figure-bar-size) / 1.2 var(--font-mono);
  letter-spacing: 0.69px;
  text-align: left;
  text-transform: uppercase;
}
.sb-caption:is(button) {
  cursor: pointer;
}
.sb-label {
  flex: none;
  padding-right: 2px;
  color: var(--figure-label-dark);
}
.sb-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sb-chevron {
  flex: none;
  margin-left: auto;
  transition: transform 0.2s ease;
}
/* Open: the bar grows up over the picture, the arrows are gone, the
   chevron points down (Figma 3889:29993: 18px above, 12 between, 24 below). */
.sb--open .sb-row {
  min-height: 0;
  padding: 18px 20px 0;
}
.sb--open .sb-caption {
  padding-left: 0;
  min-height: 24px;
}
.sb--open .sb-chevron {
  transform: rotate(180deg);
}
.sb-legend {
  max-height: 40svh;
  margin: 12px 0 0;
  padding: 0 20px calc(24px + env(safe-area-inset-bottom, 0px));
  overflow-y: auto;
  font: 400 var(--ui-size-12) / 1.55 var(--font-mono); /* 12/18.6 */
  letter-spacing: 0;
  hyphens: none;
  color: rgb(255 255 255 / 0.9);
}
:root[data-reduce-motion="1"] .sb-chevron,
:root[data-reduce-motion="1"] .sb-circle {
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  :root:not([data-reduce-motion="0"]) .sb-chevron,
  :root:not([data-reduce-motion="0"]) .sb-circle {
    transition: none;
  }
}
@media print {
  .sb {
    display: none;
  }
}
</style>
