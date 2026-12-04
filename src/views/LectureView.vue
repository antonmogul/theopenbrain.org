<script setup>
// A lecture, opened by its link (OPENBRAIN-59): the slides as they were
// published when the teacher made this dated session, with a panel beside
// them for the student's own note on each slide. Notes save as they are
// typed and turn up in the chapter afterwards, beside the paragraph the
// slide came from.
//
// Anyone with the link sees the slides; taking notes needs a sign-in. The
// slide on screen is kept in the URL hash, as on the deck pages. A bad or
// deleted link says so and never shows another deck.
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  watchEffect,
} from "vue";
import { useRoute, useRouter } from "vue-router";
import DeckStage from "@/components/deck/DeckStage.vue";
import LectureNotesPanel from "@/components/deck/LectureNotesPanel.vue";
import { safeSlides } from "@/components/deck/slides/layouts.js";
import { slideSource } from "@/data/decks/lecture.js";
import { NOTE_MAX, useLecture } from "@/composables/useLecture";
import { formatLectureDate } from "@/composables/useLectureSessions";
import { useAuth } from "@/composables/useAuth";
import { useAuthStore } from "@/stores/auth";
import { useChapterCatalog } from "@/composables/useChapterCatalog";

const props = defineProps({
  token: { type: String, default: "" },
  // Tests and stories pass their own loader ({ load, save }).
  requests: { type: Object, default: undefined },
});

const route = useRoute();
const router = useRouter();
const { user, isAuthenticated } = useAuth();
const authStore = useAuthStore();
const catalog = useChapterCatalog();

const source = useLecture(() => props.token, props.requests);
const { status, lecture, entries, notes, saveState, saveError } = source;

// Speaker notes never reach a student: the RPC drops them for everyone but
// a creator, and the stage gets none here either way.
const slides = computed(() =>
  safeSlides(entries.value, { mode: "public" }).slides.map((s) =>
    s.notes === undefined ? s : { ...s, notes: undefined }
  )
);
const showStage = computed(
  () => status.value === "ready" && slides.value.length > 0
);

// ── the slide in the hash ───────────────────────────────────────────────
const fromHash = (hash) => {
  const n = Number.parseInt(String(hash || "").replace("#", ""), 10);
  if (!Number.isFinite(n) || !slides.value.length) return 0;
  return Math.min(Math.max(n - 1, 0), slides.value.length - 1);
};
const index = ref(fromHash(route.hash));
watch(index, (i) => {
  // A note that was waiting goes before the next slide's box opens.
  void source.flush();
  router.replace({ hash: i > 0 ? `#${i + 1}` : "" });
});
watch(
  () => route.hash,
  (hash) => {
    const i = fromHash(hash);
    if (i !== index.value) index.value = i;
  }
);
watch(
  () => slides.value.length,
  (n, before) => {
    if (n > 0 && !before) index.value = fromHash(route.hash);
  }
);

const current = computed(() => slides.value[index.value] || null);
const note = computed({
  get: () => (current.value ? notes[current.value.id] || "" : ""),
  set: (text) => current.value && source.setNote(current.value.id, text),
});
const noted = computed(() =>
  slides.value.map((s) => String(notes[s.id] || "").trim() !== "")
);

// Where the slide on screen came from, and the way there. The chapter's
// number is the module row's, never written into the link by hand.
watchEffect(() => {
  if (status.value === "ready") void catalog.fetchCatalog();
});
const currentSource = computed(() => {
  const from = slideSource(current.value);
  if (!from) return null;
  const mod = catalog.findBySlug(from.moduleSlug);
  const anchor = from.paragraphId || from.sectionSlug;
  return {
    chapter: mod?.title || from.moduleTitle || "",
    section: from.sectionTitle || "",
    to: mod
      ? {
          path: `/chapter/${mod.order_index}/${mod.slug}`,
          hash: anchor ? `#${anchor}` : "",
        }
      : null,
  };
});

// ── signing in ──────────────────────────────────────────────────────────
// The reader's notes come with the lecture, so ask again once they sign in
// (or out), keeping the slides up.
watch(
  () => user.value?.id ?? null,
  (id, before) => {
    if (id !== before && status.value === "ready") void source.reload();
  }
);
const signIn = () => authStore.openAuth("login");

const title = computed(() => lecture.value?.title || "Lecture");
watchEffect(() => {
  if (status.value !== "ready" || !lecture.value) return;
  const date = formatLectureDate(lecture.value.heldOn);
  document.title = `${title.value}${date ? ` · ${date}` : ""} · The Open Brain`;
});

const retryButton = ref(null);
const messageHeading = ref(null);
watch(status, (s, before) => {
  if (s === "error") nextTick(() => retryButton.value?.focus());
  else if (before === "loading" && s !== "loading" && !showStage.value)
    nextTick(() => messageHeading.value?.focus());
});

// A note still waiting when the tab is hidden or closed is sent at once.
const onHidden = () => {
  if (document.visibilityState === "hidden") void source.flush();
};
const onPageHide = () => void source.flush();

// Unlisted, not secret: keep it out of search results.
let robots;
onMounted(() => {
  robots = document.createElement("meta");
  robots.name = "robots";
  robots.content = "noindex, nofollow";
  document.head.appendChild(robots);
  document.addEventListener("visibilitychange", onHidden);
  window.addEventListener("pagehide", onPageHide);
});
onBeforeUnmount(() => {
  robots?.remove();
  document.removeEventListener("visibilitychange", onHidden);
  window.removeEventListener("pagehide", onPageHide);
});
</script>

<template>
  <div class="lecture-view" :data-lecture-status="status">
    <template v-if="showStage">
      <div class="lecture-view__stage">
        <DeckStage v-model="index" :slides="slides" :title="title" />
      </div>
      <div class="lecture-view__notes">
        <LectureNotesPanel
          v-model="note"
          :lecture="lecture"
          :slide="current"
          :index="index"
          :count="slides.length"
          :state="current ? saveState[current.id] || '' : ''"
          :error="current ? saveError[current.id] || '' : ''"
          :signed-in="isAuthenticated"
          :source="currentSource"
          :noted="noted"
          :max-length="NOTE_MAX"
          @sign-in="signIn"
          @retry="current && source.retryNote(current.id)"
          @go="(i) => (index = i)"
          @leave="source.flush()"
        />
      </div>
    </template>

    <div
      v-else-if="status === 'loading'"
      class="lecture-view__frame"
      aria-busy="true"
    >
      <p class="lecture-view__loading">Loading lecture…</p>
    </div>

    <main v-else class="lecture-view__frame lecture-view__message">
      <template v-if="status === 'error'">
        <h1 id="lecture-view-error">The lecture couldn't load.</h1>
        <p id="lecture-view-error-hint">Check your connection and try again.</p>
        <button
          ref="retryButton"
          type="button"
          class="lecture-view__button"
          aria-describedby="lecture-view-error lecture-view-error-hint"
          @click="source.retry()"
        >
          Try again
        </button>
      </template>
      <template v-else>
        <h1 ref="messageHeading" tabindex="-1">This link isn't available.</h1>
        <p>Ask your teacher for the lecture's link again.</p>
      </template>
    </main>
  </div>
</template>

<style scoped>
/* An overlay over the app, like the deck pages: the slides in the stage's
   dark letterbox, the notes on paper beside them (below them on a phone,
   where the stage keeps the slide's 16:9). */
.lecture-view {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
  background: rgb(10 10 10); /* DeckStage's letterbox */
}
.lecture-view__stage {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  max-height: 55vh;
  min-width: 0;
}
.lecture-view__notes {
  min-height: 0;
  min-width: 0;
  border-top: 1px solid rgb(var(--color-line));
}

@media (min-width: 1024px) {
  .lecture-view {
    grid-template-columns: minmax(0, 1fr) minmax(320px, 26vw);
    grid-template-rows: minmax(0, 1fr);
  }
  .lecture-view__stage {
    aspect-ratio: auto;
    max-height: none;
    height: 100%;
  }
  .lecture-view__notes {
    border-top: 0;
    border-left: 1px solid rgb(var(--color-line));
  }
}

/* Loading and message states: the deck pages' frame, pinned dark. */
.lecture-view__frame {
  --frame-bg: 10 10 10;
  --frame-ink: 243 239 230;
  --frame-mute: 154 152 144;

  grid-column: 1 / -1;
  grid-row: 1 / -1;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 12px;
  width: 100%;
  height: 100%;
  padding: 24px 16px;
  background: rgb(var(--frame-bg));
  color: rgb(var(--frame-ink));
  font-family: "IBM Plex Sans", system-ui, sans-serif;
  text-align: center;
}
.lecture-view__loading {
  margin: 0;
  font-family: "IBM Plex Mono", ui-monospace, monospace;
  font-size: var(--ui-size-13);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--frame-mute));
}
.lecture-view__message h1 {
  max-width: 32ch;
  margin: 0;
  font-size: var(--ui-size-20);
  font-weight: 500;
  line-height: 1.25;
}
.lecture-view__message h1:focus {
  outline: none;
}
.lecture-view__message p {
  max-width: 44ch;
  margin: 0;
  font-size: var(--ui-size-16);
  line-height: 1.5;
  color: rgb(var(--frame-mute));
}
.lecture-view__button {
  display: inline-flex;
  align-items: center;
  min-height: 40px;
  margin-top: 8px;
  padding: 0 16px;
  border: 1px solid rgb(var(--frame-ink) / 0.4);
  border-radius: var(--radius-control);
  background: transparent;
  color: inherit;
  font-family: "IBM Plex Mono", ui-monospace, monospace;
  font-size: var(--ui-size-13);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  cursor: pointer;
}
.lecture-view__button:hover {
  background: rgb(var(--frame-ink) / 0.12);
}
.lecture-view__button:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 2px;
}

@media print {
  .lecture-view {
    position: static;
    display: block;
  }
  .lecture-view__notes {
    display: none;
  }
}
</style>
