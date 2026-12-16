<script setup>
import { publicAsset } from "@/helper/publicAsset.mjs";
/*
 * Section cards (OPENBRAIN-174): what the figure pane shows while the reader
 * crosses from one section into the next, and the small entrance each
 * section heading makes. Before this the crossing was an empty dark pane
 * beside a long white gap, which read as broken (Anton, 11 Nov).
 *
 * The card. A layer the size of the figure pane, straight after it in the
 * page, so everything that covers the pane (the opener, full-width bands)
 * covers this too. It shows a section's card (SectionCard: the section's
 * picture) while helper/sectionCard.js says the reader is between the last
 * section's text and this section's first figure, and only
 * while the pane itself is empty: a figure still holding wins, and the card
 * leaves over the first figure as it fades in. Only chapters with section
 * art have cards (helper/sectionArt.js), only at the two-column width.
 * If the first figure uses the same still, publish its card window to the
 * pane instead: it mounts the real figure early and scrubs just its wash.
 *
 * The heading. Each section's number and title come in as they enter the
 * screen (the number grows into place, the title rises), once. The page is
 * marked up for this only when it will run: without IntersectionObserver or
 * under reduced motion the headings are simply there, as they are for
 * anyone who lands on one.
 *
 * Everything is read from the reader's own DOM (section ids, the figure
 * triggers the pane binds), so nothing in the text needs to know about it.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useGeneral } from "@/stores";
import { useMediaQuery } from "@/composables/useMediaQuery";
import { buildOutline } from "@/composables/useChapterOutline";
import { READER_WIDE_QUERY } from "@/helper/readerLayout";
import { reducedMotionPreferred } from "@/helper/readerJump";
import { hasSectionCard, sectionArtFor } from "@/helper/sectionArt";
import {
  FIGURE_LINE,
  START_LINE,
  MIN_RUN,
  cardState,
  sectionCardFigure,
} from "@/helper/sectionCard";
import { useAnimations } from "@/composables/useAnimations";
import {
  figureEnd,
  figureRecordFor,
  figureWait,
} from "@/helper/historyFigureTiming";
import SectionCard from "./SectionCard.vue";

const props = defineProps({
  /* The module row (its slug says which chapter's art). */
  module: { type: Object, default: null },
  /* The transformed chapter the reader holds ({ intro, sections }). */
  text: { type: Object, default: null },
});

/* What ends a card inside its section: the first figure the pane will
   show, or the first full-width band (which covers the pane). */
const ENDS =
  ".animationTrigger[id], .fb-slot:not(.fb-slot--column), .wb, [data-breakout-box]";
/* Where the two-column reader stops (TextComp's #chapter-back,
   OPENBRAIN-179): the close and the references run the full width from
   there, so nothing in it has a card or an entrance, and no card is left
   up once it reaches the figure line. */
const READER_END = "[data-reader-end]";
/** A section this many screens below gets its picture fetched. */
const PRELOAD_SCREENS = 3;

const emit = defineEmits(["handoff"]);
const { animations, fetchAnimations } = useAnimations();
const handoffWindows = ref([]);
const store = useGeneral();
const wide = useMediaQuery(READER_WIDE_QUERY);
const still = ref(false);

const slug = computed(() => props.module?.slug || "");
const cards = computed(() =>
  buildOutline(props.text)
    .filter((entry) => hasSectionCard(slug.value, entry))
    .map((entry) => ({
      id: entry.id,
      label: entry.label,
      title: entry.title,
      art: sectionArtFor(slug.value, entry),
    }))
);

const rootEl = ref(null);
const showing = ref(null); // { card, progress, figure } while one is due
// A figure in the pane wins; the card waits its turn.
const current = computed(() =>
  showing.value && wide.value && !store.animationActive ? showing.value : null
);

const reader = () => rootEl.value?.closest(".chapter-reader") || document;

/* Where each card's section sits: the section, the one before it, and what
   ends the card. Rebuilt when the text moves; the positions themselves are
   read fresh on every scroll. */
let places = [];
let readerEnd = null;
let stale = true;
const room = new Set();
function place() {
  stale = false;
  readerEnd = reader().querySelector(READER_END);
  const sections = [...reader().querySelectorAll("section.reader-section")];
  places = cards.value.flatMap((card) => {
    const el = document.getElementById(card.id);
    const at = sections.indexOf(el);
    if (at < 0 || el.closest(READER_END)) return [];
    const before = sections[at - 1] || null;
    const end =
      [...el.querySelectorAll(ENDS)].find(
        (node) =>
          !node.classList.contains("animationTrigger") ||
          (/^trigger/i.test(node.id) && !node.closest("[data-breakout-box]"))
      ) || null;
    // A first-paragraph figure used to suppress the card (History's first
    // section and Closing words). Give that heading one card's reading
    // room instead: the previous figure keeps its hold and the new figure
    // still starts at its own trigger. Bands already announce themselves.
    if (
      end?.classList.contains("animationTrigger") &&
      end.getBoundingClientRect().top - el.getBoundingClientRect().top < MIN_RUN
    ) {
      el.setAttribute("data-section-card-room", "");
      room.add(el);
    }
    const record = end?.classList.contains("animationTrigger")
      ? figureRecordFor(end.id.replace(/^trigger/i, ""), animations.value)
      : null;
    return [
      { card, el, before, end, figure: sectionCardFigure(card.art, record) },
    ];
  });
}

const padBottom = (el) => parseFloat(getComputedStyle(el).paddingBottom) || 0;
const preloaded = new Set();

function update() {
  if (!cards.value.length || !wide.value) {
    showing.value = null;
    handoffWindows.value = [];
    return;
  }
  if (stale || places.some((p) => !p.el.isConnected)) place();
  const screen = window.innerHeight;
  const triggers = [
    ...reader().querySelectorAll(".animationTrigger[id]"),
  ].filter(
    (node) => /^trigger/i.test(node.id) && !node.closest("[data-breakout-box]")
  );
  let next = null;
  const windows = [];
  for (const { card, el, before, end, figure } of places) {
    const box = el.getBoundingClientRect();
    if (box.top < screen * PRELOAD_SCREENS && !preloaded.has(card.art.src)) {
      preloaded.add(card.art.src);
      new Image().src = publicAsset(card.art.src);
    }
    // The same figureStart wait as the pane, including any covering band.
    const endY = end
      ? end.getBoundingClientRect().top +
        (figure
          ? figureWait(
              end,
              window,
              figureEnd(end, triggers, animations.value),
              triggers,
              animations.value
            )
          : 0)
      : box.bottom - padBottom(el);
    const gapStart = before
      ? before.getBoundingClientRect().bottom - padBottom(before)
      : box.top;
    const state = cardState({ gapStart, top: box.top, end: endY }, screen);
    if (figure && endY - box.top >= MIN_RUN) {
      let start = gapStart + window.scrollY - screen * START_LINE;
      // The preceding figure wins until its actual hold ends. Start the
      // wash there too, so it has not mostly cleared behind that figure.
      const previous = triggers[triggers.indexOf(end) - 1];
      if (
        previous &&
        figureRecordFor(previous.id.replace(/^trigger/i, ""), animations.value)
      ) {
        const previousEnd = figureEnd(previous, triggers, animations.value);
        start = Math.max(
          start,
          typeof previousEnd === "number"
            ? previousEnd
            : previous.getBoundingClientRect().bottom +
                window.scrollY -
                screen * FIGURE_LINE
        );
      }
      windows.push({
        id: figure.id.toLowerCase(),
        start,
        end: endY + window.scrollY - screen * FIGURE_LINE,
        still: still.value,
      });
    }
    if (state.on)
      next = {
        card,
        progress: state.progress,
        figure,
      };
  }
  if (
    next &&
    readerEnd?.isConnected &&
    readerEnd.getBoundingClientRect().top <= screen * FIGURE_LINE
  )
    next = null;
  showing.value = next;
  handoffWindows.value = windows;
}

let frame = 0;
function onScroll() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    update();
  });
}
function onLayout() {
  stale = true;
  onScroll();
}

/* The headings' entrance. A section whose heading is still below the screen
   is marked to wait; when it comes in it plays once and the mark is taken
   off, so nothing else that styles a heading is ever overridden for long. */
let entrance = null;
const waiting = new Set();
function clearEntrance() {
  entrance?.disconnect();
  entrance = null;
  for (const el of waiting) el.removeAttribute("data-section-enter");
  waiting.clear();
}
function armEntrance() {
  clearEntrance();
  if (
    still.value ||
    !cards.value.length ||
    typeof IntersectionObserver !== "function"
  )
    return;
  entrance = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const section = entry.target.closest("section.reader-section");
        entrance?.unobserve(entry.target);
        if (!section || !waiting.has(section)) continue;
        section.setAttribute("data-section-enter", "in");
        setTimeout(() => {
          section.removeAttribute("data-section-enter");
          waiting.delete(section);
        }, 1000);
      }
    },
    // A little inside the screen's foot, so the entrance is seen.
    { rootMargin: "0px 0px -10% 0px" }
  );
  for (const section of reader().querySelectorAll(
    "section.reader-section[data-section-slug]"
  )) {
    // The section's own title, not one inside a box further down.
    const heading = [...section.children].find((el) =>
      el.matches("h2.subChapter")
    );
    if (!heading || section.closest(READER_END)) continue;
    if (heading.getBoundingClientRect().top < window.innerHeight * 0.9)
      continue;
    section.setAttribute("data-section-enter", "wait");
    waiting.add(section);
    entrance.observe(heading);
  }
}

let resizer = null;
let armTimer = null;
/* The text renders a moment after its data arrives: look for it a few
   times rather than assume it is there. */
function attach(triesLeft = 12) {
  const content = reader().querySelector("#container");
  if (!content || !content.querySelector("section.reader-section")) {
    if (triesLeft > 0) armTimer = setTimeout(() => attach(triesLeft - 1), 300);
    return;
  }
  if (typeof ResizeObserver === "function") {
    resizer = new ResizeObserver(onLayout);
    resizer.observe(content);
  }
  onLayout();
  armEntrance();
}
function start() {
  stop();
  if (!cards.value.length) return;
  still.value = reducedMotionPreferred();
  fetchAnimations();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onLayout);
  attach();
}
function stop() {
  window.removeEventListener("scroll", onScroll);
  window.removeEventListener("resize", onLayout);
  resizer?.disconnect();
  resizer = null;
  clearTimeout(armTimer);
  cancelAnimationFrame(frame);
  frame = 0;
  clearEntrance();
  for (const el of room) el.removeAttribute("data-section-card-room");
  room.clear();
  places = [];
  handoffWindows.value = [];
  stale = true;
  showing.value = null;
}

onMounted(start);
onBeforeUnmount(stop);
watch(cards, start, { flush: "post" });
watch(wide, onLayout);
watch(animations, onLayout);
watch(handoffWindows, (windows) => emit("handoff", { windows }), {
  flush: "sync",
});

defineExpose({ update, current });
</script>

<template>
  <!-- The figure pane's own box (IllustrationsComp), and like it gone while
       the reader's scroll is being driven. -->
  <div
    v-if="cards.length && !store.isScrolling"
    ref="rootEl"
    class="section-cards hidden reader:block reader:fixed reader:left-0 reader:w-illus reader:z-30 pointer-events-none reader:top-[var(--reader-topbar-h)] reader:h-[calc(100vh-var(--reader-topbar-h)-var(--reader-timeline-h,0px))]"
    :class="{ 'section-cards--still': still }"
  >
    <transition name="section-card">
      <SectionCard
        v-if="current && !current.figure"
        :key="current.card.id"
        :art="current.card.art"
        :progress="current.progress"
        :still="still"
      />
    </transition>
  </div>
</template>

<!-- Not scoped: the transition classes land on SectionCard's root, and the
     heading rules reach into the reader's text. -->
<style>
/* Only short figure openings need extra reading room. This is the same
   MIN_RUN as the timing helper; phone flow and full-width back matter keep
   their spacing. The card's artwork, typography and fade stay unchanged. */
@media (min-width: 1024px) {
  .chapter-reader section[data-section-card-room] > h2.subChapter {
    padding-bottom: calc(var(--reader-title-gap) + 200px);
  }
}
.section-cards {
  overflow: hidden;
  font-family: var(--font-ui);
}
.section-card-enter-active {
  transition: opacity 420ms ease-out;
}
/* Leaves late and slowly: the first figure fades in underneath (0.2 s wait,
   0.3 s fade) and the card comes off it. */
.section-card-leave-active {
  transition: opacity 360ms ease-in 160ms;
}
.section-card-enter-from,
.section-card-leave-to {
  opacity: 0;
}
.section-cards--still .section-card-enter-active,
.section-cards--still .section-card-leave-active {
  transition: none;
}

/* The heading's entrance. `scale` and `translate` are their own properties,
   so the number's transform is left alone; `backwards` holds the start only
   until the entrance begins, and nothing after it ends.

   The number is a disc on the divider, put there by a transform (Tailwind's
   translate). `scale` is applied outside `transform`, so it scales that
   shift too: at 0.55 the number started 39px right of the line and slid on
   to it. From 1024px it grows about where it stands (the origin is its
   centre plus the shift); below, it has no transform and the centre is
   right. And it comes in opaque: half-faded, the divider and the ribbon of
   the figure before showed through it (OPENBRAIN-78; Stuart, 3 Dec: "some
   weird cross that flickers and then disappears"). */
.chapter-reader section.reader-section[data-section-enter="wait"] > h2 {
  opacity: 0;
}
@media (min-width: 1024px) {
  .chapter-reader section.reader-section[data-section-enter] > h2.TN {
    transform-origin: calc(50% + var(--tw-translate-x, 0px))
      calc(50% + var(--tw-translate-y, 0px));
  }
}
.chapter-reader section.reader-section[data-section-enter="in"] > h2.TN {
  animation: section-number-in 560ms cubic-bezier(0.3, 1.35, 0.5, 1) backwards;
}
.chapter-reader
  section.reader-section[data-section-enter="in"]
  > h2.subChapter {
  animation: section-title-in 620ms cubic-bezier(0.22, 0.61, 0.36, 1) 110ms
    backwards;
}
@keyframes section-number-in {
  from {
    scale: 0.55;
  }
}
@keyframes section-title-in {
  from {
    opacity: 0;
    translate: 0 0.45em;
  }
}
@media (prefers-reduced-motion: reduce) {
  :root:not([data-reduce-motion="0"]) .section-card-enter-active,
  :root:not([data-reduce-motion="0"]) .section-card-leave-active {
    transition: none;
  }
  :root:not([data-reduce-motion="0"])
    .chapter-reader
    section.reader-section[data-section-enter]
    > h2 {
    opacity: 1;
    animation: none;
  }
}
:root[data-reduce-motion="1"]
  .chapter-reader
  section.reader-section[data-section-enter]
  > h2 {
  opacity: 1;
  animation: none;
}
</style>
