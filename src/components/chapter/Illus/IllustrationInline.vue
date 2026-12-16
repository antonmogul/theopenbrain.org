<script setup>
import { publicAsset } from "@/helper/publicAsset.mjs";
// Mobile inline wrapper for Chapter-1 illustrations.
//
// On desktop, "trigger" figures (the ones marked by a `.animationTrigger` span)
// live in a fixed sticky pane that is hidden below the `xl` breakpoint, so they
// disappear entirely on mobile. This wrapper renders them inline, in flow, at
// full container width, choosing a render mode per figure via `mobileMode()`.
//
// It is meant to be rendered only on mobile (the caller guards with
// useMediaQuery). It covers the pane-only figures: `interactive` (clickable /
// auto-playing) and `static` (image / embedded video). Figures that can't
// reflow inline (`fullscreen`) get a poster + tap-to-view overlay. Scroll-driven
// `fullscreen: true` figures already render inline elsewhere (via
// FullScreenIllustration on `animationFull` paragraphs), so this wrapper renders
// nothing for `scroll`/`skip`.

import { computed, onMounted, ref, watch } from "vue";
import { useAnimations } from "@/composables/useAnimations";
import {
  resolveAnimationRecord,
  lottieAssetOk,
  lottiePath,
} from "@/helper/animationResolve";
import { mobileMode } from "@/helper/illustrationMobile";
import { figureWidgetFor } from "@/widgets/figures/registry";
import { figureImages } from "@/helper/figureCycle";
import { figurePresentation } from "@/helper/figurePresentation";

import IllustrationComp from "@/components/chapter/Illus/IllustrationComp.vue";
import FullScreenIllustration from "@/components/chapter/Illus/FullScreenIllustration.vue";
import SourceElement from "@/components/UI/SourceElement.vue";
import WidgetBreakout from "@/components/chapter/text/WidgetBreakout.vue";
import FigureWidget from "@/widgets/figures/FigureWidget.vue";
import IllustrationPlaceholder from "@/components/chapter/Illus/IllustrationPlaceholder.vue";
import VideoEmbed from "@/components/chapter/text/VideoEmbed.vue";
import FigureHeading from "./FigureHeading.vue";
import { railFigureLabel } from "@/helper/railFigure";
import { initialSelectOf } from "@/widgets/uploaded/widgetHost";

const props = defineProps({
  // The figure's id, e.g. "animationEyeStructur" (the `para.animation.id`).
  animationId: { type: String, required: true },
});

// Wait for the database answer before reporting a missing record.
const { animations: dbAnimations, fetchAnimations } = useAnimations();
const fetched = ref(false);
onMounted(async () => {
  await fetchAnimations();
  fetched.value = true;
});
const animation = computed(() =>
  resolveAnimationRecord(
    props.animationId,
    dbAnimations.value,
    // Warn only once the DB answer is in — before that a DB-only figure is
    // legitimately unresolved and would produce a spurious warning.
    fetched.value ? undefined : () => {}
  )
);

const mode = computed(() => mobileMode(animation.value));
// A figure widget's schema can ask to be as tall as its content (fitHeight)
// and to run the page's full width (bleed) when it is inline.
const widgetSchema = computed(
  () => figureWidgetFor(animation.value?.id)?.schema || null
);

// Interactive figures mount a Lottie, so the asset must really exist — a DB
// record whose /publicAssets/animations/<id>.json is missing would otherwise
// render an empty stage (production's SPA rewrite even answers 200+HTML for
// it, making lottie-web throw). null = still checking → render nothing yet.
const assetOk = ref(null);
watch(
  () => (mode.value === "interactive" ? animation.value : null),
  async (record) => {
    if (!record) return;
    assetOk.value = null;
    // Flip cards use MP4/still artwork; switches load their variant files.
    // Neither needs a Lottie named after the record itself.
    if (record.flip || record.switch) {
      assetOk.value = true;
      return;
    }
    const id = record.id;
    const ok = await lottieAssetOk(lottiePath(record));
    assetOk.value = ok;
    if (!ok) {
      console.warn(
        `[animations] "${id}" resolves but its Lottie asset is missing — skipping inline figure`
      );
    }
  },
  { immediate: true }
);

// Unique mount id so multiple inline figures don't collide on the global id
// the desktop pane also uses. Threaded into IllustrationComp via `scopeId`.
const scopeId = computed(() => `${props.animationId}--inline`);

// Fullscreen overlay state (for `fullscreen` mode and the expand button).
const expanded = ref(false);

// FullScreenIllustration reads `paragraph.animationId`.
const fsParagraph = computed(() => ({ animationId: props.animationId }));

// A set of images renders as a gallery (OPENBRAIN-97), which flows at the
// height it needs inline instead of fitting a fixed box.
const isGallery = computed(() => figureImages(animation.value).length > 1);

const title = computed(() => figurePresentation(animation.value).title);
const posterSrc = computed(
  () => `/publicAssets/images/illuImages/${props.animationId}.png`
);
</script>

<template>
  <!-- Interactive figures collapse only on a CONFIRMED missing asset
       (assetOk === false). While the check runs the figure renders with its
       reserved empty stage, so slow connections see no layout pop-in. -->
  <!-- A widget figure opens as its breakout card inline (OPENBRAIN-70 B5);
       a kit-built upload is made for a phone, so it runs in the text
       (Loewi's, OPENBRAIN-140). -->
  <WidgetBreakout
    v-if="animation && mode === 'widget'"
    :placement="{
      placementId: animation.id,
      widgetId: animation.widgetId,
      kind: animation.widgetId.startsWith('upload:') ? 'inline' : 'breakout',
      title: animation.title || '',
      kicker: animation.kicker || '',
      figureNumber: animation.figureNumber,
      select: initialSelectOf(animation),
    }"
  />
  <!-- An image figure (or its placeholder): the pane's figure shell
       (OPENBRAIN-91) -->
  <figure
    v-else-if="animation && mode === 'figure-shell'"
    class="illu-inline illu-inline--shell my-12"
    :data-figure-key="animation.id"
    :class="{ 'illu-inline--gallery': isGallery }"
  >
    <IllustrationPlaceholder
      :animation="animation"
      inline
      class="w-full h-full"
    />
  </figure>
  <!-- A panel figure rebuilt as a figure widget (OPENBRAIN-82) -->
  <figure
    v-else-if="animation && mode === 'figure-widget'"
    class="illu-inline illu-inline--widget my-12"
    :data-figure-key="animation.id"
    :class="{
      'illu-inline--fit': widgetSchema?.fitHeight,
      'illu-inline--bleed': widgetSchema?.bleed,
    }"
  >
    <FigureWidget :record="animation" :fit="!!widgetSchema?.fitHeight" />
  </figure>
  <figure
    v-else-if="
      animation &&
      (mode === 'static' ||
        mode === 'fullscreen' ||
        (mode === 'interactive' && assetOk !== false))
    "
    class="illu-inline my-12 font-mono text-small"
    :data-figure-key="animation.id"
  >
    <figcaption
      v-if="title || railFigureLabel(animation) || mode === 'interactive'"
      class="mb-2 flex items-center justify-between gap-2"
    >
      <FigureHeading v-if="railFigureLabel(animation)" :record="animation" />
      <span v-else>{{ title }}</span>
      <button
        v-if="mode === 'interactive'"
        type="button"
        class="illu-expand"
        aria-label="View illustration fullscreen"
        @click="expanded = true"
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
    </figcaption>

    <!-- Interactive: render the live figure inline, scoped so it doesn't
         collide with the (hidden) desktop pane's global ids. -->
    <div v-if="mode === 'interactive'" class="illu-inline__stage">
      <!-- Mount only once the asset check passes; the stage's min-height
           reserves the space in the meantime. -->
      <IllustrationComp
        v-if="assetOk === true"
        :animation="animation"
        :scope-id="scopeId"
      />
    </div>

    <!-- Static: plain image or embedded video, full width. -->
    <template v-else-if="mode === 'static'">
      <VideoEmbed
        v-if="animation.youtubeID"
        :video="{ youtubeId: animation.youtubeID, title }"
        :show-caption="false"
      />
      <!-- Same missing-file failure mode as the Lottie assets: hide the broken
           image rather than showing the browser's broken-image glyph. -->
      <img
        v-else
        class="w-full h-auto"
        :src="publicAsset(posterSrc)"
        :alt="title"
        loading="lazy"
        @error="(e) => (e.target.style.display = 'none')"
      />
      <SourceElement v-if="animation.source" :source="animation.source" />
    </template>

    <!-- Fullscreen fallback: figure can't reflow inline; show a poster the
         user taps to open the real component in a fullscreen overlay. -->
    <button
      v-else-if="mode === 'fullscreen'"
      type="button"
      class="illu-inline__poster"
      @click="expanded = true"
    >
      <img
        class="w-full h-auto"
        :src="publicAsset(posterSrc)"
        :alt="title"
        loading="lazy"
        @error="(e) => (e.target.style.display = 'none')"
      />
      <span class="illu-inline__poster-cta">Tap to view illustration ⛶</span>
    </button>

    <!-- Shared fullscreen overlay (used by the poster and the expand button).
         Reuses the existing FullScreenIllustration, which renders any figure by
         its animationId at full scroll height. -->
    <Teleport to="body">
      <div
        v-if="expanded"
        class="illu-inline__overlay"
        role="dialog"
        aria-modal="true"
      >
        <button
          type="button"
          class="illu-inline__close"
          aria-label="Close"
          @click="expanded = false"
        >
          ✕
        </button>
        <div class="illu-inline__overlay-scroll">
          <FullScreenIllustration :paragraph="fsParagraph" />
        </div>
      </div>
    </Teleport>
  </figure>
</template>

<style scoped>
/* The heading as the figure shell draws it in the text column
   (IllustrationPlaceholder's inline toolbar): on the page's own ground, no
   band, the expand icon at the end of the row (OPENBRAIN-70). */
.illu-inline .figure-heading {
  flex: 1;
  min-width: 0;
  width: auto;
  padding: 0;
  background: transparent;
}

.illu-inline {
  width: 100%;
}
/* A figure widget inline: a box of its own, sized to the screen. */
.illu-inline--widget {
  height: min(80vh, 40rem);
}
.illu-inline--widget.illu-inline--fit {
  height: auto;
}
/* Edge to edge below the two-column reader, where the column is the page
   and centred in it (TextComp .ml-text). */
@media (max-width: 1023px) {
  .illu-inline--bleed {
    width: var(--app-w, 100vw);
    margin-left: calc(50% - var(--app-w, 100vw) / 2);
  }
}
/* The image sizes an image figure (FigureImages' flow mode), so a phone
   gets it full width rather than letterboxed in a fixed box. */
.illu-inline--shell {
  height: auto;
}

.illu-inline__stage {
  position: relative;
  width: 100%;
  min-height: 320px;
  /* IllustrationComp's label layers are position: fixed, written for the
     pinned desktop pane. Inline, fixed pinned every figure's labels to the
     top of the viewport, piled over the chapter opener (OPENBRAIN-68).
     Layout containment makes the stage their containing block, and paint
     containment keeps them inside it. */
  contain: layout paint;
}

/* The shell's 28px expand button; a finger gets 44px around it. */
.illu-expand {
  position: relative;
  flex: none;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  cursor: pointer;
  background: transparent;
  color: rgb(var(--color-ink));
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
}
.illu-expand::before {
  content: "";
  position: absolute;
  inset: -8px;
}
.illu-expand:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}
.illu-inline__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  cursor: pointer;
  background: transparent;
  border: 1px solid rgb(var(--color-line, 0 0 0) / 1);
  border-radius: var(--radius-control);
}

.illu-inline__poster {
  display: block;
  width: 100%;
  position: relative;
  cursor: pointer;
  border: 1px solid rgb(var(--color-line, 0 0 0) / 1);
  border-radius: var(--radius-control);
  overflow: hidden;
  background: transparent;
}

.illu-inline__poster-cta {
  position: absolute;
  inset-inline: 0;
  bottom: 0;
  padding: 0.3125rem;
  background: rgb(var(--color-bg, 247 245 240) / 0.85);
  text-align: center;
}

.illu-inline__overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: rgb(var(--color-bg, 247 245 240) / 1);
  overflow: hidden;
}

.illu-inline__overlay-scroll {
  width: 100%;
  height: 100%;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

.illu-inline__close {
  position: fixed;
  top: 0.46875rem;
  right: 0.46875rem;
  z-index: 101;
  background: rgb(var(--color-bg, 247 245 240) / 0.9);
}
</style>
