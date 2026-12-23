<script setup>
import { publicAsset } from "@/helper/publicAsset.mjs";
/* Breakouts occupy the reader width and keep their artwork inside their
 * own stage. Short boxes read as one viewport-sized panel; long manuscript
 * text remains in normal vertical flow. A listed box can instead be read
 * sideways: the rail (OPENBRAIN-163, 187, helper/exploreRail.js; the script
 * and styles for it are marked below). From the two-column breakpoint the
 * box pins and the page's scroll moves its track; below it the track is a
 * native swipe and the page's scroll is never taken over. A phone's box is
 * one full screen (OPENBRAIN-210; Maura's board, Figma 3889:29894): a cover,
 * then a page of text or a figure at a time, one bar over the foot of the
 * page (SwipeBar.vue), and while it fills the screen the book's own chrome
 * steps aside (helper/boxLanded.js).
 *
 * The pause (Stuart, 24 Sep and 13 Oct: "pause in the vertical scroll when
 * we enter a breakout box"). From the two-column breakpoint up, once the
 * box reaches the top bar it stays put, heading and opening text together,
 * for a short scroll (BX_PAUSE) before the page moves on: the box is a
 * different space, and the reader notices arriving in it. It is the whole
 * box that holds, never a title card on its own (the 7 Oct review), and
 * reduced motion turns it off.
 *
 * Treatment (OPENBRAIN-153, 157). The History redesign draws a box as a
 * colour panel with white text and a centred heading; the creator picks one
 * per box in the chapter editor (sections.box_treatment), the map in
 * helper/breakoutTreatment.js answers for a chapter, and the pale card
 * stays the default where both are silent. Every colour the box paints
 * goes through the --bx-* custom properties set per treatment on the frame,
 * so the four looks are one set of rules, and the pause's room (also
 * painted in the box's colour) follows along. */
import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  provide,
  ref,
  unref,
  watch,
} from "vue";
import FullBleed from "@/components/chapter/FullBleed.vue";
import BoxTitleCard from "./BoxTitleCard.vue";
import SwipeBar from "./SwipeBar.vue";
import DemoModal from "@/components/chapter/demos/DemoModal.vue";
import { normalizeBoxCard } from "@/helper/boxCard.mjs";
import {
  CARD_NEAR,
  cardFrame,
  cardExcerptOf,
  cardLeadFigureId,
  cardLeadIsPlate,
  cardLeadPicture,
} from "@/helper/boxTitleCard";
import { useFigureRecords } from "@/composables/useFigureSources";
import {
  DARK_BOX_TREATMENTS,
  boxTreatmentFor,
  normalizeBoxTreatment,
} from "@/helper/breakoutTreatment";
import {
  RAIL_MIN_HEIGHT_QUERY,
  SWIPE_LANDING_CHAPTERS,
  boxIsRail,
  railLayoutOf,
} from "@/helper/exploreRail";
import { useExploreRail } from "@/composables/useExploreRail";
import { useMediaQuery } from "@/composables/useMediaQuery";
import { readerTopInset, scrollToY } from "@/helper/readerJump";
import { clearBoxLanded, markBoxLanded } from "@/helper/boxLanded";
import {
  SWIPE_LANDED_RATIO,
  plateAtStop,
  swipeBarState,
} from "@/helper/swipeBox";

const props = defineProps({
  /** The box section (kind "box"): id, slug and title. */
  section: { type: Object, required: true },
  /** Its letter ("A", "B", …). */
  label: { type: String, default: "" },
  pairedExplores: { type: Boolean, default: false },
  /** "pale" | "dark" | "plate" | "chapter" (or the older "violet"); unset
   *  resolves from the section and the chapter (TextComp provides
   *  chapterSlug). Stories set it directly. */
  treatment: { type: String, default: "" },
  /** Read sideways (helper/exploreRail.js). Unset resolves from the
   *  section and the chapter; stories and tests set it directly. */
  rail: { type: Boolean, default: undefined },
});

const chapterSlug = inject("chapterSlug", null);
const slugOfChapter = () => chapterSlug?.value ?? chapterSlug;
const treatment = computed(
  () =>
    normalizeBoxTreatment(props.treatment) ||
    boxTreatmentFor(props.section, slugOfChapter())
);
/* The panels share one layout (centred heading, no badge, full bleed on
   phones); only their palette differs. The two dark plates also share the
   Explore card on the plate (bx--dark). */
const panel = computed(() => treatment.value !== "pale");
const dark = computed(() => DARK_BOX_TREATMENTS.includes(treatment.value));

const titleId = computed(() => `box-title-${props.section.id}`);

/* The rail (OPENBRAIN-163, 187): a box read sideways, in one of two modes.
   "track" where the box floats full width (from the two-column breakpoint,
   in the reader) on a screen tall enough for a track: pinned while the
   page's scroll moves it. "swipe" where the box is in the column (phones,
   tablets, and Storybook, which has no stage layer): a native swipe with
   scroll snapping, never pinned. A box that floats on a short screen runs
   down the page. The text it frames reads the same mode (provide), so box
   and parts switch together. */
const fullBleed = ref(null);
const pauseEl = ref(null);
const boxEl = ref(null);
const trackEl = ref(null);
const layout = computed(() => railLayoutOf(props.section));
// Rails containing widgets use the whole stage; reading-column gutters and a
// repeated heading belong to prose parts, not to full-screen tools.
const hasScreens = computed(
  () =>
    !!layout.value?.parts.length &&
    layout.value.parts.some((part) => part.screen)
);
const wantsRail = computed(
  () =>
    !!layout.value && (props.rail ?? boxIsRail(props.section, slugOfChapter()))
);
const tallEnough = useMediaQuery(RAIL_MIN_HEIGHT_QUERY);
const mode = computed(() => {
  if (!wantsRail.value) return null;
  if (fullBleed.value?.floating) return tallEnough.value ? "track" : null;
  return "swipe";
});
const railOn = computed(() => mode.value === "track");
const swipeOn = computed(() => mode.value === "swipe");
provide("exploreRail", mode);
provide("breakoutBox", true);
const parts = computed(() =>
  mode.value
    ? layout.value.parts.map((part) => ({ id: part.id, title: part.title }))
    : []
);
/* Named parts (a box of Explore paragraphs) are listed by name; any other
   box's track says how far along it is. */
const named = computed(() => !!layout.value?.named);
const hasTail = computed(() => !!mode.value && !!layout.value?.tail.length);

/* The title card (OPENBRAIN-77, helper/boxTitleCard.js): a sideways box
   whose first part leads with a picture opens on that picture. On the
   pinned track the card lies over the box for the first stretch of the pin
   and the page's scroll plays it (driveCard); under reduced motion and on
   the phone's swipe track it is a still block before the box. Not while a
   creator is editing: the card would lie over the text being edited. */
const editing = inject("isCreator", null);
const cardEl = ref(null);
const leadFigureId = computed(() =>
  wantsRail.value ? cardLeadFigureId(layout.value) : ""
);
const leadRecords = useFigureRecords(() =>
  leadFigureId.value ? [leadFigureId.value] : []
);
const ownCard = computed(() => normalizeBoxCard(props.section.box_card));
const cardPicture = computed(() =>
  mode.value && !unref(editing) && ownCard.value?.enabled !== false
    ? ownCard.value?.image ||
      (ownCard.value?.layers?.length
        ? { src: "", alt: ownCard.value.layers[0].alt }
        : null) ||
      cardLeadPicture(layout.value, leadRecords.value[0] || null)
    : null
);
const cardExcerpt = computed(() =>
  cardPicture.value ? (ownCard.value?.quote ?? cardExcerptOf(layout.value)) : ""
);
/* How far past its pin the box is, as the card last heard it. */
let cardScrolled = -Infinity;
let cardIntro = 0;
function driveCard(scrolled, intro) {
  cardScrolled = scrolled;
  cardIntro = intro;
  const move = intro ? cardFrame(scrolled / intro).move : 1;
  boxEl.value?.style.setProperty(
    "--rail-entry-offset",
    `${(1 - move) * (boxEl.value?.clientWidth || 0)}px`
  );
  if (!intro) return;
  cardEl.value?.drive?.({
    progress: scrolled / intro,
    near: scrolled > -(window.innerHeight || 0) * CARD_NEAR,
  });
}
const {
  pinned,
  reduced,
  room,
  lead,
  stickyTop,
  active,
  atStart,
  atEnd,
  stop,
  stopCount,
  next,
  prev,
  goToPart,
  enter,
} = useExploreRail({
  mode,
  pauseEl,
  boxEl,
  scrollerEl: trackEl,
  card: () => !!cardPicture.value,
  onDrive: driveCard,
});
/* A phone's box always opens on a cover, the first page of its track
   (OPENBRAIN-210). Its picture is the box's card image or its lead picture,
   when the track can give that one up (a plate, or an authored card image);
   a box with neither opens on its own ground and ink. The words are the
   card's quotation, else the opening of the box's first paragraph. Not while
   a creator is editing. */
const coverOn = computed(() => swipeOn.value && !unref(editing));
const coverPicture = computed(() => {
  const picture = cardPicture.value;
  if (!coverOn.value || !picture) return null;
  if (ownCard.value?.image || ownCard.value?.layers?.length) return picture;
  if (SWIPE_LANDING_CHAPTERS.includes(slugOfChapter())) return picture;
  return cardLeadIsPlate(layout.value, leadRecords.value[0] || null)
    ? picture
    : null;
});
const coverExcerpt = computed(() =>
  coverOn.value ? (ownCard.value?.quote ?? cardExcerptOf(layout.value)) : ""
);
const cardVariant = computed(() => {
  if (coverOn.value) return "landing";
  if (!cardPicture.value) return null;
  const still = mode.value === "swipe" || reduced.value;
  if (!still) return "pinned";
  // A still card takes the picture off the track, which only a plate can
  // give up.
  if (
    !ownCard.value?.image &&
    !ownCard.value?.layers?.length &&
    !cardLeadIsPlate(layout.value, leadRecords.value[0] || null)
  )
    return null;
  return mode.value === "swipe" ? "simple" : "static";
});
/* Under a still card nothing repeats: the card carries the box's title
   (the box's own heading stays for screen readers and as the box's name)
   and its lead picture (the first part leaves that plate off the track:
   RailPart reads this; the card's expand button opens it full screen). */
const stillCard = computed(() =>
  ["simple", "static", "landing"].includes(cardVariant.value)
);
const phoneLanding = computed(() => cardVariant.value === "landing");
const ownsLead = computed(() => {
  const picture = coverOn.value ? coverPicture.value : cardPicture.value;
  return (
    !!picture?.src &&
    picture.src ===
      cardLeadPicture(layout.value, leadRecords.value[0] || null)?.src
  );
});
provide(
  "railLeadOnCard",
  computed(() => stillCard.value && ownsLead.value)
);
const cardExpanded = ref(false);
function expandCardPicture() {
  if (!ownsLead.value) {
    cardExpanded.value = true;
    return;
  }
  trackEl.value?.querySelector("[data-rail-card-figure] .rf-zoom")?.click();
}
// The track's half of the contract in helper/exploreRail.js.
const trackAttrs = computed(() =>
  mode.value
    ? {
        tabindex: 0,
        role: "group",
        "aria-label": `${props.section.title}: ${parts.value.length} ${
          parts.value.length === 1 ? "part" : "parts"
        }, side by side`,
        "data-rail-scroller": "",
        "data-rail-mode": mode.value,
        "data-rail-pinned": pinned.value ? "1" : "0",
        "data-rail-lead": lead.value,
        "data-rail-top": stickyTop.value,
      }
    : {}
);
const pad2 = (n) => String(n).padStart(2, "0");

/* "Keep going ↓": on down the chapter, past the box (and the widget that
   follows its track): the next thing lands below the top bar. */
function keepGoing() {
  const el = pauseEl.value;
  if (!el) return;
  scrollToY(
    () =>
      el.getBoundingClientRect().bottom +
      (window.scrollY || window.pageYOffset || 0) -
      readerTopInset()
  );
}

/* "more": into the box. On the pinned track that is the start of the
   track, past the card (and focus goes with it: the button is about to be
   out of sight); for a still card, the box below it. */
let entering = false;
function intoBox() {
  if (phoneLanding.value) {
    next();
    trackEl.value?.focus?.({ preventScroll: true });
    return;
  }
  if (cardVariant.value === "pinned") {
    entering = true;
    enter();
    trackEl.value?.focus?.({ preventScroll: true });
    setTimeout(() => (entering = false), 0);
    return;
  }
  const el = boxEl.value;
  if (!el) return;
  scrollToY(
    () =>
      el.getBoundingClientRect().top +
      (window.scrollY || window.pageYOffset || 0) -
      readerTopInset()
  );
}
/* Keyboard focus that lands in the box while the card still covers it
   (Tab past Skip, a link in the first part) would be focus on something
   the reader cannot see: the page goes to the track at once. A timer, so
   the track's own answer to the focus comes first (a later part scrolls
   into view and the page follows it there). */
function onBoxFocus(event) {
  if (cardVariant.value !== "pinned" || entering) return;
  if (event.target === boxEl.value) return; // a named-box jump focuses its heading
  if (event.target?.closest?.("[data-box-title-card]")) return;
  const covering = () =>
    cardIntro > 0 &&
    cardScrolled < cardIntro &&
    cardScrolled > -(window.innerHeight || 0);
  if (!covering()) return;
  setTimeout(() => {
    if (covering()) enter({ instant: true });
  }, 0);
}

/* ── A phone's box on screen (OPENBRAIN-210) ───────────────────────────────
   The bar over the page: where the reader is (the stops the track counts,
   less the cover) and, on a figure's page, the figure's caption, which the
   plate carries as data-plate-* (RailFigure) and the bar shows beside its
   arrows. */
const barState = computed(() =>
  swipeBarState({
    stop: stop.value,
    stopCount: stopCount.value,
    cover: phoneLanding.value,
  })
);
const plate = ref(null);
function readPlate() {
  plate.value = swipeOn.value ? plateAtStop(trackEl.value, stop.value) : null;
}
watch([stop, stopCount, swipeOn], () => nextTick(readPlate), {
  flush: "post",
  immediate: true,
});
/* A figure's record can arrive after the page is first drawn. */
let plateWatch = null;
let plateQueued = false;
watch(
  [swipeOn, trackEl],
  ([on, track]) => {
    plateWatch?.disconnect();
    plateWatch = null;
    if (!on || !track || typeof MutationObserver !== "function") return;
    plateWatch = new MutationObserver(() => {
      if (plateQueued) return;
      plateQueued = true;
      setTimeout(() => {
        plateQueued = false;
        readPlate();
      }, 0);
    });
    plateWatch.observe(track, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        "data-plate-label",
        "data-plate-name",
        "data-plate-legend",
      ],
    });
  },
  { flush: "post", immediate: true }
);

/* Landed: most of the box is on screen. The book's top bar, timeline and
   feedback button fade out for as long as it is (the CSS below keys on
   html[data-box-landed]) and return as the reader scrolls on. Whatever ends
   the box's phone layout (an unmount, a resize to desktop, a route change)
   puts them back. The cover's words rise once it has been landed. */
const landedKey = Symbol("breakout-box");
const coverSeen = ref(typeof IntersectionObserver !== "function");
let landedObserver = null;
watch(
  [swipeOn, boxEl],
  ([on, el]) => {
    landedObserver?.disconnect();
    landedObserver = null;
    clearBoxLanded(landedKey);
    if (!on || !el || typeof IntersectionObserver !== "function") return;
    landedObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        const landed = entry.intersectionRatio >= SWIPE_LANDED_RATIO;
        markBoxLanded(landedKey, landed);
        if (landed) coverSeen.value = true;
      },
      { threshold: [0, 0.25, 0.5, SWIPE_LANDED_RATIO, 0.8, 1] }
    );
    landedObserver.observe(el);
  },
  { flush: "post", immediate: true }
);
onBeforeUnmount(() => {
  landedObserver?.disconnect();
  plateWatch?.disconnect();
  clearBoxLanded(landedKey);
});
</script>

<template>
  <DemoModal
    :show="cardExpanded"
    :title="section.title"
    ground="dark"
    @close="cardExpanded = false"
  >
    <div class="bx-card-expanded">
      <img
        v-if="cardPicture?.src"
        :src="publicAsset(cardPicture.src)"
        :alt="cardPicture.alt"
      />
      <template v-else
        ><img
          v-for="(layer, i) in ownCard?.layers || []"
          :key="i"
          :src="publicAsset(layer.src)"
          :alt="i === 0 ? layer.alt : ''"
      /></template>
    </div>
  </DemoModal>
  <FullBleed
    ref="fullBleed"
    :data-listen-box-slot="section.id"
    :data-pane-box-exit="mode === 'track' ? '' : undefined"
    v-slot="{ floating }"
    :stage-attrs="{ 'data-breakout-box': section.id }"
  >
    <div
      ref="pauseEl"
      class="bx-pause"
      :class="{
        'bx-pause--on': floating,
        'bx-pause--panel': panel,
        'bx-pause--rail': railOn,
      }"
      :data-treatment="treatment"
      :data-rail-pause="mode ? '' : undefined"
    >
      <!-- The title card as a still block before the box (reduced motion,
           phones): helper/boxTitleCard.js. -->
      <BoxTitleCard
        v-if="cardVariant && !['pinned', 'landing'].includes(cardVariant)"
        class="bx-card bx-card--still"
        :title="section.title"
        :excerpt="cardExcerpt"
        :picture="cardPicture"
        :layers="ownCard?.layers || []"
        :variant="cardVariant"
        :darken="ownCard?.darken"
        expandable
        @more="intoBox"
        @skip="keepGoing"
        @expand="expandCardPicture"
      />
      <aside
        :id="section.id"
        ref="boxEl"
        :data-section-slug="section.slug"
        :data-treatment="treatment"
        class="bx"
        :class="{
          'bx--floating': floating,
          'bx--paired': pairedExplores,
          'bx--panel': panel,
          'bx--dark': dark,
          'bx--rail': railOn,
          'bx--swipe': swipeOn,
          'bx--tailed': hasTail,
          'bx--carded': stillCard,
          'bx--screens': hasScreens,
          'bx--landing': phoneLanding,
        }"
        :aria-labelledby="titleId"
        :data-box-card="cardVariant || undefined"
        @focusin="onBoxFocus"
      >
        <!-- The title card over the pinned box: first in the box, so its
             two buttons come before the track in the tab order. -->
        <BoxTitleCard
          v-if="cardVariant === 'pinned'"
          ref="cardEl"
          class="bx-card"
          :title="section.title"
          :excerpt="cardExcerpt"
          :picture="cardPicture"
          :layers="ownCard?.layers || []"
          variant="pinned"
          :darken="ownCard?.darken"
          @more="intoBox"
          @skip="keepGoing"
        />
        <div class="bx-hold">
          <header class="bx-intro">
            <!-- No "Breakout box B" line over the title (Stuart, 14 Nov,
                 OPENBRAIN-193) and no round letter badge on the pale card
                 either (Stuart, 1 Dec, OPENBRAIN-111: "what does this C in a
                 circle refer to?"). The letter is still how the timeline and
                 the nav drawer name the box, so it is said, not shown. -->
            <p v-if="label" class="sr-only" data-box-label>
              Breakout box {{ label }}
            </p>
            <h2 :id="titleId" class="bx-title">{{ section.title }}</h2>
          </header>
        </div>
        <!-- In a rail this is the track: a horizontal scroll container the
             page's scroll moves while the box is pinned, or the reader
             swipes, a page at a time. -->
        <div ref="trackEl" class="bx-body" v-bind="trackAttrs">
          <div v-if="phoneLanding" class="bx-landing-row">
            <BoxTitleCard
              :title="section.title"
              :excerpt="coverExcerpt"
              :picture="coverPicture"
              :layers="coverPicture ? ownCard?.layers || [] : []"
              :darken="ownCard?.darken"
              :phone-hint="ownCard?.phoneHint"
              :rise="coverSeen"
              variant="landing"
              @more="intoBox"
              @skip="keepGoing"
            />
            <slot />
          </div>
          <slot v-else />
          <!-- A swipe track's snap points, one per page (a column of text
               cannot be a snap target itself). -->
          <template v-if="swipeOn && stopCount > 1">
            <span
              v-for="i in stopCount"
              :key="i"
              class="bx-snap"
              :style="{ left: `${(i - 1) * 100}%` }"
              aria-hidden="true"
            ></span>
          </template>
        </div>
        <!-- The rail's way around: the parts by name (or how far along),
             and Previous / Next (a page at a time inside a part wider than
             the screen). -->
        <nav
          v-if="railOn && (parts.length > 1 || stopCount > 1)"
          class="bx-rail-nav"
          aria-label="Parts of this box"
        >
          <span class="bx-rail-progress" aria-hidden="true"></span>
          <p v-if="!named" class="bx-rail-where">
            <span class="bx-rail-count">{{ pad2(stop + 1) }}</span>
            <span class="bx-rail-of"> / {{ pad2(stopCount) }}</span>
            <span class="sr-only"> of this box</span>
          </p>
          <ol v-if="named" class="bx-rail-parts">
            <li v-for="(part, i) in parts" :key="part.id">
              <button
                type="button"
                class="bx-rail-part"
                :aria-current="i === active ? 'true' : undefined"
                @click="goToPart(i)"
              >
                <span class="bx-rail-count" aria-hidden="true">{{
                  String(i + 1).padStart(2, "0")
                }}</span>
                {{ part.title }}
              </button>
            </li>
          </ol>
          <div class="bx-rail-arrows">
            <button
              type="button"
              class="bx-rail-arrow"
              aria-label="Previous"
              title="Previous"
              :disabled="atStart"
              @click="prev"
            >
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
            </button>
            <button
              type="button"
              class="bx-rail-arrow"
              aria-label="Next"
              title="Next"
              :disabled="atEnd"
              @click="next"
            >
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
            </button>
          </div>
        </nav>
        <!-- On a phone (OPENBRAIN-210): one bar over the foot of the page.
             Previous and Next turn it; on the last page Next carries on
             down the chapter, so the box is never a trap. -->
        <SwipeBar
          v-if="swipeOn && stopCount > 1"
          v-show="!barState.onCover"
          :segments="barState.segments"
          :current="barState.current"
          :at-first="barState.atFirst"
          :at-last="barState.atLast"
          :caption="plate"
          :first-back="phoneLanding ? 'Back to the cover' : ''"
          @prev="prev"
          @next="next"
          @continue="keepGoing"
        />
      </aside>
      <div
        v-if="floating"
        class="bx-pause-room"
        :style="room ? { height: `${room}px` } : undefined"
        aria-hidden="true"
      ></div>
    </div>
    <!-- What follows a sideways box's track (a widget that ends the box:
         the Penfield binder's band), as it followed the box's text. -->
    <div
      v-if="hasTail"
      class="bx-after"
      :class="{ 'bx-after--panel': panel, 'bx-after--floating': floating }"
      :data-treatment="treatment"
    >
      <slot name="after" />
    </div>
  </FullBleed>
</template>

<style scoped>
.bx-card-expanded {
  position: relative;
  width: min(90vw, 70rem);
  aspect-ratio: 1759/1334;
  margin: auto;
}
.bx-card-expanded img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
/* The palette, one set per treatment, on the frame so the pause room and
   the box read the same properties. Pale: the chapter's palest ramp tone
   sets the box apart from the reading page (white), in every chapter's own
   colour, with ink text and hairlines; a figure's label is the chapter's
   deep step with enough ink to read on that tone (--figure-label-pale). */
.bx-pause,
.bx-after {
  --bx-bg: rgb(var(--color-chapter-pale, var(--color-paper)));
  --bx-ink: rgb(var(--color-ink));
  --bx-ink-soft: rgb(var(--color-ink) / 0.7);
  --bx-kicker: rgb(var(--color-ink) / 0.7);
  --bx-rule: rgb(var(--color-ink));
  --bx-hairline: rgb(var(--color-line));
  --bx-fig-label: var(--figure-label-pale);
  --bx-legend-lit: rgb(var(--color-mute));
  --bx-quote-rule: rgb(var(--color-chapter, var(--color-ink)));
  --bx-wash: rgb(var(--color-ink) / 0.06);
}
/* Dark (Figma 2730:8031, 2730:8111): --color-dark-surface, white text
   (17.0:1), the kicker in the chapter's colour (#8D4CF6 on #1C1C1C is
   3.65:1, the Figma's own pairing; it is 10.5px mono, so this is the one
   place the panel is below AA's 4.5 for small text), figure labels in
   the chapter's soft step (OPENBRAIN-82: 6.35:1 at its tightest, lear;
   amber before), which a legend's control still takes while it is open
   (--bx-legend-lit). No rules: the panel's edge is its colour. */
.bx-pause[data-treatment="dark"],
.bx-after[data-treatment="dark"] {
  --bx-bg: rgb(var(--color-dark-surface));
  --bx-ink: #fff;
  --bx-ink-soft: rgb(255 255 255 / 0.7);
  --bx-kicker: rgb(var(--color-chapter));
  --bx-rule: transparent;
  --bx-hairline: rgb(255 255 255 / 0.22);
  --bx-fig-label: var(--figure-label-dark);
  --bx-legend-lit: rgb(var(--color-warn));
  --bx-quote-rule: rgb(var(--color-chapter));
  --bx-wash: rgb(255 255 255 / 0.08);
}
/* Plate (OPENBRAIN-157): the lighter dark, --color-dark-surface-2, the
   rest as dark. White is 14.35:1 on it, amber 7.1:1, a figure label in
   the soft step 5.35:1 at its tightest (lear); the kicker in the chapter's
   colour is 3.1:1 at its tightest (fund) and 8.2:1 at its widest (deve),
   the label's 3:1 on every ramp. */
.bx-pause[data-treatment="plate"],
.bx-after[data-treatment="plate"] {
  --bx-bg: rgb(var(--color-dark-surface-2));
  --bx-ink: #fff;
  --bx-ink-soft: rgb(255 255 255 / 0.7);
  --bx-kicker: rgb(var(--color-chapter));
  --bx-rule: transparent;
  --bx-hairline: rgb(255 255 255 / 0.22);
  --bx-fig-label: var(--figure-label-dark);
  --bx-legend-lit: rgb(var(--color-warn));
  --bx-quote-rule: rgb(var(--color-chapter));
  --bx-wash: rgb(255 255 255 / 0.08);
}
/* Chapter (the Figma's violet, 2730:8059, on every ramp): the chapter's
   colour as ground, --color-chapter-ground (main, or deep for move, whose
   main is 4.44:1 with white), and everything on it in --color-chapter-on
   (brand.css, OPENBRAIN-157): white on fund 4.67 and move 5.96, the dark
   surface on perc 9.50, lear 4.74 and deve 9.70. Every word is the full
   ink, legends included: white at 0.85 on violet would drop to 3.8. The
   Figma sets the figure label in amber, which is 2.3:1 on violet and 1.1:1
   on yellow, so here it is the ink too. */
.bx-pause[data-treatment="chapter"],
.bx-after[data-treatment="chapter"] {
  --bx-bg: rgb(var(--color-chapter-ground, var(--color-chapter)));
  --bx-ink: rgb(var(--color-chapter-on, 255 255 255));
  --bx-ink-soft: rgb(var(--color-chapter-on, 255 255 255));
  --bx-kicker: rgb(var(--color-chapter-on, 255 255 255));
  --bx-rule: transparent;
  --bx-hairline: rgb(var(--color-chapter-on, 255 255 255) / 0.35);
  --bx-fig-label: rgb(var(--color-chapter-on, 255 255 255));
  --bx-legend-lit: rgb(var(--color-chapter-on, 255 255 255));
  --bx-quote-rule: rgb(var(--color-chapter-on, 255 255 255));
  --bx-wash: rgb(var(--color-chapter-on, 255 255 255) / 0.1);
}

.bx {
  position: relative;
  margin: 2.5rem 0;
  border-top: 1px solid var(--bx-rule);
  border-bottom: 1px solid var(--bx-rule);
  background: var(--bx-bg);
  color: var(--bx-ink);
}
.bx-intro {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 1.5rem 1.25rem 0.5rem;
}
.bx-title {
  margin: 0;
  font-family: var(--font-body);
  font-size: clamp(1.5rem, 2.4vw, 2.25rem);
  font-weight: 500;
  line-height: 1.25;
  text-wrap: balance;
}
.bx-body {
  padding: 0.5rem 1.25rem 2rem;
}

/* A compact heading and body share one screen where the source fits. */
.bx--floating {
  margin: 0;
  min-height: calc(100vh - var(--reader-topbar-h, 4rem));
  /* svh, not dvh: a height that follows the phone's address bar moves the
     page under the reader (OPENBRAIN-185, see FullBleed's .fb-screen). */
  min-height: calc(100svh - var(--reader-topbar-h, 4rem));
  padding: clamp(1.5rem, 4vh, 3rem) 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.bx--floating .bx-intro {
  max-width: calc(var(--reading-measure, 780px) + 4rem);
  margin: 0 auto;
  padding: 0 2rem 1.5rem;
}
.bx--floating .bx-title {
  font-size: clamp(1.75rem, 2.5vw, 2.5rem);
}
.bx--floating .bx-body {
  position: relative;
  width: 100%;
  max-width: calc(var(--reading-measure, 780px) + 4rem);
  margin: 0 auto;
  padding: 0 2rem;
}

.bx--paired .bx-body {
  max-width: 76rem;
}

/* The panels (OPENBRAIN-153). The heading is centred, kicker over title,
   as in every Figma panel; the title keeps the subhead role (36/45 medium
   in the Figma, which the floating clamp reaches at 1440). More air above
   and below than the card: the panel is a page of its own colour. */
.bx--panel .bx-intro {
  align-items: center;
  gap: 0.75rem;
  text-align: center;
}
.bx--panel .bx-title {
  width: 100%;
  max-width: 28em;
  line-height: 1.25;
}
.bx--panel:not(.bx--floating) {
  margin: 2.5rem 0;
  padding: 1.5rem 0 1rem;
}
.bx--panel.bx--floating .bx-intro {
  padding-bottom: 2.5rem;
}
/* Below the two-column reader the box is in the prose column, whose
   figures already bleed to the viewport (IllustrationPlaceholder,
   OPENBRAIN-138); a colour panel bleeds the same way, its text kept on the
   prose gutters, so it is a band across the page and not a dark card. */
@media (max-width: 1023px) {
  .bx--panel:not(.bx--floating) {
    width: var(--app-w, 100vw);
    margin-left: calc(50% - var(--app-w, 100vw) / 2);
  }
  .bx--panel:not(.bx--floating) .bx-intro,
  .bx--panel:not(.bx--floating) .bx-body {
    padding-inline: var(--reader-gutter-l, 1.25rem)
      var(--reader-gutter-r, 1.25rem);
  }
}

/* What the box's text brings with it, repainted for the panels. The
   figure heading (IllustrationPlaceholder) and the extract (index.css
   blockquote) carry their own ink and mute, so they are set here through
   the same --bx-* properties; the pale card changes nothing. */
.bx :deep(.fig-label) {
  color: var(--bx-fig-label);
}
.bx--panel :deep(.fig-name) {
  color: var(--bx-ink);
}
.bx--panel :deep(.fig-legend),
.bx--panel :deep(.figimg-caption),
.bx--panel :deep(.figimg-count) {
  color: var(--bx-ink-soft);
}
.bx--panel :deep(.fig-fs-btn) {
  border-color: var(--bx-hairline);
  color: var(--bx-ink);
}
.bx--panel :deep(.fig-fs-btn:hover) {
  border-color: var(--bx-ink);
  background: var(--bx-wash);
}
.bx--panel :deep(blockquote) {
  border-left-color: var(--bx-quote-rule);
  color: var(--bx-ink);
}
/* Citation superscripts are magenta on paper; on violet that is 1.1:1, on
   dark 4.1:1, on the plate 3.4:1 and on the yellow ramp 2.4:1, so in a
   panel they are the panel's ink and keep their weight; their hover
   underline (index.css, magenta) follows. Links in the box's text the same:
   magenta on any of these grounds is lost. */
.bx--panel :deep(.citation-ref),
.bx--panel :deep(.bx-body a) {
  color: var(--bx-ink);
}
.bx--panel :deep(.citation-ref:hover),
.bx--panel :deep(.bx-body a) {
  text-decoration-color: currentColor;
}
/* The hover chip stays the accent in a panel: in the text it is the link's
   own colour (--reader-link, OPENBRAIN-91), which on a panel in the
   chapter's colour would be the ground itself. */
.bx--panel :deep(.citation-ref:hover) {
  background: rgb(var(--color-accent));
}
/* An Explore card (ExploreCard.vue) on a dark plate (dark, plate) is the
   plate's own colour inside a hairline, its image plain on the dark as the
   Figma lays it (duotoned art comes baked into the asset, OPENBRAIN-153);
   on the chapter colour the card stays paper, which is where the Figma
   puts its images. */
.bx--dark :deep(.xc) {
  border-color: var(--bx-hairline);
  border-left-color: rgb(var(--color-chapter));
  background: transparent;
  color: var(--bx-ink);
}
.bx--dark :deep(.xc-figure) {
  background: transparent;
  border-right-color: var(--bx-hairline);
}
.bx--dark :deep(.xc-legend),
.bx--dark :deep(.xc-kicker) {
  color: var(--bx-ink-soft);
}
.bx--dark :deep(.xc-btn) {
  border-color: var(--bx-ink);
  color: var(--bx-ink);
}
.bx--dark :deep(.xc-btn:hover) {
  background: var(--bx-wash);
}
.bx--dark :deep(.xc-panel) {
  border-top-color: var(--bx-hairline);
}

/* The pause: the box sticks below the top bar while the room after it
   (BX_PAUSE, on the box's own colour, so the box just reads as
   taller) scrolls past, then leaves with it. */
.bx-pause--on {
  border-bottom: 1px solid var(--bx-rule);
  background: var(--bx-bg);
}
.bx-pause-room {
  height: 45vh; /* BX_PAUSE */
}
.bx-pause--on > .bx {
  position: sticky;
  top: var(--reader-topbar-h, 4rem);
  border-bottom: 0;
}
/* Reduced motion: no pause. The reader's own setting decides
   (data-reduce-motion "1" on, "0" off); the OS setting only when unset.
   Plain selectors, never the global() wrapper: scoped CSS keeps only
   what is inside it, so the rule hit :root and hid the whole page. */
:root[data-reduce-motion="1"] .bx-pause-room {
  display: none;
}
:root[data-reduce-motion="1"] .bx-pause--on > .bx {
  position: relative;
  top: auto; /* the sticky offset would shift it over what follows */
}
@media (prefers-reduced-motion: reduce) {
  :root:not([data-reduce-motion="0"]) .bx-pause-room {
    display: none;
  }
  :root:not([data-reduce-motion="0"]) .bx-pause--on > .bx {
    position: relative;
    top: auto;
  }
}

/* ── The rail (OPENBRAIN-163, helper/exploreRail.js) ──────────────────────
   A box of Explore parts read sideways. The box is exactly the screen
   under the top bar, so nothing in it scrolls down: the heading, the track
   (all the room that is left) and the nav above the timeline's strip. The
   pause spacer is as long as the track's travel (useExploreRail sets its
   height), and the page's scroll through it moves the track. */
.bx--floating.bx--rail {
  /* Maura's Descartes frames (OPENBRAIN-211): 44px in from the left, 74px
     between parts, 65px of the next one showing, at 1440. */
  --rail-gutter: clamp(1.5rem, 3vw, 4rem);
  /* A part leaves this much of the next one showing: the way on. */
  --rail-peek: clamp(3rem, 4.5vw, 6rem);
  --rail-gap: clamp(2rem, 5.14vw, 4.625rem);
  /* What a part has when it is at the left: the track (100cqw is its
     width inside the left gutter) less the right gutter and the peek. */
  --rail-view: calc(100cqw - var(--rail-gutter) - var(--rail-peek));
  height: calc(100vh - var(--reader-topbar-h, 4rem));
  height: calc(100svh - var(--reader-topbar-h, 4rem));
  min-height: 0;
  padding: clamp(1rem, 3.5vh, 2.5rem) 0 var(--reader-timeline-h, 0px);
  justify-content: flex-start;
}
.bx--floating.bx--rail .bx-intro {
  max-width: none;
  padding: 0 var(--rail-gutter) clamp(1rem, 3vh, 2rem);
}
.bx--floating.bx--rail .bx-title {
  font-size: clamp(1.5rem, 2.36vw, 2.125rem);
  font-weight: 600;
}
/* The track. Its own scrollbar is hidden (index.css hides them all); the
   nav below says where the reader is. A size container, so the parts can
   size from its box (cqw / cqh) without script. */
.bx--floating.bx--rail .bx-body {
  flex: 1 1 0;
  min-height: 0;
  width: 100%;
  max-width: none;
  margin: 0;
  padding: 0 0 0 var(--rail-gutter);
  overflow-x: auto;
  overflow-y: hidden;
  /* The sideways swipe that reaches the end must not become the browser's
     Back gesture. Only the x axis: a wheel down still scrolls the page
     (OPENBRAIN-39). */
  overscroll-behavior-x: contain;
  container-type: size;
}
.bx--floating.bx--rail .bx-body:focus-visible {
  outline: 2px solid var(--bx-ink);
  outline-offset: -2px;
}
/* SectionComp's wrapper and its row of parts (RailPart), as one row as
   wide as the parts; the right gutter is the row's, so it is part of the
   travel. */
.bx--rail .bx-body > :deep(div) {
  display: flex;
  flex-direction: column;
  width: max-content;
  height: 100%;
}
.bx--rail :deep(.bx-rail-row) {
  display: flex;
  flex: 1 1 0;
  gap: var(--rail-gap);
  width: max-content;
  min-height: 0;
  padding-right: var(--rail-gutter);
}
/* Edit mode's own title field (SectionComp) sits above the row, takes
   its height from it, and stays in view while the track moves. */
.bx--rail .bx-body > :deep(div > .editable-block-wrapper) {
  position: sticky;
  left: 0;
  flex: none;
  width: var(--rail-view);
}
.bx--rail :deep(.bx-rail-row > .rp) {
  flex: none;
  height: 100%;
  /* At least the view; the last part a full screen, so it too can reach
     the left. */
  min-width: var(--rail-view);
}
/* Parts are told apart by a hairline with the gap's room either side,
   not by colour (the chapter colour's rules read as stripes, Anton 9 Nov). */
.bx--rail :deep(.bx-rail-row > .rp:not(:first-child)) {
  --rail-lead: calc(var(--rail-gap) + 1px);
  padding-left: var(--rail-gap);
  border-left: 1px solid var(--bx-hairline);
}
.bx--rail :deep(.bx-rail-row > .rp:last-child) {
  min-width: calc(100cqw - var(--rail-gutter));
}

/* Entry is visual only: native track coordinates and jump targets stay
   unchanged while the card and content move sideways together. */
.bx[data-box-card="pinned"] > .bx-body,
.bx[data-box-card="pinned"] > .bx-hold,
.bx[data-box-card="pinned"] > .bx-rail-nav {
  transform: translate3d(var(--rail-entry-offset, 0px), 0, 0);
}
/* Full-screen parts already have their own heading and controls. Match
   the old full-width band instead of nesting it inside a prose frame. */
.bx--floating.bx--rail.bx--screens {
  /* What the track's gutter is in a box of prose: a part of prose here
     takes it itself, below. */
  --rail-prose-gutter: clamp(1.5rem, 4vw, 4rem);
  --rail-gutter: 0px;
  --rail-peek: 0px;
  --rail-gap: 0px;
  padding-top: 0;
}
.bx--screens:is(.bx--rail, .bx--swipe) > .bx-hold {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.bx--screens.bx--rail :deep(.bx-rail-row > .rp:not(:first-child)) {
  padding-left: 0;
  border-left: 0;
}
/* A part of prose among the screens keeps the reading gutter they gave up:
   its text began on the screen's very edge (Stuart, 2 Dec, the colour
   vision box: "Text here is too close to the left edge of the screen";
   OPENBRAIN-79). */
.bx--screens.bx--rail :deep(.bx-rail-row > .rp:not(.rp--screen)) {
  padding-inline: var(--rail-prose-gutter);
}
.bx--screens .bx-rail-nav {
  margin: 0 1.5rem;
  padding-block: 0.25rem;
}
.bx-rail-nav {
  position: relative;
  display: flex;
  align-items: center;
  gap: 1.5rem;
  margin: clamp(1rem, 3vh, 1.75rem) var(--rail-gutter) 0;
  padding: 0.5rem 0 0.75rem;
  border-top: 1px solid var(--bx-hairline);
}
/* How far along the track, drawn over the nav's hairline. */
.bx-rail-progress {
  position: absolute;
  top: -1px;
  left: 0;
  width: 100%;
  height: 1px;
  background: var(--bx-ink);
  transform: scaleX(var(--rail-progress, 0));
  transform-origin: left center;
}
.bx-rail-parts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1.75rem;
  flex: 1;
  min-width: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}
.bx-rail-part {
  display: inline-flex;
  align-items: baseline;
  gap: 0.6rem;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--bx-ink-soft);
  font: 400 var(--ui-size-12) / 1.3 var(--font-mono);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  text-align: left;
  cursor: pointer;
}
.bx-rail-part:hover,
.bx-rail-part[aria-current="true"] {
  color: var(--bx-ink);
}
.bx-rail-part[aria-current="true"] {
  font-weight: 600;
}
.bx-rail-count {
  color: var(--bx-kicker);
}
/* How far along a track of unnamed parts: "02 / 05" (Previous and Next
   stop there). */
.bx-rail-where {
  flex: 1;
  min-width: 0;
  margin: 0;
  font: 400 var(--ui-size-12) / 1.3 var(--font-mono);
  letter-spacing: 0.08em;
  color: var(--bx-ink-soft);
}
.bx-rail-where .bx-rail-count {
  font-weight: 600;
}
.bx-rail-arrows {
  display: flex;
  gap: 0.5rem;
  flex: none;
}
.bx-rail-arrow {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 1px solid var(--bx-ink);
  border-radius: 0;
  background: transparent;
  color: var(--bx-ink);
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.bx-rail-arrow:hover:not(:disabled) {
  background: var(--bx-wash);
}
.bx-rail-arrow:disabled {
  border-color: var(--bx-hairline);
  color: var(--bx-ink-soft);
  opacity: 0.5;
  cursor: default;
}
.bx-rail-part:focus-visible,
.bx-rail-arrow:focus-visible {
  outline: 2px solid var(--bx-ink);
  outline-offset: 2px;
}
/* On paper there is no sideways: the parts follow each other down the
   page, each with its columns across it. */
@media print {
  .bx--floating.bx--rail {
    height: auto;
  }
  .bx--floating.bx--rail .bx-body {
    overflow: visible;
    padding-right: var(--rail-gutter);
    container-type: normal;
  }
  .bx--rail .bx-body > :deep(div),
  .bx--rail :deep(.bx-rail-row),
  .bx--swipe .bx-body > :deep(div),
  .bx--swipe :deep(.bx-rail-row) {
    display: block;
    width: auto;
    height: auto;
    padding-right: 0;
  }
  .bx--rail :deep(.bx-rail-row > .rp) {
    min-width: 0;
    height: auto;
    margin-bottom: 2rem;
  }
  .bx.bx--swipe:not(.bx--floating) .bx-body {
    height: auto;
    overflow: visible;
    container-type: normal;
  }
  .bx-rail-nav,
  .bx-snap {
    display: none;
  }
  .bx.bx--swipe:not(.bx--floating) {
    height: auto;
    overflow: visible;
  }
}

/* ── The swipe box (OPENBRAIN-187, OPENBRAIN-210: phones, tablets) ─────────
   Phone-only rules, apart from the pinned track's above. Below the
   two-column reader the box stays in the column and the page's scroll is
   never taken over (a pin there is what made the page judder). It is one
   whole screen (Maura's board, Figma 3889:29894: 390 x 844, edge to edge):
   the track fills it, its pages one screen wide (a native swipe snapping to
   the points the box draws, .bx-snap), and the bar (SwipeBar) lies over its
   foot. svh, never dvh: a block in the flow that follows the phone's address
   bar moves the page under the reader (OPENBRAIN-185). The track is a size
   container, so each page sizes from it (100cqw is a page). The box's
   heading is the cover's (BoxTitleCard) and only said here. */
.bx.bx--swipe:not(.bx--floating) {
  /* The bar's height, which a page's foot keeps clear of (SwipeBar: 3px of
     progress, a 68px row, the phone's home-indicator inset). */
  --bx-bar-h: calc(71px + env(safe-area-inset-bottom, 0px));
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: var(--app-w, 100vw);
  height: 100vh;
  height: 100svh;
  margin: 0 0 0 calc(50% - var(--app-w, 100vw) / 2);
  padding: 0;
  border: 0;
  overflow: hidden;
}
/* A phone on its side has no room for a screen's worth of page: the box is
   as tall as its pages need and the page scrolls to the rest of it. */
@media (max-height: 559px) {
  .bx.bx--swipe:not(.bx--floating) {
    height: auto;
    min-height: 34rem;
  }
}
.bx.bx--swipe:not(.bx--floating) .bx-hold {
  flex: none;
}
.bx.bx--swipe:not(.bx--floating) .bx-intro {
  padding: 1.5rem var(--reader-gutter-l, 1.25rem) 0.5rem;
}
.bx.bx--swipe:not(.bx--floating) .bx-body {
  position: relative;
  flex: 1 1 0;
  height: auto;
  min-height: 0;
  margin: 0;
  padding: 0;
  overflow-x: auto;
  overflow-y: hidden;
  scroll-snap-type: x mandatory;
  /* The swipe that reaches the end must not become the browser's Back
     gesture. Only the x axis: a swipe down still scrolls the page. */
  overscroll-behavior-x: contain;
  container-type: size;
}
/* The stop (Stuart, 14 Nov: "have the scroll stop for a second when the
   user hits a breakout box. Like if I swipe, and take my thumb off, that
   shouldn't scroll me past a breakout box"). The box's top is a snap
   position of the page that a scroll may not pass over
   (scroll-snap-stop: always): a flick that would have carried the reader
   past the box comes to rest with the box filling the screen, and the next
   one goes on. The browser's own scrolling does this, so nothing is pinned
   and no script touches the page's scroll. The page is a snap container
   only while it holds such a box, and only by proximity: away from a box it
   never pulls. The snap area reaches well below the box, so it is always
   taller than the screen: a snap area that covers the screen may rest
   anywhere, and a reader who has scrolled on past the box is not pulled
   back to its top.
   Only on iOS and iPadOS, where every browser is WebKit (the @supports
   below matches nothing else). WebKit stops at a snap-stop position
   between where a flick starts and where it would end before it looks at
   proximity (ScrollSnapOffsetsInfo.cpp), which is what is wanted. Chromium
   does not: with proximity a long flick passes straight over, and it
   pulls a page resting just past the end of a snap area back to it, which
   here would drag a reader who has left the box back up. So Android keeps
   the plain scroll. */
.bx.bx--swipe:not(.bx--floating) {
  scroll-snap-align: start;
  scroll-snap-stop: always;
  scroll-margin-top: 0;
  scroll-margin-bottom: 75vh;
}
@supports (-webkit-touch-callout: none) {
  :global(html:has(.bx--swipe[data-section-slug])) {
    scroll-snap-type: y proximity;
  }
}
.bx.bx--swipe .bx-body:focus-visible {
  outline: 2px solid var(--bx-ink);
  outline-offset: -2px;
}
.bx--swipe .bx-body > :deep(div) {
  display: flex;
  flex-direction: column;
  width: max-content;
  height: 100%;
}
.bx--swipe :deep(.bx-rail-row) {
  display: flex;
  flex: 1 1 0;
  width: max-content;
  min-height: 0;
}
.bx--swipe :deep(.bx-rail-row > .rp) {
  flex: none;
  height: 100%;
}
.bx-snap {
  position: absolute;
  top: 0;
  width: 1px;
  height: 1px;
  scroll-snap-align: start;
  pointer-events: none;
}
/* The cover and the pages are one native scroller: the cover is the track's
   first page, the box's own parts follow it. */
.bx--landing .bx-body > .bx-landing-row {
  flex-direction: row;
}
.bx-landing-row > :deep(div:not(.tc)) {
  display: flex;
  flex-direction: column;
  width: max-content;
  height: 100%;
}
/* Landed: while the box fills the screen the book's own chrome steps aside
   (helper/boxLanded.js sets the attribute; it is cleared whenever the box
   is not a phone box any more). Opacity fades them out, visibility takes
   them out of the pointer's and the keyboard's way once they are gone. */
:global(
  html[data-box-landed]
    :is(.reader-top-bar, .cover-logo-link, .ctl, .rv-fab, .listen-return)
) {
  opacity: 0;
  visibility: hidden !important;
  pointer-events: none;
  transition:
    opacity 0.2s ease,
    visibility 0s linear 0.2s;
}
:global(
  :root[data-reduce-motion="1"][data-box-landed]
    :is(.reader-top-bar, .cover-logo-link, .ctl, .rv-fab, .listen-return)
) {
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  :global(
    :root:not([data-reduce-motion="0"])[data-box-landed] .reader-top-bar,
    :root:not([data-reduce-motion="0"])[data-box-landed] .cover-logo-link,
    :root:not([data-reduce-motion="0"])[data-box-landed] .ctl,
    :root:not([data-reduce-motion="0"])[data-box-landed] .rv-fab,
    :root:not([data-reduce-motion="0"])[data-box-landed] .listen-return
  ) {
    transition: none;
  }
}
/* A still title card (OPENBRAIN-77) sits on top of its box as one block:
   the box's top margin moves above the card, and below the two-column
   reader the card bleeds to the viewport as the panel under it does. */
.bx-pause:not(.bx-pause--on) > .bx-card--still {
  margin-top: 2.5rem;
}
.bx-card--still + .bx.bx {
  margin-top: 0;
}
/* The card carries the title: the box's own heading is not shown again
   under it, only said (it is the box's accessible name). */
.bx--carded .bx-hold {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
/* Where the page stops at a box on iOS (the snap, above), it stops at the
   card, which is where the box now starts and where its title is. */
.bx-card--still {
  scroll-snap-align: start;
  scroll-snap-stop: always;
  scroll-margin-top: calc(var(--reader-topbar-h, 4rem) + 0.5rem);
  scroll-margin-bottom: 75vh;
}
.bx-card--still + .bx.bx--swipe {
  scroll-snap-align: none;
}
@media (max-width: 1023px) {
  .bx-pause--panel:not(.bx-pause--on) > .bx-card--still {
    width: var(--app-w, 100vw);
    margin-left: calc(50% - var(--app-w, 100vw) / 2);
  }
}
/* What follows the track (the Penfield binder), on the box's ground so
   the room above it is the box's and not a strip of page: in the column
   the box's bottom margin moves below it, and a panel's band bleeds to
   the viewport as the panel does. */
.bx-after {
  position: relative;
  display: flow-root;
  background: var(--bx-bg);
}
.bx.bx--tailed:not(.bx--floating) {
  margin-bottom: 0;
}
.bx-after:not(.bx-after--floating) {
  margin-bottom: 2.5rem;
  padding-bottom: 1rem;
}
@media (max-width: 1023px) {
  .bx-after--panel:not(.bx-after--floating) {
    width: var(--app-w, 100vw);
    margin-left: calc(50% - var(--app-w, 100vw) / 2);
  }
}

:root[data-reduce-motion="1"] .bx-rail-arrow {
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  :root:not([data-reduce-motion="0"]) .bx-rail-arrow {
    transition: none;
  }
}

/* The box covers the divider, so its paragraphs' figure marks (index.css)
   have no line to sit on. */
.bx--floating :deep(.animationTrigger[id]::before) {
  display: none;
}
</style>
