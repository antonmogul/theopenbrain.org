<script setup>
import {
  onMounted,
  onBeforeUnmount,
  watch,
  computed,
  ref,
  nextTick,
  provide,
  toRaw,
} from "vue";
import { useFeedback } from "@/composables/useFeedback";
import { useReaderEdits } from "@/composables/useReaderEdits";
import {
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  useRoute,
  useRouter,
} from "vue-router";
import Text from "@/components/chapter/TextComp.vue";
import Illustration from "@/components/chapter/Illus/IllustrationsComp.vue";
import SectionCards from "@/components/chapter/section-cards/SectionCards.vue";
import ChapterOpener from "@/components/chapter/opener/ChapterOpener.vue";

import { useGeneral, useText, useCom } from "@/stores";
import Comment from "../components/chapter/text/CommentComp.vue";
import FootNotesWindow from "../components/chapter/text/FootNotesWindow.vue";
import { useChapter } from "@/composables/useChapter";
import { useReferences } from "@/composables/useReferences";

// Phase 3A: Highlighting System Components
import HighlightToolbar from "@/components/chapter/HighlightToolbar.vue";

// Unified Reader UI
import ReaderTopBar from "@/components/chapter/ReaderTopBar.vue";
import ReaderSidebar from "@/components/chapter/ReaderSidebar.vue";
import CitationTooltip from "@/components/chapter/CitationTooltip.vue";
import EndOfChapterCallout from "@/components/chapter/EndOfChapterCallout.vue";
import ChapterTimeline from "@/components/chapter/timeline/ChapterTimeline.vue";
import ReviewWidget from "@/components/review/ReviewWidget.vue";
import LectureNoteMarks from "@/components/chapter/LectureNoteMarks.vue";
import { reviewWidgetEnabled } from "@/composables/useReviewFeedback";

// Phase 3A: Composables for highlighting
import {
  useTextSelection,
  editToolbarPosition,
} from "@/composables/useTextSelection";
import { referenceFromChapter } from "@/helper/chapterReferences";
import { useHighlights } from "@/composables/useHighlights";
import { useHighlightRenderer } from "@/composables/useHighlightRenderer";
import { useNotes } from "@/composables/useNotes";
import { useLectureNotes } from "@/composables/useLectureNotes";
import {
  chapterAnchors,
  lectureLayers,
  lectureMarks,
  lectureTimelineNotes,
  placeLectureNotes,
} from "@/helper/lectureNotes";
import { useReadingProgress } from "@/composables/useReadingProgress";
import { useChapterTimeline } from "@/composables/useChapterTimeline";
import { useAuth } from "@/composables/useAuth";
import { useChapterCatalog } from "@/composables/useChapterCatalog";
import { applyChapterRamp, rampForModule } from "@/helper/chapterTheme";
import { coverForModule, coverInkForModule } from "@/helper/chapterCover";
import {
  findReaderAnchor,
  holdLanding,
  jumpToId,
  scrollToY,
  setJumpHistory,
} from "@/helper/readerJump";
import { keepReadingPlace } from "@/helper/keepPlace";
import {
  restoreAfterLayout,
  scrollTopForReadingPercent,
  readingOffset,
} from "@/helper/readingProgress";

const route = useRoute();
const router = useRouter();
const readerEdits = useReaderEdits();
provide("readerEdits", readerEdits);
const store = useGeneral();

// Back after a jump (contents, section menu, timeline, sidebar): the entry
// being left keeps the reader's place, and the jump adds one for the same
// chapter, so the browser's Back returns there (router scrollBehavior).
setJumpHistory((y) => {
  if (route.name !== "chapter") return;
  window.history.replaceState({ ...window.history.state, obReturnY: y }, "");
  router.push({ ...route, force: true }).catch(() => {});
});
onBeforeUnmount(() => setJumpHistory(null));
const storeText = useText();
const commentStore = useCom();

// Phase 3A: Authentication and highlighting composables
const { isAuthenticated } = useAuth();

// "(Figure N)" in the text scrolls to that figure (OPENBRAIN-91).

// Text selection for highlighting
const {
  selection,
  toolbarPosition,
  showToolbar,
  activeHighlight,
  toolbarMode,
  clearSelection,
} = useTextSelection();

// Highlights management
const {
  highlights,
  highlightsByParagraph,
  fetchHighlights,
  createHighlight,
  updateHighlight,
  deleteHighlight,
} = useHighlights();

// Notes management
const { notes, fetchNotes, createNote, updateNote, deleteNote } = useNotes();

// Visual highlight rendering — applies <mark> overlays to DOM paragraphs
const { renderAllHighlights } = useHighlightRenderer(highlightsByParagraph);

// Reading progress tracking (initialized lazily after chapter loads)
const {
  initForModule: initReadingProgress,
  progress: readingProgress,
  scrollPercent: readingScrollPercent,
  timeSpent: readingTimeSpent,
  saveError: readingSaveError,
  identityVersion: readingIdentityVersion,
  readyIdentityVersion: readyReadingIdentityVersion,
  retrySave: retryReadingProgressSave,
  stopTracking: stopReadingProgress,
} = useReadingProgress();

// References for Supabase chapters (citations system)
const { references, fetchRefs, getReference } = useReferences();

// Provide highlights and notes to sidebar tabs (avoids duplicate API calls)
provide("highlights", {
  highlights,
  highlightsByParagraph,
  fetchHighlights,
  createHighlight,
  updateHighlight,
  deleteHighlight,
});
provide("notes", {
  notes,
  fetchNotes,
  createNote,
  updateNote,
  deleteNote,
});
// A structured reference row when there is one, else the chapter's own
// reference list (its Footnotes or References section), so a click on a
// superscript always shows the reference (OPENBRAIN-90).
provide("references", {
  references,
  getReference: (n) =>
    getReference(n) || referenceFromChapter(storeText.text, n),
});
provide("readingProgress", {
  progress: readingScrollPercent,
  timeSpent: readingTimeSpent,
});

// Route params remain reactive when Vue Router reuses this view instance for
// chapter-to-chapter navigation.
const chapterNumber = computed(() => route.params.number);
const chapterSlug = computed(() => route.params.slug);
const courseId = computed(() => {
  const value = route.query.courseId;
  return Array.isArray(value) ? value[0] || null : value || null;
});

// Computed module ID — all chapters now load from Supabase
const currentModuleId = computed(() => {
  return transformedData.value?.moduleId || null;
});

provide("readerModuleId", currentModuleId);

// All chapters are now Supabase chapters
const isSupabaseChapter = computed(() => true);

// Chapter title for the callout: the module's own title. The
// intro section's title used to double as the chapter h1; the opener now
// prints the chapter title, so the intro heading is the section's own.
const chapterTitle = computed(
  () => chapterData.value?.title || storeText.text?.intro?.[0]?.title || ""
);

// Chapter catalog — used to look up next chapter for the end-of-chapter callout
const { fetchCatalog, nextAfter } = useChapterCatalog();
fetchCatalog();

const nextChapterInfo = computed(() => {
  if (!currentModuleId.value) return null;
  const next = nextAfter(currentModuleId.value);
  if (!next) return null;
  // The close's "Up next" card: the next chapter's own words, cover and
  // colour, from its module row.
  return {
    number: next.order_index,
    slug: next.slug,
    title: next.title,
    description: next.description || "",
    cover: coverForModule(next),
    ramp: rampForModule(next),
  };
});

const calloutTimeSpent = computed(() => readingTimeSpent.value || 0);
// The foot's "Back to the top": smooth unless motion is reduced.
const toTop = () => scrollToY(() => 0);

watch(
  readingScrollPercent,
  (percent) => {
    // Keep legacy reader consumers on the same document-level percentage as
    // persistence, the dashboard and the Continue Reading card.
    store.progress = percent / 100;
  },
  { immediate: true }
);

// Track if chapter data is loaded
const chapterDataLoaded = ref(false);

// All chapters load from Supabase
const { fetchChapter, chapterData, transformedData, loading, error } =
  useChapter();

// Chapter colour ramp from the module row itself (OPENBRAIN-30): the router
// paints from the public catalog, which excludes drafts, and the module's
// own `ramp` column beats the slug fallback once the migration is applied.
// Guarded by the route slug: this view is reused across reader routes, and
// a fetch started for the previous chapter can resolve after the route has
// changed but before the next fetch begins — it must not repaint the old
// chapter's colour over the router's cleared/destination ramp.
watch(chapterData, (module) => {
  if (module && module.slug === route.params.slug) applyChapterRamp(module);
});

// Feedback sent from anywhere on this page is about this chapter.
const { setFeedbackContext } = useFeedback();
watch(
  chapterData,
  (module) =>
    setFeedbackContext(
      module
        ? {
            moduleId: module.id,
            label: `Chapter ${module.order_index} · ${module.title}`,
          }
        : null
    ),
  { immediate: true }
);
onBeforeUnmount(() => setFeedbackContext(null));

function nextAnimationFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

function waitForImage(image, timeoutMs = 4000) {
  if (image.complete) {
    return image.decode?.().catch(() => {}) || Promise.resolve();
  }

  return new Promise((resolve) => {
    let timeout;
    const finish = () => {
      clearTimeout(timeout);
      image.removeEventListener("load", finish);
      image.removeEventListener("error", finish);
      resolve();
    };

    image.addEventListener("load", finish, { once: true });
    image.addEventListener("error", finish, { once: true });
    timeout = setTimeout(finish, timeoutMs);
  });
}

async function settleChapterContent() {
  await nextTick();
  if (document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }

  const reader = document.querySelector(".chapter-reader");
  const images = Array.from(reader?.querySelectorAll("img") || []);
  await Promise.all(images.map((image) => waitForImage(image)));

  // Fonts and images can trigger more than one layout pass. Require the
  // document height to be stable across consecutive frames before converting
  // a persisted percentage back into a pixel offset.
  let previousHeight = -1;
  let stableFrames = 0;
  for (let frame = 0; frame < 30 && stableFrames < 3; frame += 1) {
    await nextAnimationFrame();
    const height = document.documentElement.scrollHeight;
    stableFrames = height === previousHeight ? stableFrames + 1 : 0;
    previousHeight = height;
  }
}

async function restorePersistedReadingPosition({
  moduleId: expectedModuleId,
  courseId: expectedCourseId,
  identity: expectedIdentity,
}) {
  if (route.query.resume !== "1") return;

  const percent = readingProgress.value?.scroll_position;
  if (!Number.isFinite(Number(percent)) || Number(percent) <= 0) return;

  await restoreAfterLayout({
    waitForLayout: settleChapterContent,
    isCurrent: () =>
      currentModuleId.value === expectedModuleId &&
      courseId.value === expectedCourseId &&
      readingIdentityVersion.value === expectedIdentity &&
      route.query.resume === "1",
    restore: () =>
      window.scrollTo({
        // Percent is over the reading body; the opener height is added back
        // so the restore lands in the prose (OPENBRAIN-32).
        top: scrollTopForReadingPercent(
          percent,
          document.documentElement.scrollHeight,
          window.innerHeight,
          readingOffset()
        ),
        behavior: "auto",
      }),
  });
}

// A chapter URL with a #hash lands on that section (OPENBRAIN-145). The
// overview page's section links are /chapter/<n>/<slug>#<section slug>,
// and Stuart (24 Sep): "it always takes me to chapter start, not that
// section". The router scrolls to the top (scrollBehavior); once fonts and
// images have settled, like ?resume=1, this jumps to the anchor: a section
// or box by its slug (data-section-slug), a subsection by its id, through
// readerJump so it lands below the top bar and past a transition spacer.
// Not when resuming a saved position, which wins.
let stopHashLanding = null;
async function landOnHash(generation) {
  stopHashLanding?.();
  stopHashLanding = null;
  const hash = decodeURIComponent((route.hash || "").slice(1));
  if (!hash || route.query.resume === "1") return;
  await settleChapterContent();
  if (generation !== chapterExperienceGeneration) return;
  const el = findReaderAnchor(hash);
  if (!el) return;
  // Held, not a one-off jump: figures and stages still mount after the
  // settle and move the anchor (holdLanding).
  stopHashLanding = holdLanding(el, { align: "top" }) || null;
}
onBeforeUnmount(() => stopHashLanding?.());

// The reader's place survives a turned phone or a resized window
// (OPENBRAIN-74, helper/keepPlace.js).
let stopKeepingPlace = null;
onMounted(() => {
  stopKeepingPlace = keepReadingPlace();
});
onBeforeUnmount(() => stopKeepingPlace?.());

async function initializeChapterExperience() {
  const moduleId = currentModuleId.value;
  if (!moduleId) return;

  await initReadingProgress(moduleId, courseId.value);
}

function clearUserReaderState() {
  highlights.value = [];
  notes.value = [];
  clearSelection();
}

let hydrationRun = 0;
async function hydrateAuthenticatedReader(identity) {
  const run = ++hydrationRun;
  const moduleId = currentModuleId.value;
  const expectedCourseId = courseId.value;
  if (!isAuthenticated.value || !moduleId) return;

  await fetchHighlights();
  if (
    run !== hydrationRun ||
    readingIdentityVersion.value !== identity ||
    currentModuleId.value !== moduleId ||
    !isAuthenticated.value
  )
    return;
  await fetchNotes();
  if (
    run !== hydrationRun ||
    readingIdentityVersion.value !== identity ||
    currentModuleId.value !== moduleId ||
    !isAuthenticated.value
  )
    return;
  await restorePersistedReadingPosition({
    moduleId,
    courseId: expectedCourseId,
    identity,
  });
  await nextTick();
  if (
    run !== hydrationRun ||
    readingIdentityVersion.value !== identity ||
    currentModuleId.value !== moduleId ||
    !isAuthenticated.value
  )
    return;
  renderAllHighlights();
}

watch(readingIdentityVersion, () => {
  hydrationRun += 1;
  clearUserReaderState();
});

watch(
  [readyReadingIdentityVersion, readingIdentityVersion, isAuthenticated],
  ([readyIdentity, identity, authenticated]) => {
    if (!authenticated || readyIdentity !== identity) return;
    void hydrateAuthenticatedReader(identity);
  }
);

const figureVersion = ref(0);
const sectionHandoff = ref(null);

// Load chapter data from Supabase by slug
async function loadChapter() {
  const currentNumber = route.params.number;
  const currentSlug = route.params.slug;

  console.log("ChapterView: Loading chapter:", currentNumber, currentSlug);
  chapterDataLoaded.value = false;

  if (!currentSlug) return false;

  // Clear stale localStorage data from a previous chapter: selections and
  // comments are keyed to that chapter's paragraph ids. The cached chapter
  // carries its module slug (useChapter); caches from before it did are
  // cleared unconditionally.
  let storedData = null;
  try {
    storedData = JSON.parse(localStorage.getItem("sections") || "null");
  } catch {
    storedData = null;
  }
  if (storedData && storedData.slug !== currentSlug) {
    localStorage.removeItem("sections");
    localStorage.removeItem("selection");
    localStorage.removeItem("comments");
  }

  // Clear store text for clean state
  storeText.text = null;
  await nextTick();

  // Fetch from Supabase
  const { data, error: fetchError } = await fetchChapter(currentSlug);
  console.log("ChapterView: Fetched data:", data?.intro?.[0]?.title);

  if (data) {
    storeText.updateText("*", data);
    if (typeof document !== "undefined" && data.title) {
      document.title = `${data.title} · The Open Brain`;
    }
    await nextTick();
    chapterDataLoaded.value = true;
    return true;
  } else if (fetchError) {
    console.error("ChapterView: Failed to load chapter:", fetchError);
  }

  return false;
}

// Computed property to determine if content should be shown
const showContent = computed(() => {
  return (
    !loading.value &&
    !error.value &&
    transformedData.value &&
    chapterDataLoaded.value
  );
});

const chapterNotFound = computed(() => error.value?.includes("not found"));

// Only creators can open a draft (useChapter gate + RLS); the top bar marks
// it (OPENBRAIN-51).
const isDraft = computed(
  () => !!chapterData.value && chapterData.value.status !== "published"
);

// Lecture notes (OPENBRAIN-59): the notes a signed-in reader took on
// lecture slides made from this chapter. Each stands beside the paragraph
// its slide came from (LectureNoteMarks, a fixed layer, so nothing in the
// text moves), is listed in the Notebook as a layer per lecture session,
// and is in the timeline's notes lane. Nothing is asked for a reader who
// isn't signed in.
const { lectureNotes, fetchLectureNotes, clearLectureNotes } =
  useLectureNotes();
const placedLectureNotes = computed(() =>
  lectureNotes.value.length
    ? placeLectureNotes(
        lectureNotes.value,
        // The tree is replaced whole when a chapter loads; its ids don't
        // change under an edit, so the raw tree is walked once per chapter.
        chapterAnchors(toRaw(storeText.text)),
        { moduleSlug: chapterData.value?.slug }
      )
    : []
);
const lectureNoteMarks = computed(() => lectureMarks(placedLectureNotes.value));
const openLectureMark = ref(null);
function openLectureNote(note) {
  const anchor = note?.anchor;
  if (!anchor || anchor.kind === "chapter") return;
  jumpToId(anchor.target || anchor.id, { align: "top", flash: true });
  openLectureMark.value = `${anchor.kind}:${anchor.id}`;
}
provide("lectureNotes", {
  layers: computed(() => lectureLayers(placedLectureNotes.value)),
  count: computed(() => placedLectureNotes.value.length),
  open: openLectureNote,
});
watch(
  [isAuthenticated, () => chapterData.value?.slug || ""],
  ([authenticated, slug]) => {
    openLectureMark.value = null;
    if (authenticated && slug) void fetchLectureNotes(slug);
    else clearLectureNotes();
  },
  { immediate: true }
);
// Arriving from a lecture's "Open in the chapter" (#<paragraph id>): the
// note taken on that slide opens beside the paragraph, once per link.
let lectureHashOpened = "";
watch(
  [lectureNoteMarks, () => route.hash],
  ([marks, hash]) => {
    const id = decodeURIComponent(String(hash || "").slice(1));
    if (!id || lectureHashOpened === id) return;
    const mark = marks.find((m) => m.id === id || m.target === id);
    if (!mark) return;
    lectureHashOpened = id;
    openLectureMark.value = mark.key;
  },
  { immediate: true }
);
const timelineNotes = computed(() => {
  const fromLectures = lectureTimelineNotes(placedLectureNotes.value);
  return fromLectures.length ? [...notes.value, ...fromLectures] : notes.value;
});

// The timeline docked at the bottom (OPENBRAIN-128): the chapter as bars,
// the part read in the chapter colour, with the reader's highlights and
// notes and the community's trending passages. It measures the page only
// while the content is shown, and replaces the top bar's progress line.
const {
  model: timelineModel,
  position: timelinePosition,
  layers: timelineLayers,
  jumpTo: jumpToTimelineItem,
  refreshTrending,
} = useChapterTimeline({
  text: computed(() => storeText.text),
  moduleId: currentModuleId,
  highlights,
  notes: timelineNotes,
  enabled: showContent,
});

let chapterExperienceGeneration = 0;

// Load chapter on mount and when route changes
onMounted(async () => {
  const generation = ++chapterExperienceGeneration;
  const loaded = await loadChapter();
  if (generation !== chapterExperienceGeneration) return;
  if (!loaded) return;
  // Fetch references for Supabase chapters (available for all users)
  if (currentModuleId.value) {
    fetchRefs(currentModuleId.value);
  }
  // Track live progress for every reader; authenticated readers also hydrate
  // persistence, highlights and notes.
  if (currentModuleId.value) {
    await initializeChapterExperience();
  }
  if (generation !== chapterExperienceGeneration) return;
  void landOnHash(generation);
});

// One string, not an array: a getter that returns a new array fires on
// every route update, including the same-chapter history entry a reader
// jump pushes (readerJump's jumpHistory), and reloaded the chapter under
// the jump (OPENBRAIN-145). A string only changes when a part does.
const readingKey = (location) =>
  [location.params.number, location.params.slug, location.query.courseId].join(
    "\u0000"
  );
onBeforeRouteUpdate(
  (to, from) => readingKey(to) === readingKey(from) || readerEdits.canLeave()
);
watch(
  () => readingKey(route),
  async () => {
    const generation = ++chapterExperienceGeneration;
    clearUserReaderState();
    void fetchRefs(null);
    // Finalize the previous module while its document is still mounted. Saving
    // after loadChapter() would measure the new chapter against the old ID.
    await stopReadingProgress();
    if (generation !== chapterExperienceGeneration) return;
    const loaded = await loadChapter();
    if (generation !== chapterExperienceGeneration) return;
    // A missing/failed destination has no module to hydrate. useChapter also
    // clears its old refs, so the preceding module cannot leak into this path.
    if (!loaded) {
      await initReadingProgress(null, null);
      return;
    }
    // Fetch references for Supabase chapters
    if (currentModuleId.value) {
      fetchRefs(currentModuleId.value);
    }
    if (currentModuleId.value) {
      await initializeChapterExperience();
    }
    if (generation !== chapterExperienceGeneration) return;
    void landOnHash(generation);
  }
);

// Vue keeps the chapter DOM mounted while this guard runs, so the final
// percentage is measured against the document the user actually read. Awaiting
// also ensures navigation cannot tear it down before the save is queued.
onBeforeRouteLeave(async () => {
  if (!(await readerEdits.canLeave())) return false;
  await stopReadingProgress();
});

// === Phase 3A: Highlighting System Handlers ===

// Handle creating a highlight from the toolbar
// The note of the highlight the toolbar is on (notes are their own rows).
const activeNote = computed(() => {
  const id = activeHighlight.value?.id;
  return id ? notes.value?.find((n) => n.highlight_id === id) || null : null;
});
// Set by the selection's "Note": the toolbar reopens on the new highlight
// with the note open (OPENBRAIN-103).
const noteOnOpen = ref(false);
watch(showToolbar, (open) => {
  if (!open) noteOnOpen.value = false;
});

// The book is in review (OPENBRAIN-204): the review widget shows for every
// reader unless the build or this browser turned it off, and the
// selection's toolbar offers "Feedback" (alone, for a signed-out reader).
const reviewing = reviewWidgetEnabled({
  env: import.meta.env.VITE_REVIEW_WIDGET,
  search: globalThis.location?.search || "",
  storage: (() => {
    try {
      return globalThis.localStorage;
    } catch {
      return null;
    }
  })(),
});
const reviewWidget = ref(null);
function onSelectionFeedback(sel) {
  reviewWidget.value?.startFromSelection(sel);
  clearSelection();
}

async function handleCreateHighlight({ color, isPublic, withNote }) {
  if (!selection.value || !isAuthenticated.value) {
    clearSelection();
    return;
  }

  // "Note" reopens the toolbar on the new highlight with its note open,
  // placed as for any highlight (under it, or above it growing upward):
  // the selection's pill spot would put the taller toolbar over the passage
  // or off the top of the window. Measured now, before the selection goes.
  const passage = withNote
    ? selection.value.range?.getBoundingClientRect?.()
    : null;
  const notePosition = passage ? editToolbarPosition(passage) : null;

  try {
    const created = await createHighlight({
      paragraphId: selection.value.paragraphId,
      startOffset: selection.value.startOffset,
      endOffset: selection.value.endOffset,
      selectedText: selection.value.text,
      color: color,
      isPublic: isPublic,
    });

    const position = notePosition || { ...toolbarPosition.value };
    clearSelection();

    // Refresh highlights and re-render visual marks
    if (currentModuleId.value) {
      await fetchHighlights();
      await nextTick();
      renderAllHighlights();
    }

    // "Note": straight into the new highlight's note.
    if (withNote && created?.id) {
      activeHighlight.value = {
        id: created.id,
        color: created.color,
        note: null,
        tags: created.tags || [],
        selected_text: created.selected_text,
        paragraph_id: created.paragraph_id,
        is_public: created.is_public,
      };
      toolbarPosition.value = position;
      noteOnOpen.value = true;
      showToolbar.value = true;
    }
  } catch (err) {
    console.error("ChapterView: Error creating highlight:", err);
    clearSelection();
  }
}

// Handle updating a highlight (color, tags, sharing). Resolves whether the
// update was saved and tells the toolbar through `done`, so the share switch
// can go back and say so when it wasn't (it used to be only logged).
async function handleUpdateHighlight({ id, updates, done }) {
  if (!isAuthenticated.value) {
    done?.(false);
    return false;
  }

  try {
    await updateHighlight(id, updates);
  } catch (err) {
    console.error("ChapterView: Error updating highlight:", err);
    done?.(false);
    return false;
  }
  done?.(true);

  try {
    if (currentModuleId.value) {
      await fetchHighlights();
      await nextTick();
      renderAllHighlights();
    }
    // Sharing or unsharing changes the passage's trending count (the
    // trigger in 20261007000000_trending_highlights_sync.sql).
    if (updates && "is_public" in updates) refreshTrending();
  } catch (err) {
    console.error("ChapterView: Error refreshing highlights:", err);
  }
  return true;
}

// Handle saving a note inline from the toolbar
async function handleSaveNote({ highlightId, paragraphId, noteId, content }) {
  if (!isAuthenticated.value) return;

  try {
    // One note per highlight: edit it (or remove it when emptied). Saving
    // used to add another row every time.
    if (noteId) {
      if (content) await updateNote(noteId, content);
      else await deleteNote(noteId);
    } else if (content) {
      await createNote({
        content,
        highlightId,
        paragraphId,
      });
    }
    if (currentModuleId.value) {
      await fetchNotes();
    }
  } catch (err) {
    console.error("ChapterView: Error saving note:", err);
  }
}

// Handle deleting a highlight
async function handleDeleteHighlight(highlightId) {
  const wasShared = !!highlights.value?.find((h) => h.id === highlightId)
    ?.is_public;
  try {
    await deleteHighlight(highlightId);
    clearSelection();
    if (currentModuleId.value) {
      await fetchHighlights();
      await nextTick();
      renderAllHighlights();
    }
    if (wasShared) refreshTrending();
  } catch (err) {
    console.error("ChapterView: Error deleting highlight:", err);
  }
}
</script>

<template>
  <div class="chapter-reader">
    <!-- Loading state -->
    <div
      v-if="loading"
      class="fixed inset-0 flex items-center justify-center bg-white z-50"
    >
      <div class="text-center">
        <p class="text-lg">Loading Chapter {{ chapterNumber }}...</p>
      </div>
    </div>

    <!-- Error state -->
    <div
      v-if="error"
      class="fixed inset-0 flex items-center justify-center bg-white z-50"
    >
      <div class="text-center max-w-md p-8">
        <p class="text-xl font-bold mb-4">
          {{
            chapterNotFound
              ? "Chapter not found"
              : `Error loading Chapter ${chapterNumber}`
          }}
        </p>
        <p class="text-gray-600 mb-4">{{ error }}</p>
        <RouterLink
          v-if="chapterNotFound"
          to="/chapters"
          class="text-sm underline underline-offset-4"
        >
          Browse available chapters
        </RouterLink>
        <p v-else class="text-sm text-gray-500">
          Make sure:
          <br />1. The seed script has been run in Supabase <br />2. RLS
          policies allow reads (run the RLS fix script) <br />3. Your Supabase
          credentials are correct
        </p>
      </div>
    </div>

    <!-- Chapter content -->
    <template v-if="showContent">
      <!-- Unified Reader Top Bar — shown to all readers (anonymous too).
                 Auth-only panels (Notebook/Chat) handle their own gating. -->
      <ReaderTopBar
        v-if="isSupabaseChapter"
        :is-authenticated="isAuthenticated"
        :is-draft="isDraft"
        :cover-ink="coverInkForModule(chapterData)"
        hide-on-cover
      />

      <div v-if="readingSaveError" class="save-error" role="alert">
        <span>{{ readingSaveError }}</span>
        <button type="button" @click="retryReadingProgressSave">Retry</button>
      </div>

      <div
        :class="
          store.isScrolling
            ? 'grayscale opacity-100'
            : 'grayscale-0 duration-300 opacity-0'
        "
        class="pointer-events-none bg-gray-900/20 fixed inset-0 z-[50] duration-Fix"
      ></div>
      <!-- text -->
      <!-- Re-keyed when Edit mode changes a paragraph's figure, so the pane
           re-wires its scroll triggers (OPENBRAIN-65). -->
      <Illustration :key="figureVersion" :section-handoff="sectionHandoff" />
      <!-- Over the pane while the reader crosses into a section, when the
           chapter has section art (OPENBRAIN-174). -->
      <SectionCards
        :module="chapterData"
        :text="storeText.text"
        @handoff="sectionHandoff = $event"
      />
      <!-- Dark opener: cover, title, numbered TOC (OPENBRAIN-32). Publishes
           its height as --opener-h so the text column starts below it. -->
      <ChapterOpener :module="chapterData" :text="storeText.text" />
      <Text
        :key="`chapter-${chapterNumber}-${chapterSlug || 'default'}`"
        :module="chapterData"
        @figure-changed="figureVersion++"
      >
        <!-- End-of-chapter callout slot (Track 3) — rendered inside
                     TextComp so absolute positioning doesn't pull it to the
                     top of the document. -->
        <template #end-of-chapter>
          <EndOfChapterCallout
            v-if="showContent"
            :chapter-number="chapterNumber"
            :chapter-title="chapterTitle"
            :module-id="currentModuleId"
            :highlight-count="highlights?.length || 0"
            :note-count="notes?.length || 0"
            :time-spent-seconds="calloutTimeSpent"
            :is-authenticated="isAuthenticated"
            :next-chapter="nextChapterInfo"
          />
        </template>
        <!-- The page's last line, below the references (OPENBRAIN-179):
             the list is several screens long, and the "Up next" card is
             above it. -->
        <template #chapter-foot>
          <nav v-if="showContent" class="chapter-foot" aria-label="Chapter end">
            <button type="button" class="chapter-foot__link" @click="toTop">
              <span aria-hidden="true">↑</span> Back to the top
            </button>
            <router-link
              v-if="nextChapterInfo"
              class="chapter-foot__link chapter-foot__link--next"
              :to="`/chapter/${nextChapterInfo.number}/${nextChapterInfo.slug}`"
            >
              Next: Chapter {{ nextChapterInfo.number }},
              {{ nextChapterInfo.title }} <span aria-hidden="true">→</span>
            </router-link>
            <router-link
              v-else
              class="chapter-foot__link chapter-foot__link--next"
              to="/chapters"
            >
              All chapters <span aria-hidden="true">→</span>
            </router-link>
          </nav>
        </template>
      </Text>

      <FootNotesWindow />
      <Comment v-if="commentStore.activeCom" />

      <!-- The chapter timeline, docked at the bottom (OPENBRAIN-128). Out of
           the way while the footnote sheet slides up over it. -->
      <ChapterTimeline
        :model="timelineModel"
        :position="timelinePosition"
        :read-percent="readingScrollPercent"
        :layers="timelineLayers"
        :chapter-title="chapterTitle"
        :hidden="store.superScriptActive"
        @jump="jumpToTimelineItem"
      />

      <!-- The 2023 "prototype" help button that sat bottom-right is gone:
           its copy was out of date and it opened nothing (OPENBRAIN-101). -->

      <!-- Phase 3A: Highlight Toolbar (appears on text selection or highlight click) -->
      <HighlightToolbar
        v-if="(isAuthenticated || reviewing) && currentModuleId"
        :visible="showToolbar"
        :position="toolbarPosition"
        :selection="selection"
        :mode="toolbarMode"
        :active-highlight="activeHighlight"
        :note="activeNote"
        :open-note="noteOnOpen"
        :highlighting="isAuthenticated"
        :reviewing="reviewing"
        @highlight="handleCreateHighlight"
        @cancel="clearSelection"
        @update-highlight="handleUpdateHighlight"
        @delete-highlight="handleDeleteHighlight"
        @save-note="handleSaveNote"
        @feedback="onSelectionFeedback"
      />

      <!-- Reviewers' notes on the chapter (OPENBRAIN-204): chapters only. -->
      <ReviewWidget
        v-if="reviewing && chapterSlug"
        ref="reviewWidget"
        :chapter-slug="chapterSlug"
      />

      <!-- The reader's lecture notes beside the paragraphs their slides
           came from (OPENBRAIN-59). -->
      <LectureNoteMarks
        v-if="isAuthenticated && lectureNoteMarks.length"
        v-model:open="openLectureMark"
        :marks="lectureNoteMarks"
      />

      <!-- Citation tooltip for Supabase chapters -->
      <CitationTooltip v-if="isSupabaseChapter" />

      <!-- The reader's tools (Info / Notebook / Chat) open from the top bar;
           the second "Student Tools" button here duplicated them (Stuart,
           24 Sep, OPENBRAIN-90). -->
      <!-- Unified Reader Sidebar (Supabase chapters only) -->
      <ReaderSidebar
        v-if="isAuthenticated && isSupabaseChapter"
        :module-id="currentModuleId"
        :is-authenticated="isAuthenticated"
      />
    </template>
  </div>
</template>

<script>
export default {
  components: { Comment, FootNotesWindow, CitationTooltip },
};
</script>

<style scoped>
.duration-Fix {
  transition: all 0s !important;
  transition-delay: 0;
}

.save-error {
  position: fixed;
  z-index: 210;
  top: calc(var(--reader-topbar-h) + 0.75rem);
  right: 1rem;
  max-width: min(26rem, calc(100vw - 2rem));
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 0.875rem;
  border: 1px solid rgb(var(--color-warn));
  border-radius: var(--radius-control);
  background: rgb(var(--color-paper));
  color: rgb(var(--color-ink));
  box-shadow: 0 8px 24px rgb(var(--color-ink) / 0.14);
  font-family: var(--font-ui);
  font-size: var(--type-caption-size);
  line-height: var(--type-caption-lh);
}

.save-error button {
  min-height: 44px;
  padding: 0 0.875rem;
  border: 1px solid rgb(var(--color-ink));
  border-radius: var(--radius-control);
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

@media (max-width: 767px) {
  .save-error {
    left: 0.75rem;
    right: 0.75rem;
  }
}

/* The page's last line (OPENBRAIN-179). */
.chapter-foot {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem 2rem;
  margin-top: clamp(2.5rem, 5vw, 4rem);
  padding-top: 1rem;
  border-top: 1px solid rgb(var(--color-ink));
}
.chapter-foot__link {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.75rem;
  padding: 0;
  border: 0;
  background: none;
  color: rgb(var(--color-ink));
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  text-decoration: none;
  cursor: pointer;
}
.chapter-foot__link--next {
  font-weight: 600;
}
.chapter-foot__link:hover {
  color: rgb(var(--color-accent));
}
.chapter-foot__link:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 3px;
}
</style>
