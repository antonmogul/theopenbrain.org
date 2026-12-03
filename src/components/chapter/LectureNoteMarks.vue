<script setup>
/*
 * LectureNoteMarks — the reader's lecture notes beside the paragraphs their
 * slides came from (OPENBRAIN-59). Each paragraph (or section heading) with
 * notes gets a small mark at its top right corner; pressing it opens the
 * notes as a card beside the paragraph, each labelled with its lecture's
 * title and date, with a link back to the slide.
 *
 * Nothing is added to the text's flow: an inserted block would move every
 * figure trigger below it and the reader's saved place. Like the review
 * pins, the marks live in a fixed layer and are measured from the live
 * paragraphs whenever the page moves; the layer takes no pointer events,
 * only the marks and the open card do.
 *
 * `marks` comes from helper/lectureNotes.js (lectureMarks); `open` is the
 * key of the mark whose card is showing (v-model:open).
 */
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import { findReaderAnchor, readingStartOf } from "@/helper/readerJump";

const props = defineProps({
  /** [{ key, kind, id, target, notes: [{ id, label, content, slide_label, slide_number, slidePath }] }] */
  marks: { type: Array, default: () => [] },
  open: { type: String, default: null },
});
const emit = defineEmits(["update:open"]);

const MARK = 28; // the mark's box, px
const CARD_MAX = 340;
const EDGE = 12;
const TOP_FALLBACK = 64;
const TWO_COLUMN = 1024;

const placed = ref([]);
const card = ref(null); // { key, left, top, width, maxHeight }
const cardEl = ref(null);
let elements = new Map();
let frame = 0;
let refresher = 0;

function findAll() {
  elements = new Map();
  for (const mark of props.marks) {
    const el = findReaderAnchor(mark.target || mark.id);
    if (!el) continue;
    // A section starts with its heading, past any figure-transition spacer.
    elements.set(mark.key, mark.kind === "section" ? readingStartOf(el) : el);
  }
}

const px = (name, fallback) => {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name);
  const n = Number.parseFloat(raw);
  if (!Number.isFinite(n)) return fallback;
  return /rem\s*$/.test(raw)
    ? n * Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
    : n;
};

function measure() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const top = px("--reader-topbar-h", TOP_FALLBACK);
  const bottom = vh - px("--reader-timeline-h", 0);
  const out = [];
  let nextCard = null;
  for (const mark of props.marks) {
    const el = elements.get(mark.key);
    if (!el?.isConnected) continue;
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) continue;
    // In the margin right of the text when there is one, else tucked into
    // the paragraph's own top right corner, above its first line.
    const roomy = r.right + 8 + MARK <= vw - 4;
    const x = roomy ? r.right + 8 : Math.min(r.right, vw - 4) - MARK;
    const y = roomy ? r.top : r.top - MARK + 4;
    const onScreen =
      x >= 0 && x <= vw - MARK && y >= top + 4 && y <= bottom - MARK - 4;
    if (onScreen) out.push({ ...mark, x, y });

    if (mark.key !== props.open) continue;
    // The card: beside the paragraph on its left when the page has two
    // columns (it lies over the figure pane's edge, not over the text),
    // under the paragraph otherwise. It keeps to the screen while any of
    // the paragraph is on it.
    if (r.bottom < top || r.top > bottom) continue;
    const width = Math.min(CARD_MAX, vw - 2 * EDGE);
    const height = cardEl.value?.offsetHeight || 0;
    const beside = vw >= TWO_COLUMN && r.left - width - 20 >= EDGE;
    const left = beside
      ? r.left - width - 20
      : Math.min(Math.max(r.left, EDGE), vw - width - EDGE);
    const wanted = beside ? r.top : r.bottom + 8;
    const lowest = Math.max(top + 8, bottom - height - 8);
    nextCard = {
      key: mark.key,
      left,
      top: Math.min(Math.max(wanted, top + 8), lowest),
      width,
      maxHeight: Math.max(160, bottom - top - 16),
    };
  }
  placed.value = out;
  card.value = nextCard;
}

function schedule() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(measure);
}

function refresh() {
  findAll();
  schedule();
}

const openMark = computed(
  () => props.marks.find((m) => m.key === props.open) || null
);

function toggle(key) {
  emit("update:open", props.open === key ? null : key);
}

function close({ focusMark = false } = {}) {
  const key = props.open;
  emit("update:open", null);
  if (focusMark && key)
    nextTick(() =>
      document
        .querySelector(`[data-lecture-mark="${CSS.escape(key)}"]`)
        ?.focus()
    );
}

function onKeydown(e) {
  if (e.key === "Escape" && props.open) {
    e.stopPropagation();
    close({ focusMark: cardEl.value?.contains(document.activeElement) });
  }
}

watch(() => props.marks, refresh);
watch(
  () => props.open,
  async () => {
    schedule();
    // Once the card is in, measure again with its height.
    await nextTick();
    schedule();
  }
);

const label = (mark) => {
  const n = mark.notes.length;
  const what = mark.kind === "section" ? "section" : "paragraph";
  const from = [...new Set(mark.notes.map((note) => note.label))].join("; ");
  return `${n === 1 ? "Lecture note" : `${n} lecture notes`} on this ${what}: ${from}`;
};

onMounted(() => {
  refresh();
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  // A side-scrolling box's track scrolls on its own; figures mount late.
  document.addEventListener("scroll", schedule, {
    passive: true,
    capture: true,
  });
  document.addEventListener("keydown", onKeydown);
  refresher = setInterval(refresh, 1500);
});

onBeforeUnmount(() => {
  window.removeEventListener("scroll", schedule);
  window.removeEventListener("resize", schedule);
  document.removeEventListener("scroll", schedule, { capture: true });
  document.removeEventListener("keydown", onKeydown);
  clearInterval(refresher);
  cancelAnimationFrame(frame);
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="marks.length"
      class="lnm-layer"
      data-lecture-notes-layer
      data-testid="lecture-note-marks"
    >
      <button
        v-for="m in placed"
        :key="m.key"
        type="button"
        class="lnm-mark"
        :class="{ 'is-open': m.key === open }"
        :style="{ left: `${m.x}px`, top: `${m.y}px` }"
        :aria-label="label(m)"
        :aria-expanded="m.key === open"
        :title="label(m)"
        :data-lecture-mark="m.key"
        data-testid="lecture-note-mark"
        @click="toggle(m.key)"
      >
        <svg
          viewBox="0 0 16 16"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          stroke-width="1.4"
          aria-hidden="true"
        >
          <path d="M3 2.5h10v8.2L10.2 13.5H3z" />
          <path d="M5.5 6h5M5.5 8.5h3" />
        </svg>
        <span v-if="m.notes.length > 1" class="lnm-mark__count">{{
          m.notes.length
        }}</span>
      </button>

      <div
        v-if="openMark && card"
        ref="cardEl"
        class="lnm-card"
        role="region"
        aria-label="Lecture notes on this passage"
        :style="{
          left: `${card.left}px`,
          top: `${card.top}px`,
          width: `${card.width}px`,
          maxHeight: `${card.maxHeight}px`,
        }"
        data-testid="lecture-note-card"
      >
        <div class="lnm-card__head">
          <span class="lnm-card__kicker">{{
            openMark.notes.length === 1 ? "Lecture note" : "Lecture notes"
          }}</span>
          <button
            type="button"
            class="lnm-card__close"
            aria-label="Close lecture notes"
            @click="close({ focusMark: true })"
          >
            ×
          </button>
        </div>
        <article
          v-for="note in openMark.notes"
          :key="note.id"
          class="lnm-note"
          data-testid="lecture-note"
        >
          <p class="lnm-note__label">{{ note.label }}</p>
          <p class="lnm-note__content">{{ note.content }}</p>
          <p class="lnm-note__foot">
            <span
              >Slide {{ note.slide_number || ""
              }}<template v-if="note.slide_label">
                · {{ note.slide_label }}</template
              ></span
            >
            <router-link
              v-if="note.slidePath"
              :to="note.slidePath"
              class="lnm-note__link"
              >Open slide →</router-link
            >
          </p>
        </article>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.lnm-layer {
  position: fixed;
  inset: 0;
  /* Under the reader's top bar (45) and timeline dock (95). */
  z-index: 44;
  pointer-events: none;
}

.lnm-mark {
  position: fixed;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-width: 28px;
  height: 28px;
  padding: 0 5px;
  border: 1px solid rgb(var(--color-accent));
  border-radius: var(--radius-control);
  background: rgb(var(--color-paper));
  color: rgb(var(--color-accent));
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  line-height: 1;
  cursor: pointer;
  pointer-events: auto;
}
.lnm-mark:hover,
.lnm-mark.is-open {
  background: rgb(var(--color-accent));
  color: rgb(var(--color-paper));
}
.lnm-mark:focus-visible,
.lnm-card__close:focus-visible,
.lnm-note__link:focus-visible {
  outline: 2px solid rgb(var(--color-ink));
  outline-offset: 2px;
}

.lnm-card {
  position: fixed;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 12px 14px 14px;
  border: 1px solid rgb(var(--color-line));
  border-left: 3px solid rgb(var(--color-accent));
  background: rgb(var(--color-paper));
  color: rgb(var(--color-ink));
  box-shadow: 0 8px 28px rgb(0 0 0 / 0.18);
  font-family: var(--font-ui);
  pointer-events: auto;
}
.lnm-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.lnm-card__kicker {
  font-family: var(--font-mono);
  font-size: var(--ui-size-10);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}
.lnm-card__close {
  width: 28px;
  height: 28px;
  margin: -6px -8px -6px 0;
  border: 0;
  background: none;
  color: rgb(var(--color-mute));
  font-size: var(--ui-size-18);
  line-height: 1;
  cursor: pointer;
}
.lnm-card__close:hover {
  color: rgb(var(--color-ink));
}

.lnm-note {
  padding: 10px 0;
  border-top: 1px solid rgb(var(--color-line));
}
.lnm-note:first-of-type {
  margin-top: 8px;
}
.lnm-note:last-of-type {
  padding-bottom: 0;
}
.lnm-note__label {
  margin: 0 0 4px;
  font-size: var(--ui-size-12);
  font-weight: 500;
  color: rgb(var(--color-ink));
}
.lnm-note__content {
  margin: 0;
  font-size: var(--ui-size-14);
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.lnm-note__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 2px 12px;
  margin: 6px 0 0;
  font-family: var(--font-mono);
  font-size: var(--ui-size-10);
  letter-spacing: 0.04em;
  color: rgb(var(--color-mute));
}
.lnm-note__link {
  color: rgb(var(--color-accent));
  text-decoration: underline;
  text-underline-offset: 2px;
}

@media print {
  .lnm-layer {
    display: none;
  }
}
</style>
