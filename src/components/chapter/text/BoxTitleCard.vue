<script setup>
import { publicAsset } from "@/helper/publicAsset.mjs";
/*
 * BoxTitleCard — how a side-scrolling breakout box opens (OPENBRAIN-77,
 * Maura's scroll sketch, 23 Nov; the rules are helper/boxTitleCard.js).
 *
 * The box's lead picture, full bleed and darkened, with the box's title,
 * the first sentence or two of its text and two buttons over it: on the
 * desktop card (pinned, static) the Skip and More pills side by side under
 * the words (OPENBRAIN-211), on the phone's a "more" link and a Skip.
 * Four ways, by `variant`:
 *
 * - "pinned" (the pinned track): laid over the whole box. BreakoutBox
 *   drives it from the page's scroll (drive): the picture arrives alone,
 *   the words fade in once the box is nearly pinned, and scrolling on the
 *   words go and the picture travels to where the track shows it (its box
 *   is interpolated to the real image's, measured each frame, so it lands
 *   exactly on it), while the box's colour behind it clears to show the
 *   track. Past the end the card is out of the way.
 * - "static" (the track under reduced motion): a still block before the
 *   box. No zoom, no fade.
 * - "simple" (the phone's swipe track): the same still block with the
 *   picture, the title and Skip only, at most most of one screen (svh:
 *   a block in the flow never follows the address bar, OPENBRAIN-185).
 * - "landing" (every box on a phone, OPENBRAIN-210; Maura's mobile board
 *   Figma 3889:29894): the cover, the first page inside the swipe track: the
 *   box's picture across the whole screen under a 25% overlay, the title
 *   bottom left, three lines of the box's opening and two pills, Skip and
 *   Explore. A supplied loop plays unless motion is off. With no picture it
 *   is the box's own ground with the same words.
 *
 * A still card is the only place its title and picture are shown: the box
 * under it hides its own heading and leaves the picture off its track
 * (BreakoutBox, RailPart), and `expandable` puts the track's expand button
 * on the card's corner instead.
 *
 * The title and the quotation repeat what the box says (its own heading is
 * the box's name, its text follows), so they are hidden from assistive
 * technology; the two buttons are real and say what they do.
 */
import { computed, onMounted, ref, watch } from "vue";
import Button from "@/components/dashboard/shared/Button.vue";
import { cardFrame } from "@/helper/boxTitleCard";
import { layerTransform } from "@/helper/boxCard.mjs";
import { useReducedMotion } from "@/composables/useReducedMotion";
import { primeInlineLoop } from "@/helper/inlineVideo";

const props = defineProps({
  title: { type: String, required: true },
  /** The first sentence or two of the box's text. */
  excerpt: { type: String, default: "" },
  /** { src, alt }: the box's lead picture. A landing cover may have none. */
  picture: { type: Object, default: null },
  layers: { type: Array, default: () => [] },
  /** "pinned" | "static" | "simple" | "landing". */
  variant: { type: String, default: "static" },
  /** A pinned card's place in its scroll, 0 to 1, for a card nothing
   *  drives (stories, tests). BreakoutBox calls drive() instead. */
  progress: { type: Number, default: null },
  /** A still card whose picture is not on the track after it: a button
   *  opens the picture full screen (BreakoutBox answers `expand`). */
  expandable: { type: Boolean, default: false },
  darken: { type: Boolean, default: true },
  phoneHint: { type: String, default: "" },
  /** A landing cover's words come in (a short rise) once it has been on
   *  screen; without it they are simply there. */
  rise: { type: Boolean, default: true },
});
defineEmits(["more", "skip", "expand"]);

const root = ref(null);
const reduced = useReducedMotion();
/* On the desktop card (pinned, or still under reduced motion) the two
   buttons are the pill pair under the words (OPENBRAIN-211, Figma
   3738:17396); the phone's cards keep their own. */
const pills = computed(() => ["pinned", "static"].includes(props.variant));
const paused = ref(false);
const pictureEl = ref(null);
/* "arriving" (the picture alone), "open" (the words are in), "done". */
const state = ref("arriving");
const copyVisible = ref(false);
/** The same progress drives the entering track in BreakoutBox. Moving
 * the whole card keeps its fade tied to sideways travel, even when its
 * artwork is different from the first part (or the part is a widget). */
function drive({ progress = 0, near = true } = {}) {
  const el = root.value;
  if (!el || props.variant !== "pinned") return;
  const frame = cardFrame(progress);
  copyVisible.value = near && frame.copy > 0.05;
  state.value = frame.done ? "done" : near ? "open" : "arriving";
  el.style.transform = `translate3d(${-100 * frame.move}%, 0, 0)`;
  el.style.setProperty("--tc-copy", frame.copy.toFixed(3));
  el.style.setProperty("--tc-scrim", frame.scrim.toFixed(3));
  el.style.setProperty("--tc-ground", frame.ground.toFixed(3));
  if (pictureEl.value) pictureEl.value.style.opacity = frame.ground.toFixed(3);
  el.querySelectorAll("[data-card-layer]").forEach((layer, i) => {
    layer.style.transform = layerTransform(
      props.layers[i]?.depth || 0,
      progress
    );
  });
}

watch(
  () => [props.progress, props.variant],
  () => {
    if (props.variant !== "pinned") {
      if (root.value) root.value.style.transform = "";
      if (pictureEl.value) pictureEl.value.style.opacity = "";
    }
    if (props.progress !== null) drive({ progress: props.progress });
  },
  { flush: "post" }
);
onMounted(() => {
  if (props.progress !== null) drive({ progress: props.progress });
});

defineExpose({ drive });
</script>

<template>
  <div
    ref="root"
    class="tc"
    :class="[
      `tc--${variant}`,
      { 'tc--clear': !darken, 'tc--bare': !picture && !layers.length },
      { 'tc--rise': rise },
    ]"
    data-box-title-card
    :data-card-variant="variant"
    :data-card-state="variant === 'pinned' ? state : undefined"
  >
    <span class="tc-ground" aria-hidden="true"></span>
    <div ref="pictureEl" class="tc-picture">
      <video
        v-if="
          picture?.video &&
          (variant === 'pinned' || variant === 'landing') &&
          !reduced &&
          !paused &&
          state !== 'done'
        "
        :ref="primeInlineLoop"
        class="tc-img"
        :src="publicAsset(picture.video)"
        :poster="publicAsset(picture.src)"
        :aria-label="picture.alt"
        autoplay
        muted
        loop
        playsinline
        webkit-playsinline
      />
      <img
        v-else-if="picture?.src && (variant !== 'pinned' || !layers.length)"
        class="tc-img"
        :src="publicAsset(picture.src)"
        :alt="picture.alt || ''"
        :style="{ objectPosition: picture.position, objectFit: picture.fit }"
        data-card-flat
        decoding="async"
        draggable="false"
      />
      <template v-else-if="layers.length">
        <img
          v-for="(layer, i) in layers"
          :key="layer.src + i"
          class="tc-img tc-layer"
          :src="publicAsset(layer.src)"
          :alt="i === 0 ? picture?.alt : ''"
          :data-card-layer="variant === 'pinned' ? i : undefined"
          :data-card-composite="variant !== 'pinned' ? i : undefined"
          :style="{ objectPosition: picture?.position }"
          decoding="async"
          draggable="false"
        />
      </template>
      <!-- A cover with no picture is still the flat card (data-card-flat is
           the contract the browser lanes and box-card-browser read). -->
      <span v-else data-card-flat aria-hidden="true"></span>
      <span v-if="darken" class="tc-scrim" aria-hidden="true"
        ><span class="tc-scrim-in"></span
      ></span>
    </div>
    <div
      class="tc-copy"
      :inert="variant === 'pinned' && !copyVisible ? true : undefined"
    >
      <div class="tc-copy-in">
        <button
          v-if="
            picture?.video &&
            ['pinned', 'landing'].includes(variant) &&
            !reduced
          "
          type="button"
          class="tc-more"
          @click="paused = !paused"
        >
          {{ paused ? "Play image" : "Pause image" }}
        </button>
        <p class="tc-title" aria-hidden="true">{{ title }}</p>
        <p
          v-if="excerpt && variant !== 'simple'"
          class="tc-excerpt"
          aria-hidden="true"
        >
          {{ excerpt }}
        </p>
        <p v-if="phoneHint && variant === 'landing'" class="tc-hint">
          {{ phoneHint }}
        </p>
        <div v-if="pills" class="tc-actions">
          <button
            class="tc-pill tc-pill--skip"
            type="button"
            data-card-skip
            @click="$emit('skip')"
          >
            <span>Skip<span class="sr-only"> this box</span></span>
            <svg
              class="tc-pill-arrow tc-pill-arrow--down"
              width="12"
              height="9"
              viewBox="0 0 12 9"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M0.75 4.5h10.5M7.5 0.75l3.75 3.75L7.5 8.25" />
            </svg>
          </button>
          <button
            class="tc-pill tc-pill--more"
            type="button"
            data-card-more
            @click="$emit('more')"
          >
            <span
              >More<span class="sr-only">: read {{ title }}</span></span
            >
            <svg
              class="tc-pill-arrow"
              width="12"
              height="9"
              viewBox="0 0 12 9"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M0.75 4.5h10.5M7.5 0.75l3.75 3.75L7.5 8.25" />
            </svg>
          </button>
        </div>
        <button
          v-else-if="!['simple', 'landing'].includes(variant)"
          class="tc-more"
          type="button"
          data-card-more
          @click="$emit('more')"
        >
          more<span class="sr-only">: read {{ title }}</span>
        </button>
        <!-- The cover's two pills (Figma 3889:29908): Skip jumps past the
             box, Explore turns to its first page. Real buttons, 44px tall. -->
        <div v-if="variant === 'landing'" class="tc-actions">
          <button
            type="button"
            class="tc-pill tc-pill--skip"
            data-card-skip
            @click="$emit('skip')"
          >
            <span>Skip<span class="sr-only"> this box</span></span>
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M8 3v10M4 9l4 4 4-4" />
            </svg>
          </button>
          <button
            type="button"
            class="tc-pill tc-pill--explore"
            data-card-more
            @click="$emit('more')"
          >
            <span
              >Explore<span class="sr-only">: read {{ title }}</span></span
            >
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M3 8h10M9 4l4 4-4 4" />
            </svg>
          </button>
        </div>
      </div>
      <button
        v-if="expandable && variant !== 'pinned'"
        class="tc-expand"
        type="button"
        title="Expand to full screen"
        aria-label="Expand the picture to full screen"
        data-card-expand
        @click="$emit('expand')"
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
      <Button
        v-if="!pills && variant !== 'landing'"
        class="tc-skip"
        type="button"
        data-card-skip
        @click="$emit('skip')"
      >
        <span>Skip<span class="sr-only"> this box</span></span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M8 3v10M4 9l4 4 4-4" />
        </svg>
      </Button>
    </div>
  </div>
</template>

<style scoped>
.tc {
  --tc-bg: var(--bx-bg, rgb(var(--color-dark-surface)));
  position: relative;
  overflow: hidden;
  background: var(--tc-bg);
  color: #fff;
}
.tc-ground {
  position: absolute;
  inset: 0;
  background: var(--tc-bg);
}
.tc-picture {
  position: absolute;
  inset: 0;
  overflow: hidden;
}
.tc-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 30%;
}
.tc-layer {
  position: absolute;
  inset: 0;
}
/* The darkening: always the dark surface, whatever the box's treatment,
   so the white words on it keep their contrast on any picture. */
.tc-scrim,
.tc-scrim-in {
  position: absolute;
  inset: 0;
}
.tc-scrim-in {
  background: linear-gradient(
    rgb(var(--color-dark-surface) / 0.74),
    rgb(var(--color-dark-surface) / 0.58) 55%,
    rgb(var(--color-dark-surface) / 0.74)
  );
}
.tc-copy {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  box-sizing: border-box;
  padding: clamp(2.5rem, 14vh, 9rem) clamp(1.25rem, 6vw, 6rem)
    clamp(1.5rem, 6vh, 3.5rem);
  text-align: center;
}
.tc-copy-in {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.9rem;
  max-width: 44rem;
}
.tc-title {
  margin: 0;
  font-family: var(--font-body);
  font-size: clamp(1.75rem, 3vw, 2.75rem);
  font-weight: 500;
  line-height: 1.2;
  text-wrap: balance;
  hyphens: manual; /* a title is never broken mid-word */
}
.tc-excerpt {
  max-width: 34rem;
  margin: 0;
  font-family: var(--font-body);
  font-size: clamp(0.95rem, 1.15vw, 1.0625rem);
  line-height: 1.5;
  color: rgb(255 255 255 / 0.88);
  text-wrap: pretty;
}
.tc-more {
  min-height: 44px;
  padding: 0 0.75rem;
  border: 0;
  background: transparent;
  color: #fff;
  font: 400 var(--ui-size-12) / 1 var(--font-mono);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  text-decoration: underline;
  text-underline-offset: 0.35em;
  cursor: pointer;
}
.tc-more::after {
  content: "…";
}
.tc--landing .tc-more::after {
  content: none;
}
.tc-hint {
  margin: 0;
  max-width: 28rem;
  font: 400 var(--ui-size-14) / 1.4 var(--font-ui);
}
/* Clear plates keep their actual colours; only the words have a ground. */
.tc--clear .tc-copy-in {
  padding: 1rem;
  background: rgb(var(--color-dark-surface));
}
/* ── Landing: the cover of a box on a phone (OPENBRAIN-210) ───────────────
   Figma 3889:29908 (390 x 844): the picture across the whole page under
   #1c1c1c at 25%, and a deeper foot under the words (the state before the
   intro, 3889:30149) so any picture carries white type. The title is Plex
   Sans Medium 30/34.2, -0.3px, bottom left on a 20px margin; the intro is
   15/22.5 at 86% white, three lines and an ellipsis; the pills sit 28px
   above the foot. Phone-only: nothing here is a track rule. */
.tc--landing {
  flex: none;
  width: 100cqw;
  height: 100%;
  background: rgb(var(--color-dark-surface));
}
.tc--landing .tc-scrim-in {
  background:
    linear-gradient(
      to bottom,
      rgb(var(--color-dark-surface) / 0) 38%,
      rgb(var(--color-dark-surface) / 0.7) 100%
    ),
    rgb(var(--color-dark-surface) / 0.25);
}
.tc--landing .tc-copy {
  align-items: stretch;
  justify-content: flex-end;
  padding: 0 20px calc(28px + env(safe-area-inset-bottom, 0px));
  text-align: left;
}
.tc--landing .tc-copy-in {
  align-items: flex-start;
  gap: 16px;
  max-width: none;
}
.tc--landing .tc-title {
  font-size: 1.875rem;
  font-weight: 500;
  line-height: 1.14; /* 34.2px */
  letter-spacing: -0.3px;
  hyphens: none;
  text-wrap: pretty;
}
.tc--landing .tc-excerpt {
  display: -webkit-box;
  max-width: none;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  font-size: var(--ui-size-15);
  line-height: 1.5; /* 22.5px */
  color: rgb(255 255 255 / 0.86);
  letter-spacing: 0;
  hyphens: none;
  text-wrap: auto;
}
/* No picture: the box's own ground and ink carry the same words. */
.tc--landing.tc--bare {
  background: var(--tc-bg);
  color: var(--bx-ink, #fff);
}
.tc--landing.tc--bare .tc-scrim {
  display: none;
}
.tc--landing.tc--bare .tc-excerpt {
  color: var(--bx-ink-soft, rgb(255 255 255 / 0.86));
}
.tc-actions {
  display: flex;
  gap: 14px;
  margin-top: 6px;
}
.tc-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  box-sizing: border-box;
  min-height: 44px;
  padding: 12px 22px;
  border: 0;
  border-radius: 999px;
  font: 500 var(--ui-size-13) / 1.3 var(--font-mono);
  letter-spacing: 1.3px;
  text-transform: uppercase;
  cursor: pointer;
}
.tc-pill svg {
  flex: none;
}
.tc-pill--skip {
  background: #fff;
  color: #131313;
  box-shadow: inset 0 0 0 1px #131313;
}
.tc-pill--explore {
  background: rgb(var(--color-chapter-ground, var(--color-chapter)));
  color: rgb(var(--color-chapter-on, 255 255 255));
}
.tc-pill:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 3px;
}
/* The words come in once the cover has been on screen: a short rise, never
   a loop, and not at all when motion is off (they are simply there). */
.tc--landing:not(.tc--rise) .tc-excerpt,
.tc--landing:not(.tc--rise) .tc-actions {
  opacity: 0;
  transform: translateY(12px);
}
.tc--landing .tc-excerpt,
.tc--landing .tc-actions {
  transition:
    opacity 0.5s ease 0.15s,
    transform 0.5s ease 0.15s;
}
.tc--landing .tc-actions {
  transition-delay: 0.3s;
}
:root[data-reduce-motion="1"] .tc--landing .tc-excerpt,
:root[data-reduce-motion="1"] .tc--landing .tc-actions {
  opacity: 1 !important;
  transform: none !important;
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  :root:not([data-reduce-motion="0"]) .tc--landing .tc-excerpt,
  :root:not([data-reduce-motion="0"]) .tc--landing .tc-actions {
    opacity: 1 !important;
    transform: none !important;
    transition: none;
  }
}
.tc-skip {
  --color-ink: 255 255 255;
  --color-paper: var(--color-dark-surface);
  min-height: 44px;
  margin-top: auto;
}
@media (hover: hover) {
  .tc-more:hover {
    text-decoration-thickness: 2px;
  }
  .tc-skip:hover {
    background: rgb(var(--color-chapter-pale, 255 255 255));
  }
}
/* On the picture's corner, the chip every picture on a track has. */
.tc-expand {
  position: absolute;
  top: 0.5rem;
  right: 0.5rem;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid rgb(255 255 255 / 0.45);
  border-radius: 0;
  background: rgb(20 20 20 / 0.72);
  color: #fff;
  cursor: pointer;
}
.tc-expand:hover {
  border-color: #fff;
  background: rgb(20 20 20 / 0.9);
}
.tc-more:focus-visible,
.tc-expand:focus-visible,
.tc-skip:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 3px;
}

/* ── Pinned: over the whole box, driven by the page's scroll ─────────────
   --tc-copy, --tc-scrim and --tc-ground are drive()'s; the words' and the
   darkening's arrival is the one thing on a clock (the inner elements), so
   it never lags the scroll that takes them away again (the outer ones). */
.tc--pinned {
  position: absolute;
  inset: 0;
  z-index: 3;
  background: transparent;
}
.tc--pinned .tc-ground {
  opacity: var(--tc-ground, 1);
}
.tc--pinned .tc-picture {
  will-change: transform;
}
.tc--pinned .tc-scrim {
  opacity: var(--tc-scrim, 1);
}
.tc--pinned .tc-copy {
  /* Clear of the timeline's strip, which the box leaves room for. */
  padding-bottom: calc(
    var(--reader-timeline-h, 0px) + clamp(1.5rem, 6vh, 3.5rem)
  );
  opacity: var(--tc-copy, 1);
}
.tc--pinned .tc-scrim-in,
.tc--pinned .tc-copy-in,
.tc--pinned .tc-skip {
  opacity: 0;
  transition: none;
}
.tc--pinned .tc-copy-in {
  transform: translateY(0.75rem);
  transition: none;
}
.tc--pinned[data-card-state="open"] .tc-scrim-in,
.tc--pinned[data-card-state="open"] .tc-copy-in,
.tc--pinned[data-card-state="open"] .tc-skip,
.tc--pinned[data-card-state="done"] .tc-scrim-in {
  opacity: 1;
  transform: none;
}
.tc--pinned[data-card-state="open"] .tc-skip {
  transition-delay: 0s;
}
/* The words take no clicks until they are there, nor once they have gone;
   the card takes none at all once the track is the reader's. */
.tc--pinned[data-card-state="arriving"] .tc-copy {
  pointer-events: none;
}
.tc--pinned[data-card-state="done"] {
  visibility: hidden;
  pointer-events: none;
}

/* ── Still: a block before the box (reduced motion, phones) ────────────── */
.tc--static,
.tc--simple {
  height: min(72vh, 44rem);
  height: min(72svh, 44rem);
}
.tc--simple {
  height: min(58vh, 30rem);
  height: min(58svh, 30rem);
}
.tc--simple .tc-copy {
  padding-top: clamp(2rem, 9vh, 4rem);
}
.tc--simple .tc-title {
  font-size: clamp(1.5rem, 6vw, 2rem);
}

/* ── Desktop card: pinned, or still under reduced motion (OPENBRAIN-211) ──
   Maura's Figma 3738:17396: a lighter scrim (the top bar's #131313 at 38%),
   the title and the quotation at the design's measure (516px at 1440, so
   the title wraps as drawn), and the two pills side by side 14px under the
   quotation. They replace the underlined "more" link and the lone square
   Skip at the card's foot. Nothing here touches the phone's cards. */
.tc--pinned .tc-scrim-in,
.tc--static .tc-scrim-in {
  background: rgb(var(--color-topbar) / 0.38);
}
/* The title's top is 146px down a 947px frame, 90px under the bar. */
.tc--pinned .tc-copy,
.tc--static .tc-copy {
  padding-top: clamp(2.5rem, 9.5vh, 6rem);
}
.tc--pinned .tc-copy-in,
.tc--static .tc-copy-in {
  gap: 0.75rem;
  max-width: none;
}
.tc--pinned .tc-title,
.tc--static .tc-title {
  width: min(100%, clamp(22rem, 35.8vw, 36rem));
  font-size: clamp(1.75rem, 2.92vw, 2.625rem);
  line-height: 1.214;
  letter-spacing: 0.5px;
  text-wrap: wrap;
}
.tc--pinned .tc-excerpt,
.tc--static .tc-excerpt {
  width: min(100%, clamp(22rem, 35.8vw, 36rem));
  max-width: none;
  font-size: var(--ui-size-16);
  line-height: 1.5;
  letter-spacing: 0.5px;
  color: #fff;
}
.tc-actions {
  display: flex;
  gap: 6px;
  margin-top: 2px; /* 12px gap + 2 = 14px under the quotation */
}
.tc-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  box-sizing: border-box;
  min-height: 45px;
  padding: 12px 36px;
  border: 0;
  border-radius: 9999px;
  font: 500 var(--ui-size-16) / 21px var(--font-mono);
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;
}
.tc-pill--skip {
  background: #fff;
  color: #000;
}
.tc-pill--more {
  background: rgb(var(--color-chapter-ground, var(--color-chapter)));
  color: rgb(var(--color-chapter-on, 255 255 255));
}
.tc-pill-arrow {
  flex: none;
}
.tc-pill-arrow--down {
  /* The drawn arrow points right: turned a quarter, 9 wide by 12 tall. */
  margin: 1.5px -1.5px;
  transform: rotate(90deg);
}
.tc-pill:focus-visible {
  outline: 2px solid #fff;
  outline-offset: 3px;
}
.tc-pill--skip:focus-visible {
  outline-color: rgb(var(--color-chapter-ground, var(--color-chapter)));
}
@media (hover: hover) {
  .tc-pill--skip:hover {
    background: rgb(var(--color-chapter-pale, 255 255 255));
  }
  .tc-pill--more:hover {
    filter: brightness(1.12);
  }
}

@media print {
  .tc {
    display: none;
  }
}
</style>
