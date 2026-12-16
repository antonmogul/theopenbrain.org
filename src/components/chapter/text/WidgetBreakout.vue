<script setup>
import { publicAsset } from "@/helper/publicAsset.mjs";
/*
 * WidgetBreakout — an interactive widget placed inside the chapter prose.
 *
 * Two kinds, chosen by the paragraph's DB widget block:
 *   breakout  a card (title, blurb, credit) with "Open interactive", which
 *             mounts the widget full-screen in DemoModal. Nothing heavy loads
 *             until the reader asks for it.
 *   inline    the widget mounts in the flow of the text once the card
 *             scrolls near the viewport (or, with launchCard, on request),
 *             with a "Full screen" escape hatch to
 *             the same modal. Used where the author wants the tool in the
 *             flow of the text (RetINaBox at the end of Circuit computations).
 *
 * Inline stages are full-bleed at desktop widths. The prose column clips its
 * horizontal overflow (TextComp .ml-text, OPENBRAIN-4), which also clips a
 * transformed descendant, so a stage that merely slid left was invisible
 * left of the divider (OPENBRAIN-37). Instead the stage is Teleported out of
 * the column into `#reader-stage-layer`, a full-width absolutely positioned
 * layer TextComp renders beside the column, and pinned at the vertical
 * position of a same-height slot the card leaves behind. Below the desktop
 * breakpoint, or wherever the layer does not exist (Storybook, tests), the
 * stage stays in flow inside the card.
 *
 * The widget views are unchanged, self-styled pages (their own masthead and
 * responsive CSS); this component only decides when and where to mount them.
 * Every view in src/widgets/embeds.js was smoke-tested down to 390px, so the
 * prose column is a width they already handle.
 *
 * Every inline placement is a viewport of the chapter. FullBleed owns the
 * edge-to-edge plate and short scroll hold; the measured widget area drives
 * uploaded-frame fitting. Breakout cards still open on demand in a modal.
 */
import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  onMounted,
  nextTick,
  provide,
  ref,
  watch,
} from "vue";
import { useReaderEvents } from "@/composables/useReaderEvents";
import DemoModal from "@/components/chapter/demos/DemoModal.vue";
import FullBleed from "@/components/chapter/FullBleed.vue";
import { embedLoader, hasEmbed } from "@/widgets/embeds";
import FigureHeading from "@/components/chapter/Illus/FigureHeading.vue";
import { railFigureLabel } from "@/helper/railFigure";
import {
  WIDGET_FIT,
  WIDGET_SCROLLABLE,
  WIDGET_PART,
  WIDGET_SELECT,
  WIDGET_FIT_CONTENT,
  WIDGET_PHONE_FIT,
} from "@/widgets/uploaded/widgetHost";
import { useMediaQuery } from "@/composables/useMediaQuery";
import { READER_NARROW_QUERY } from "@/helper/readerLayout";
import {
  fetchUploadedWidget,
  uploadSlug,
} from "@/widgets/uploaded/useUploadedWidgets";

const props = defineProps({
  /** The `widget` object of a `{ type: "widget" }` paragraph. */
  placement: { type: Object, required: true },
  railPart: { type: Boolean, default: false },
});

// RetINaBox stays a quiet launch screen until the reader chooses to load it.
// The gate covers both the upload request and the component/iframe mount.
const launchCard = computed(() =>
  props.railPart ? null : props.placement?.launchCard || null
);
const activated = ref(false);
const recordEvent = useReaderEvents();
watch(activated, (value) => {
  if (value) recordEvent("widget_open", props.placement?.widgetId);
});
const canLoad = computed(() => !launchCard.value || activated.value);

const requestedId = computed(() => props.placement?.widgetId || "");
// While an upload isn't published, a placement may name a built-in view to
// show in its place (fallbackWidgetId): RetINaBox's Vue port stands in for
// Stuart's v3 until its migration is pushed (OPENBRAIN-141).
const fallbackId = computed(() => props.placement?.fallbackWidgetId || "");
const usingFallback = computed(
  () =>
    !!upload.value &&
    uploadReady.value === false &&
    !!fallbackId.value &&
    hasEmbed(fallbackId.value)
);
const widgetId = computed(() =>
  usingFallback.value ? fallbackId.value : requestedId.value
);
// A placement can ask to be the card below the two-column reader, where a
// desktop-sized tool would be squeezed into the column (narrowKind).
const narrow = useMediaQuery(READER_NARROW_QUERY);
const narrowed = computed(
  () => !props.railPart && narrow.value && !!props.placement?.narrowKind
);
const kind = computed(() => {
  if (props.railPart) return "inline";
  const k = narrowed.value ? props.placement.narrowKind : props.placement?.kind;
  return k === "inline" ? "inline" : "breakout";
});
const title = computed(() => props.placement?.title || widgetId.value);
// One screen of the chapter, with the pause (see the notes at the top).
const fullScreen = computed(() => kind.value === "inline");
const widgetStage = ref(null);
const stageHeight = ref(0);
provide(WIDGET_FIT, stageHeight);
provide(
  WIDGET_PHONE_FIT,
  computed(() => props.placement?.phoneFit || "")
);
provide(
  WIDGET_FIT_CONTENT,
  computed(() => props.railPart)
);
// A rail part must show the whole tool. Keep the existing fit fallback
// enabled here; ordinary vertical bands may still scroll long content.
provide(
  WIDGET_SCROLLABLE,
  computed(() => fullScreen.value && !props.railPart)
);
provide(
  WIDGET_PART,
  computed(() => props.placement?.part || "")
);
// A figure drawn in the text (below 1024px) starts in its record's state,
// as it does in the pane (OPENBRAIN-78; IllustrationInline names it).
provide(
  WIDGET_SELECT,
  computed(() => props.placement?.select || "")
);
let stageObserver = null;
watch(widgetStage, (el) => {
  stageObserver?.disconnect();
  const measure = () => {
    stageHeight.value = Math.floor(el?.clientHeight || 0);
  };
  measure();
  if (el && typeof ResizeObserver === "function") {
    stageObserver = new ResizeObserver(measure);
    stageObserver.observe(el);
  }
});
onBeforeUnmount(() => stageObserver?.disconnect());
// An uploaded widget ("upload:<slug>") that isn't published yet is a marker
// for a widget still to be built: the card says "Coming soon" and has
// nothing to open (OPENBRAIN-110).
const upload = computed(() => uploadSlug(requestedId.value));
const uploadReady = ref(null); // null while checking
watch(
  [upload, canLoad],
  async ([slug, allowed]) => {
    uploadReady.value = null;
    if (!slug || !allowed) return;
    try {
      const row = await fetchUploadedWidget(slug);
      if (slug === upload.value) uploadReady.value = !!row?.html;
    } catch {
      if (slug === upload.value) uploadReady.value = false;
    }
  },
  { immediate: true }
);
const comingSoon = computed(
  () => !!upload.value && uploadReady.value === false && !usingFallback.value
);
// The line over the title. A kicker only says what the reader needs to
// know: it isn't built yet, or what it is. The placement can name it
// (`kicker`: a widget block's, or a figure record's config.kicker through
// IllustrationInline; Loewi's "Otto's dream experiment", OPENBRAIN-190).
// Nothing else is said: no "Breakout box" over a card, or over a band inside
// a breakout box (Stuart, 14 Nov: "I'm not sure we need to label them as
// 'Breakout box B' etc. … can get removed from penfield widget as well",
// OPENBRAIN-193; 12 Nov, the same of the phrenology band and Loewi).
const kicker = computed(() => {
  if (comingSoon.value) return "Coming soon";
  const named = props.placement?.kicker;
  return typeof named === "string" ? named.trim() : "";
});
// A published upload shows its own title (the kit's layout), so the band
// doesn't repeat it.
const modalContentOwnsHeading = computed(
  () => !!upload.value && uploadReady.value === true
);
const ownsHeading = computed(
  () =>
    kind.value === "inline" && modalContentOwnsHeading.value && canLoad.value
);
const embeddable = computed(
  () => hasEmbed(widgetId.value) && !comingSoon.value
);

/* One async component per widget id, created lazily so the import() only
   fires when something actually renders it. */
const asyncCache = new Map();
function widgetComponent(id) {
  if (!asyncCache.has(id)) {
    asyncCache.set(
      id,
      defineAsyncComponent({
        loader: embedLoader(id),
        delay: 0,
      })
    );
  }
  return asyncCache.get(id);
}
const Widget = computed(() =>
  embeddable.value ? widgetComponent(widgetId.value) : null
);

const modalOpen = ref(false);
watch(modalOpen, (value) => {
  if (value) recordEvent("widget_open", props.placement?.widgetId);
});
const legendExpand = ref(null);
let modalHref = "";
let restoreLegendFocus = false;
function modalNavigation() {
  restoreLegendFocus = false;
}
onBeforeUnmount(() => window.removeEventListener("popstate", modalNavigation));
function openModal() {
  modalHref = window.location.href;
  restoreLegendFocus = true;
  window.addEventListener("popstate", modalNavigation);
  activated.value = true;
  modalOpen.value = true;
}
async function closeModal() {
  modalOpen.value = false;
  window.removeEventListener("popstate", modalNavigation);
  // Phrenology's slotted trigger is remounted with the inline widget. The
  // modal cannot return focus to the original, now-disconnected button.
  await nextTick();
  if (
    restoreLegendFocus &&
    !modalOpen.value &&
    window.location.href === modalHref
  )
    legendExpand.value?.focus({ preventScroll: true });
}

/* Inline stages mount when they come within ~1.5 screens of the viewport.
   Without IntersectionObserver (old browsers, some test environments) they
   mount immediately — correct, just eager. */
const rootEl = ref(null);
const nearViewport = ref(false);
let observer = null;

onMounted(() => {
  if (kind.value !== "inline") return;
  if (typeof IntersectionObserver !== "function" || !rootEl.value) {
    nearViewport.value = true;
    return;
  }
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        nearViewport.value = true;
        observer?.disconnect();
        observer = null;
        // Re-measure right before the reader reaches the stage: a
        // position-only reflow above it (same #container height) is not
        // something the ResizeObserver can see.
        scheduleSync();
      }
    },
    { rootMargin: props.railPart ? "0px" : "150% 0px" }
  );
  observer.observe(rootEl.value);
});

onBeforeUnmount(() => {
  observer?.disconnect();
  observer = null;
});

const inlineMounted = computed(
  () =>
    kind.value === "inline" &&
    canLoad.value &&
    nearViewport.value &&
    !modalOpen.value
);

/* Full-bleed at desktop widths (OPENBRAIN-37): FullBleed teleports the stage
   into TextComp's stage layer and keeps a same-height slot (OPENBRAIN-72). */
const fullBleed = ref(null);
const scheduleSync = () => fullBleed.value?.sync();

async function loadInline() {
  if (kind.value !== "inline") {
    openModal();
    return;
  }
  activated.value = true;
  await nextTick();
  // The button leaves the DOM; keep keyboard readers at the loaded stage.
  widgetStage.value?.focus({ preventScroll: true });
}

const headingId = computed(
  () => `widget-breakout-${props.placement?.placementId || widgetId.value}`
);
</script>

<template>
  <!-- <aside>, not <section>: the reader gives every section min-height:100vh
       and a 15rem bottom pad (index.css .chapter-reader section). -->
  <aside
    ref="rootEl"
    class="wb noHighlight"
    :class="[
      `wb--${kind}`,
      { 'wb--unavailable': !embeddable, 'wb--rail': railPart },
    ]"
    :data-widget-breakout="widgetId"
    @pointerdown.capture="
      kind === 'inline' && recordEvent('widget_open', widgetId)
    "
    @keydown.capture="kind === 'inline' && recordEvent('widget_open', widgetId)"
    :aria-labelledby="headingId"
  >
    <!-- One block for both kinds. For inline widgets it is the dark band
         the Figma review file draws (OPENBRAIN-112): label, widget and a
         slim footer in one piece, which at desktop widths teleports whole
         into TextComp's stage layer while this slot keeps its height (see
         the notes at the top). A breakout stays a card in the column. -->
    <FullBleed
      ref="fullBleed"
      v-slot="{ floating }"
      :enabled="kind === 'inline' && !railPart"
      :viewport="fullScreen && !railPart"
      class="wb-fb"
      :class="{ 'wb-slot': kind === 'inline' }"
    >
      <div class="wb-layout">
        <div
          class="wb-body"
          :class="{
            'wb-band': kind === 'inline',
            'wb-body--floating': floating,
            'wb-body--full': fullScreen,
          }"
        >
          <header
            v-if="
              !railPart || !ownsHeading || kicker || railFigureLabel(placement)
            "
            class="wb-head"
            :class="{
              'wb-head--owned': ownsHeading,
              'wb-head--full': fullScreen && !ownsHeading,
            }"
          >
            <!-- No "Interactive" label (Stuart, 13 Oct): the book doesn't
               label its other figures by kind. See `kicker` below. -->
            <p v-if="kicker" class="wb-kicker">
              <span v-if="!fullScreen" class="wb-dot" aria-hidden="true"></span>
              {{ kicker }}
            </p>
            <!-- A kit-built upload carries its own title and instructions, so
               in the band ours is for screen readers only. -->
            <FigureHeading
              v-if="railFigureLabel(placement)"
              :id="headingId"
              :record="{ ...placement, title }"
              ground="dark"
            />
            <div :class="{ 'wb-sr': ownsHeading }">
              <h3
                v-if="!railFigureLabel(placement)"
                :id="headingId"
                class="wb-title"
              >
                {{ title }}
              </h3>
              <p v-if="placement.blurb" class="wb-blurb">
                {{ placement.blurb }}
              </p>
            </div>
            <p v-if="narrowed" class="wb-note">
              Made for a larger screen: it opens full screen.
            </p>
          </header>
          <h3 v-else :id="headingId" class="wb-sr">{{ title }}</h3>

          <!-- inline: the widget lives here once it is near the viewport. -->
          <div
            v-if="kind === 'inline' || (launchCard && !activated)"
            ref="widgetStage"
            :tabindex="launchCard && !activated ? -1 : 0"
            role="region"
            class="wb-stage"
            :class="{ 'wb-stage--floating': floating }"
            :data-widget-stage="widgetId"
            :aria-labelledby="headingId"
          >
            <div v-if="launchCard && !activated" class="wb-launch">
              <img
                :src="publicAsset(launchCard.image)"
                alt="RetINaBox logo"
                width="138"
                height="138"
              />
              <p>{{ launchCard.prompt }}</p>
              <button
                type="button"
                class="wb-btn wb-btn--primary"
                @click="loadInline"
              >
                {{ launchCard.button }}
              </button>
            </div>
            <component :is="Widget" v-else-if="inlineMounted && Widget">
              <template v-if="widgetId === 'phrenology' && fullScreen" #actions>
                <button
                  ref="legendExpand"
                  type="button"
                  class="wb-btn wb-btn--expand wb-btn--legend"
                  aria-label="Full screen"
                  title="Full screen"
                  @click="openModal"
                >
                  <!-- The figure toolbar's expand icon (IllustrationPlaceholder
                       .fig-fs-btn), so the book has one (OPENBRAIN-91). -->
                  <svg
                    aria-hidden="true"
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
              </template>
            </component>
            <div v-else-if="comingSoon" class="wb-missing">
              This interactive is being built. It will appear here when it's
              ready.
            </div>
            <div v-else-if="!embeddable" class="wb-missing">
              This interactive is not available in the reader yet.
            </div>
            <div v-else class="wb-stage-placeholder" aria-hidden="true"></div>
          </div>

          <footer
            v-if="widgetId !== 'phrenology' || !fullScreen"
            class="wb-foot"
          >
            <div class="wb-actions">
              <button
                v-if="embeddable && (!launchCard || activated)"
                type="button"
                class="wb-btn wb-btn--primary"
                :class="{ 'wb-btn--expand': kind === 'inline' }"
                :aria-label="kind === 'inline' ? 'Full screen' : undefined"
                :title="kind === 'inline' ? 'Full screen' : undefined"
                @click="openModal"
              >
                <svg
                  v-if="kind === 'inline'"
                  aria-hidden="true"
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
                <span v-else>Open interactive</span>
              </button>
              <RouterLink
                v-if="placement.route && kind !== 'inline'"
                :to="placement.route"
                class="wb-btn"
                target="_blank"
                rel="noopener"
              >
                Open in new tab
              </RouterLink>
            </div>
            <!-- The full-screen band's toolbar names the credit beside the
               expand icon, as the figure toolbar names its figure. -->
            <p v-if="fullScreen && placement.credit" class="wb-credit">
              {{ placement.credit }}
            </p>
          </footer>
        </div>
      </div>
    </FullBleed>

    <DemoModal
      :show="modalOpen"
      :title="title"
      wide
      :content-owns-heading="modalContentOwnsHeading"
      @close="closeModal"
    >
      <component :is="Widget" v-if="modalOpen && Widget" />
    </DemoModal>
  </aside>
</template>

<style scoped>
.wb.wb--rail {
  height: 100%;
  margin: 0;
  border: 0;
}
.wb--rail :deep(.fb-stage),
.wb--rail .wb-fb,
.wb--rail .wb-layout {
  height: 100%;
  min-height: 0;
}
.wb {
  --wb-pad: 1.5rem;
  /* Inside a chapter the card is the chapter's colour, not the global
     magenta (OPENBRAIN-98). */
  --wb-accent: var(--color-chapter, var(--color-accent));
  position: relative;
  margin: 2.5rem 0;
  border: 1px solid rgb(var(--color-line));
  border-left: 4px solid rgb(var(--wb-accent));
  border-radius: 0;
  background: rgb(var(--color-paper));
  color: rgb(var(--color-ink));
  font-family: var(--font-ui);
  overflow: hidden;
}

/* Inline widgets are a dark band, not a card (OPENBRAIN-112): the label,
   the widget and a slim footer on one --color-dark-surface plate, as the
   Figma review file draws them. The band breaks out of the prose column at
   desktop widths (below), so the aside must not clip it. */
.wb--inline {
  overflow: visible;
  border: 0;
  background: transparent;
}

/* The body may be teleported out of the aside, so it restates what it
   would otherwise inherit from .wb. */
.wb-body {
  --wb-pad: 1.5rem;
  --wb-accent: var(--color-chapter, var(--color-accent));
  font-family: var(--font-ui);
}

.wb-band {
  --wb-gutter: var(--wb-pad);
  background: rgb(var(--color-dark-surface));
  color: #fff;
}

/* Full width: titles keep a readable inset; the widget itself is flush. The band is keyed
   on its own class, not on .wb--inline: at desktop widths it is teleported
   out of the aside. */
.wb-band.wb-body--floating {
  --wb-gutter: clamp(1rem, 4vw, 4rem);
}

.wb-band .wb-head {
  padding: 1.25rem var(--wb-gutter) 1rem;
}

.wb-band .wb-kicker {
  margin: 0;
  color: rgb(255 255 255 / 0.7);
}

.wb-band .wb-title {
  margin-top: 0.5rem;
  color: #fff;
}

.wb-band .wb-blurb {
  color: rgb(255 255 255 / 0.72);
}

.wb-band .wb-credit {
  order: 0;
}

.wb-band .wb-note,
.wb-band .wb-credit,
.wb-band .wb-missing {
  color: rgb(255 255 255 / 0.6);
}

.wb-band .wb-stage {
  margin: 0;
  border: 0;
  background: transparent;
  padding: 0;
}

/* This built-in page uses the reader's dark ink and a transparent root.
   Give it the paper ground it has on its standalone route. */
.wb-band .wb-stage[data-widget-stage="direction-selectivity"] {
  background: rgb(var(--color-bg));
}

.wb-band .wb-stage-placeholder {
  background: repeating-linear-gradient(
    -45deg,
    rgb(255 255 255 / 0.06) 0 8px,
    transparent 8px 16px
  );
}

.wb-band .wb-foot {
  margin-top: 1rem;
  padding: 0.5rem var(--wb-gutter);
  border-top: 1px solid rgb(255 255 255 / 0.12);
}

.wb-band .wb-btn {
  min-height: 2.75rem;
  border-color: rgb(255 255 255 / 0.4);
  color: #fff;
}

.wb-band .wb-btn:hover {
  background: rgb(255 255 255 / 0.1);
}

.wb-band .wb-btn--primary {
  border-color: #fff;
  background: #fff;
  color: rgb(var(--color-dark-surface));
}

.wb-band .wb-btn--primary:hover {
  background: rgb(255 255 255 / 0.85);
}

/* Visually hidden, still the band's accessible name. */
.wb-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

.wb-head {
  padding: var(--wb-pad) var(--wb-pad) 0.75rem;
}

.wb-kicker {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0 0 0.5rem;
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}

.wb-dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: rgb(var(--wb-accent));
}

.wb-title {
  margin: 0;
  padding: 0; /* global h3 rule adds vertical padding */
  font-size: var(--ui-size-20);
  line-height: 1.3;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.wb-blurb {
  margin: 0.5rem 0 0;
  font-family: var(--font-body);
  font-size: var(--ui-size-16);
  line-height: 1.55;
  color: rgb(var(--color-ink) / 0.8);
  max-width: 60ch;
}

.wb-note {
  margin: 0.5rem 0 0;
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  color: rgb(var(--color-mute));
}

.wb-stage {
  margin: 0.75rem 0 0;
  border-top: 1px solid rgb(var(--color-line));
  border-bottom: 1px solid rgb(var(--color-line));
  background: rgb(var(--color-bg));
  /* Widget views bring their own page padding; keep ours minimal. */
  padding: 0.5rem;
  container-type: inline-size;
  /* A widget that fills the screen on its own route sizes to its content
     here (PhrenologyView). */
  --widget-min-h: 0px;
}

/* RetINaBox's original eye mark, on an intentionally quiet launch screen. */
.wb-launch {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1.5rem;
  min-height: 22rem;
  padding: 2rem var(--wb-gutter, var(--wb-pad));
  text-align: center;
}
.wb-launch img {
  width: clamp(5rem, 12vw, 8.625rem);
  height: auto;
}
.wb-launch p {
  max-width: 32ch;
  margin: 0;
  font-size: var(--ui-size-20);
  line-height: 1.5;
}

/*
 * Full-bleed inline stage (OPENBRAIN-37). The widget views size their layout
 * from the viewport (their own @media rules), so inside a ~460–580px prose
 * column a 1180px-wide tool like RetINaBox overflows. At the reader's
 * desktop breakpoint the stage is teleported into #reader-stage-layer (a
 * full-width layer beside the clipped prose column, see TextComp) and
 * absolutely positioned at the slot's offset, so it spans the real content
 * width (--app-w, scrollbar excluded — helper/appWidth.js, OPENBRAIN-4) and
 * paints over the fixed illustration pane the way a break in the reading
 * flow should. Nothing is transformed and nothing leaves the layer's box,
 * so the document's scrollable width is unchanged.
 */
/* FullBleed positions the whole band; its gutter is --wb-gutter above. */

/* FullBleed owns the viewport and the short scroll hold for every inline
   placement, including blocks authored directly in the database. */
.wb-layout {
  display: flex;
  flex-direction: column;
}
.wb-body--full {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}
.wb-body--full .wb-stage {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  --widget-body-min-h: 0px;
  /* Long built-in tools scroll inside their viewport, like uploaded frames. */
  overflow: auto;
  overscroll-behavior-x: contain;
}
.wb-body--full .wb-stage > :deep(*) {
  width: 100%;
  flex: 1;
  min-height: 0;
}
.wb-body--full .wb-head--owned {
  padding: 1.875rem var(--wb-gutter) 0.5rem;
}
/* An upload shows its own title; the band's kicker still sits centred over
   it, as it does over the band's own heading (OPENBRAIN-168). */
.wb-body--full .wb-head--owned .wb-kicker {
  justify-content: center;
  margin: 0;
}
/* The full-screen band's heading (Widget Library Figma 68:83, 68:87,
   OPENBRAIN-162): centred, the kicker over the title in the subhead role,
   the line under it at 20px, as the breakout panels centre theirs. */
.wb-head > .figure-heading {
  padding: 1.25rem 0;
}

.wb-head--full {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 1.875rem var(--wb-gutter) 1rem;
  text-align: center;
}
.wb-head--full .wb-kicker {
  justify-content: center;
  margin: 0 0 0.75rem;
  letter-spacing: 0.08em;
}
/* Medium, on a 45px line, with the 26px line under it (Figma 169:68,
   169:70; it was semibold on a looser line). */
.wb-head--full .wb-title {
  margin: 0;
  font-size: var(--type-subhead-size, 2.25rem);
  line-height: 1.25;
  font-weight: 500;
  letter-spacing: 0.014em;
}
.wb-head--full .wb-blurb {
  max-width: 29em;
  margin: 1rem auto 0;
  font-family: var(--font-ui);
  font-size: var(--ui-size-20);
  line-height: 1.3;
  letter-spacing: 0.025em;
  color: #eceae4;
}
/* The band's toolbar (Figma 68:264), the figure toolbar's row on the dark
   pane: the bare expand icon, then the credit in mono caps. It was a
   boxed button pinned top right over the widget. The icon is the pane's
   own, drawing and colour (Maura, 25 Nov, OPENBRAIN-91: "consistent with
   the ones on the left side"): the four corners in the label's amber,
   white on a wash under the pointer. */
.wb-body--full .wb-foot {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  column-gap: 0.625rem;
  margin: 0;
  padding: 0.75rem var(--wb-gutter) 1.5rem;
  border: 0;
  background: transparent;
}
/* In a side-scrolling box the band is one screen of the track, and the
   tool should have all of it it can (Stuart, 7 Dec, on RetINaBox: "as
   fullscreen as possible"; OPENBRAIN-83): the row under it is only as tall
   as its button needs. */
.wb--rail .wb-body--full .wb-foot {
  padding-block: 0.5rem;
}
.wb-body--full .wb-actions {
  display: contents;
}
.wb-body--full .wb-btn--expand {
  width: 28px;
  height: 28px;
  min-height: 0;
  margin: -7px; /* the 14px icon flush with the gutter, a 28px hit area */
  padding: 0; /* .wb-btn's padding is declared later and would squash it */
  border-color: transparent;
  background: transparent;
  /* The figure label's colour, which it leads (OPENBRAIN-82). */
  color: var(--figure-label-dark);
}
/* The phrenology widget draws the button in its own footer (its `actions`
   slot): beside the citation it is the same 28px button, and on a phone,
   in the widget's legend row, a finger's 44px. */
.wb-body--full .wb-btn--legend {
  flex-shrink: 0;
}
@media (max-width: 759.98px) {
  .wb-body--full .wb-btn--legend {
    width: 44px;
    height: 44px;
    min-width: 44px;
    min-height: 44px;
    margin: 0;
  }
}
.wb-body--full .wb-btn--expand svg {
  width: 14px;
  height: 14px;
}
.wb-body--full .wb-btn--expand:hover {
  border-color: transparent;
  background: rgb(255 255 255 / 0.1);
  color: #fff;
}
.wb-body--full .wb-credit {
  order: 0;
  margin: 0;
  font-size: var(--ui-size-14);
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #fff;
}
.wb-btn--expand {
  width: 44px;
  height: 44px;
  padding: 0;
  justify-content: center;
}
.wb-body :deep(button),
.wb-body :deep([role="button"]) {
  border-radius: 0;
}

.wb-stage-placeholder {
  min-height: 12rem;
  background: repeating-linear-gradient(
    -45deg,
    rgb(var(--color-line) / 0.25) 0 8px,
    transparent 8px 16px
  );
  border-radius: 0;
}

.wb-missing {
  padding: 1.5rem;
  font-size: 0.95rem;
  color: rgb(var(--color-mute));
}

.wb-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1rem;
  padding: 0.9rem var(--wb-pad) var(--wb-pad);
}

.wb-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.wb-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.55rem 1rem;
  border: 1px solid rgb(var(--color-ink));
  border-radius: 0;
  background: transparent;
  color: rgb(var(--color-ink));
  font-family: var(--font-mono);
  font-size: 0.8rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  text-decoration: none;
  cursor: pointer;
  transition:
    background-color 0.15s,
    color 0.15s;
}

.wb-btn:hover {
  background: rgb(var(--color-ink) / 0.06);
}

.wb-btn:focus-visible {
  outline: 3px solid rgb(var(--wb-accent));
  outline-offset: 2px;
}

.wb-btn--primary {
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
}

.wb-btn--primary:hover {
  background: rgb(var(--wb-accent));
  border-color: rgb(var(--wb-accent));
}

.wb-credit {
  margin: 0;
  /* After the buttons on a card, before them in a band. */
  order: 2;
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  color: rgb(var(--color-mute));
}

/* Below the two-column reader the card is a band across the page, like the
   figures (OPENBRAIN-98): rules above and below, the header in line with
   the text, the widget flush to the edges. It was a rounded card inside the
   column with the widget inset in a second frame. */
@media (max-width: 1023px) {
  .wb {
    width: var(--app-w, 100vw);
    margin-left: calc(
      50% - var(--app-w, 100vw) / 2
    ); /* the column is centred */
    border-width: 1px 0;
    border-left: 0;
    border-radius: 0;
  }
  /* The text column's own gutter (TextComp .ml-text), resolved against the
     band, which is as wide as the column's box. */
  .wb-head,
  .wb-foot {
    padding-left: var(--narrow-gutter, 0.9375rem);
    padding-right: var(--narrow-gutter, 0.9375rem);
  }
  .wb-kicker {
    color: rgb(var(--wb-accent));
  }
  .wb-stage {
    padding: 0;
    border-bottom: 0;
  }
  /* The band runs edge to edge with no rules; the widget is flush. */
  .wb--inline {
    border: 0;
  }
  .wb-band {
    --wb-gutter: var(--narrow-gutter, 0.9375rem);
  }
  .wb-band .wb-stage {
    padding: 0;
  }
}

/* On a phone the full-screen band's heading gives its height to the widget
   (OPENBRAIN-190; Stuart on an iPhone mini, where the phrenology skull was
   155px tall): the title near the top, its line a size down, and less air
   under the toolbar. */
@media (max-width: 767.98px) {
  .wb-head--full {
    padding-top: 1rem;
    padding-bottom: 0.5rem;
  }
  .wb-head--full .wb-blurb {
    margin-top: 0.375rem;
    font-size: var(--ui-size-16);
  }
  .wb-body--full .wb-foot {
    padding-bottom: 0.75rem;
  }
}

[data-reduce-motion="1"] .wb-btn {
  transition: none;
}
</style>
