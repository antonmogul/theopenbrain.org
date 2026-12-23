<script setup>
import { ref, computed, inject, nextTick, onMounted } from "vue";
import { getActivePinia } from "pinia";
import { HIGHLIGHT_COLORS, HIGHLIGHT_HEX } from "@/composables/useHighlights";
import { useTrendingHighlights } from "@/composables/useTrendingHighlights";
import { useText } from "@/stores";
import { jumpToId } from "@/helper/readerJump";
import {
  chapterNumberOf,
  hashtagsIn,
  placeLabel,
} from "@/helper/notebookPlace";
import { dateTime12 } from "@/utils/format";
import { EmptyState, LoadingState } from "@/components/dashboard/shared";
import NotebookLectureNotes from "./NotebookLectureNotes.vue";
import StudyPanelIcon from "./StudyPanelIcon.vue";
import "./studyPanel.css";

const props = defineProps({
  moduleId: {
    type: String,
    default: null,
  },
  // The chapter's number for the "1.1" meta; the reader's address says it
  // when this is left out.
  chapterNumber: { type: [String, Number], default: "" },
  // "notebook" is highlights and notes; "trending" is the panel's third,
  // quieter mode (the passages other readers keep).
  mode: {
    type: String,
    default: "notebook",
    validator: (v) => ["notebook", "trending"].includes(v),
  },
});

// Injected from ChapterView — shared state, no duplicate API calls
const highlightsCtx = inject("highlights", null);
const notesCtx = inject("notes", null);

// The reader's notes on lecture slides made from this chapter
// (OPENBRAIN-59): { layers, count, open }, a layer per lecture session.
const lectureCtx = inject("lectureNotes", null);
const lectureLayers = computed(() => lectureCtx?.layers?.value || []);
const lectureCount = computed(() => lectureCtx?.count?.value || 0);

const highlights = highlightsCtx?.highlights;
const notes = notesCtx?.notes;
const createNote = notesCtx?.createNote;
const updateNote = notesCtx?.updateNote;
const deleteNote = notesCtx?.deleteNote;

// The chapter the reader holds, to say where a highlight sits ("1.1").
const textStore = getActivePinia() ? useText() : null;
function placeOf(paragraphId) {
  return placeLabel(
    textStore?.text,
    paragraphId,
    props.chapterNumber || chapterNumberOf(window.location.pathname)
  );
}
function metaOf(row, paragraphId) {
  return [placeOf(paragraphId), dateTime12(row.created_at)]
    .filter(Boolean)
    .join(" · ");
}

// Trending highlights
const {
  trending,
  loading: trendingLoading,
  fetchTrending,
  scrollToHighlight: scrollToTrendingHighlight,
  formatRelativeTime,
  truncateText,
} = useTrendingHighlights({ limit: 10 });

// Sub-navigation state
const activeView = ref("highlights"); // "highlights" | "notes"

// Search: one field over the view that is showing.
const searchOpen = ref(false);
const query = ref("");
const searchRef = ref(null);
async function toggleSearch() {
  searchOpen.value = !searchOpen.value;
  if (searchOpen.value) {
    await nextTick();
    searchRef.value?.focus();
  } else query.value = "";
}
const needle = computed(() => query.value.trim().toLowerCase());
const matches = (...parts) =>
  !needle.value ||
  parts.some((p) =>
    String(p || "")
      .toLowerCase()
      .includes(needle.value)
  );

// Color filter state — null means "show all"
const selectedColor = ref(null);

function toggleColorFilter(color) {
  selectedColor.value = selectedColor.value === color ? null : color;
}
const swatchState = (value) =>
  !selectedColor.value
    ? "all"
    : selectedColor.value === value
      ? "selected"
      : "dim";

// Tag filter: tags are labels for grouping highlights, so the Notebook can
// show one group at a time (OPENBRAIN-103). null means every tag.
const selectedTag = ref(null);
const allTags = computed(() =>
  [...new Set((highlights?.value || []).flatMap((h) => h.tags || []))].sort()
);
function toggleTagFilter(tag) {
  selectedTag.value = selectedTag.value === tag ? null : tag;
}

// Filtered highlights based on the selected color, tag and search
const filteredHighlights = computed(() => {
  if (!highlights?.value) return [];
  return highlights.value.filter(
    (h) =>
      (!selectedColor.value || h.color === selectedColor.value) &&
      (!selectedTag.value || (h.tags || []).includes(selectedTag.value)) &&
      matches(h.selected_text, ...(h.tags || []))
  );
});
const filteredNotes = computed(() =>
  (notes?.value || []).filter((n) =>
    matches(n.content, n.highlight?.selected_text)
  )
);
const noteCount = computed(
  () => (notes?.value?.length || 0) + lectureCount.value
);

// Notes UI state
const newNoteContent = ref("");
const editingNoteId = ref(null);
const editNoteContent = ref("");
const deleteConfirmId = ref(null);

onMounted(() => {
  fetchTrending();
});

// === Highlight helpers ===
// The highlight's paragraph under the top bar, flashed (accent token, not
// legacy violet). readerJump reads the bar's height and the reader's
// reduced-motion setting (OPENBRAIN-128).
function scrollToHighlightInText(highlight) {
  jumpToId(highlight.paragraph_id, { align: "top", flash: true });
}

function getColorBorder(color) {
  return HIGHLIGHT_HEX[color] || HIGHLIGHT_HEX.yellow;
}

const quote = (text, max = 120) =>
  text?.length > max ? `${text.slice(0, max).trimEnd()}…` : text || "";

// === Notes handlers ===
async function saveNewNote() {
  if (!newNoteContent.value.trim() || !createNote) return;
  try {
    await createNote({ content: newNoteContent.value.trim() });
    newNoteContent.value = "";
  } catch (e) {
    console.error("NotebookTab: Error saving note:", e);
  }
}

function startEditNote(note) {
  editingNoteId.value = note.id;
  editNoteContent.value = note.content;
}

function cancelEditNote() {
  editingNoteId.value = null;
  editNoteContent.value = "";
}

async function saveEditNote() {
  if (!editNoteContent.value.trim() || !editingNoteId.value || !updateNote)
    return;
  try {
    await updateNote(editingNoteId.value, editNoteContent.value.trim());
    cancelEditNote();
  } catch (e) {
    console.error("NotebookTab: Error updating note:", e);
  }
}

function confirmDeleteNote(noteId) {
  deleteConfirmId.value = noteId;
}

function cancelDelete() {
  deleteConfirmId.value = null;
}

async function executeDelete() {
  if (!deleteConfirmId.value || !deleteNote) return;
  try {
    await deleteNote(deleteConfirmId.value);
    deleteConfirmId.value = null;
  } catch (e) {
    console.error("NotebookTab: Error deleting note:", e);
  }
}

const inTrending = computed(() => props.mode === "trending");
</script>

<template>
  <div class="notebook-tab">
    <!-- Sub-bar: segmented tabs with counts, and search -->
    <div v-if="!inTrending" class="sub-bar">
      <div class="segments" role="group" aria-label="Notebook">
        <button
          class="segment"
          :class="{ active: activeView === 'highlights' }"
          type="button"
          :aria-pressed="activeView === 'highlights'"
          @click="activeView = 'highlights'"
        >
          Highlights
          <span class="count">{{ highlights?.length || 0 }}</span>
        </button>
        <button
          class="segment"
          :class="{ active: activeView === 'notes' }"
          type="button"
          :aria-pressed="activeView === 'notes'"
          @click="activeView = 'notes'"
        >
          Notes
          <span class="count">{{ noteCount }}</span>
        </button>
      </div>
      <button
        class="search-btn"
        type="button"
        :aria-expanded="searchOpen"
        :aria-label="searchOpen ? 'Close search' : 'Search the notebook'"
        @click="toggleSearch"
      >
        <StudyPanelIcon name="search" />
      </button>
    </div>
    <div v-if="!inTrending && searchOpen" class="search-row">
      <label class="sr-only" for="notebook-search">Search the notebook</label>
      <input
        id="notebook-search"
        ref="searchRef"
        v-model="query"
        type="search"
        placeholder="Search highlights and notes"
        autocomplete="off"
        @keydown.esc.stop="toggleSearch"
      />
    </div>

    <!-- HIGHLIGHTS VIEW -->
    <div v-if="!inTrending && activeView === 'highlights'" class="view-content">
      <!-- Colour filter: five dots; the chosen one keeps its colour, the rest fade -->
      <div v-if="highlights?.length" class="color-filter">
        <button
          v-for="c in HIGHLIGHT_COLORS"
          :key="c.value"
          type="button"
          class="color-dot-btn"
          :class="`is-${swatchState(c.value)}`"
          :aria-pressed="selectedColor === c.value"
          :title="c.name"
          :aria-label="`${c.name} highlights`"
          @click="toggleColorFilter(c.value)"
        >
          <span
            class="color-dot"
            :style="{ backgroundColor: getColorBorder(c.value) }"
          ></span>
        </button>
      </div>

      <!-- Tag filter: quiet hashtags, only when there are tags -->
      <div v-if="allTags.length" class="tag-filter" aria-label="Filter by tag">
        <button
          v-for="tag in allTags"
          :key="tag"
          type="button"
          class="tag-chip tag-chip--filter"
          :class="{ active: selectedTag === tag }"
          :aria-pressed="selectedTag === tag"
          @click="toggleTagFilter(tag)"
        >
          {{ tag }}
        </button>
      </div>

      <EmptyState
        v-if="!highlights || highlights.length === 0"
        title="No highlights yet"
        message="Select text in the chapter to create highlights"
      />
      <EmptyState
        v-else-if="filteredHighlights.length === 0"
        title="No highlights match"
        message="Try a different colour, tag or search"
      />
      <ul v-else class="items-list">
        <li
          v-for="h in filteredHighlights"
          :key="h.id"
          class="highlight-item"
          role="button"
          tabindex="0"
          @click="scrollToHighlightInText(h)"
          @keydown.enter.self.prevent="scrollToHighlightInText(h)"
          @keydown.space.self.prevent="scrollToHighlightInText(h)"
        >
          <span
            class="color-border"
            :style="{ backgroundColor: getColorBorder(h.color) }"
            aria-hidden="true"
          ></span>
          <div class="item-body">
            <p class="item-text">{{ quote(h.selected_text) }}</p>
            <div class="item-meta">
              <span class="item-date">{{ metaOf(h, h.paragraph_id) }}</span>
              <button
                v-for="tag in h.tags || []"
                :key="tag"
                type="button"
                class="hashtag"
                :title="`Show highlights tagged ${tag}`"
                @click.stop="toggleTagFilter(tag)"
              >
                #{{ tag }}
              </button>
            </div>
          </div>
        </li>
      </ul>
    </div>

    <!-- NOTES VIEW -->
    <div v-if="!inTrending && activeView === 'notes'" class="view-content">
      <!-- Composer -->
      <form class="composer" @submit.prevent="saveNewNote">
        <label class="sr-only" for="notebook-new-note">Write a note</label>
        <textarea
          id="notebook-new-note"
          v-model="newNoteContent"
          class="note-textarea"
          placeholder="Write a note. Add #tags to find it later."
          rows="3"
        ></textarea>
        <button
          type="button"
          class="primary"
          :disabled="!newNoteContent.trim()"
          @click="saveNewNote"
        >
          Save note
        </button>
      </form>

      <!-- Notes list -->
      <ul v-if="filteredNotes.length > 0" class="items-list notes-list">
        <li v-for="note in filteredNotes" :key="note.id" class="note-card">
          <!-- Delete confirmation -->
          <div v-if="deleteConfirmId === note.id" class="delete-confirm">
            <p>Delete this note?</p>
            <div class="confirm-actions">
              <button type="button" class="ghost" @click="cancelDelete">
                Cancel
              </button>
              <button type="button" class="primary" @click="executeDelete">
                Delete
              </button>
            </div>
          </div>

          <template v-else>
            <!-- The passage the note is about -->
            <p v-if="note.highlight" class="highlight-preview">
              <span
                class="color-border-sm"
                :style="{
                  backgroundColor: getColorBorder(
                    note.highlight.color || 'yellow'
                  ),
                }"
                aria-hidden="true"
              ></span>
              <span class="preview-text">{{
                quote(note.highlight.selected_text, 160)
              }}</span>
            </p>

            <!-- Edit mode -->
            <div v-if="editingNoteId === note.id" class="note-editor">
              <label class="sr-only" :for="`note-edit-${note.id}`"
                >Edit note</label
              >
              <textarea
                :id="`note-edit-${note.id}`"
                v-model="editNoteContent"
                class="note-textarea"
                rows="3"
              ></textarea>
              <div class="editor-actions">
                <button type="button" class="ghost" @click="cancelEditNote">
                  Cancel
                </button>
                <button
                  type="button"
                  class="primary"
                  :disabled="!editNoteContent.trim()"
                  @click="saveEditNote"
                >
                  Save
                </button>
              </div>
            </div>

            <!-- View mode -->
            <template v-else>
              <p class="note-content">{{ note.content }}</p>
              <p v-if="hashtagsIn(note.content).length" class="note-tags">
                <button
                  v-for="tag in hashtagsIn(note.content)"
                  :key="tag"
                  type="button"
                  class="hashtag"
                  @click="
                    query = `#${tag}`;
                    searchOpen = true;
                  "
                >
                  #{{ tag }}
                </button>
              </p>
              <div class="note-footer">
                <span class="item-date">{{
                  metaOf(note, note.highlight?.paragraph_id)
                }}</span>
                <div class="note-actions">
                  <button
                    type="button"
                    class="action-btn"
                    @click="startEditNote(note)"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    aria-label="Delete note"
                    @click="confirmDeleteNote(note.id)"
                  >
                    <StudyPanelIcon name="trash" :size="14" />
                  </button>
                </div>
              </div>
            </template>
          </template>
        </li>
      </ul>

      <!-- Empty state -->
      <EmptyState
        v-if="!notes?.length && !lectureCount"
        title="No notes yet"
        message="Write one above, or select text in the chapter and choose Note"
      />
      <EmptyState
        v-else-if="needle && !filteredNotes.length"
        title="No notes match"
        message="Try a different search"
      />

      <!-- The lecture-notes layer, a labelled set per lecture session. -->
      <NotebookLectureNotes
        :layers="lectureLayers"
        @open="(note) => lectureCtx?.open?.(note)"
      />
    </div>

    <!-- TRENDING VIEW -->
    <div v-if="inTrending" class="view-content">
      <LoadingState v-if="trendingLoading" message="Loading trending…" />

      <EmptyState
        v-else-if="trending.length === 0"
        title="No trending highlights"
        message="Be the first to highlight something!"
      />

      <ul v-else class="items-list">
        <li
          v-for="item in trending"
          :key="item.id"
          class="trending-item"
          role="button"
          tabindex="0"
          @click="scrollToTrendingHighlight(item)"
          @keydown.enter.self.prevent="scrollToTrendingHighlight(item)"
          @keydown.space.self.prevent="scrollToTrendingHighlight(item)"
        >
          <p class="item-text">{{ truncateText(item.selected_text, 100) }}</p>
          <div class="trending-meta">
            <span class="people-count">
              {{ item.highlight_count }}
              {{ item.highlight_count === 1 ? "person" : "people" }}
            </span>
            <span class="time-ago">{{
              formatRelativeTime(item.last_highlighted_at)
            }}</span>
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
/* Notebook — Study panel v3 (Figma 3688:6138): a 42px sub-bar with segmented
   tabs and search, a row of five colour dots, list rows of a dot, upright
   15/22 text and a mono meta line. Values are the panel's own --sp-* tokens
   (studyPanel.css), so light and night come from one set of rules. */
.notebook-tab {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  font-family: var(--font-body);
  color: rgb(var(--sp-ink));
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
button {
  font: inherit;
  color: inherit;
  cursor: pointer;
}
button:disabled {
  opacity: 0.45;
  cursor: default;
}
button:focus-visible,
input:focus-visible,
textarea:focus-visible,
li[role="button"]:focus-visible {
  outline: 2px solid rgb(var(--sp-ink));
  outline-offset: 2px;
}

/* Sub-bar: 42px, tabs 32px high, 1px border */
.sub-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 42px;
  padding: 0 18px;
  flex: none;
}
.segments {
  display: flex;
  height: 32px;
  border: 1px solid rgb(var(--sp-ink));
}
.segment {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  min-width: 82px;
  padding: 0 10px;
  background: transparent;
  border: 0;
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  font-weight: 500;
  line-height: 16px;
  letter-spacing: 0.04em; /* 0.48px at 12px */
  text-transform: uppercase;
}
.segment + .segment {
  border-left: 1px solid rgb(var(--sp-ink));
}
.segment.active {
  background: rgb(var(--sp-select));
  color: rgb(var(--sp-select-ink));
}
.count {
  font-weight: 400;
}
.search-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  margin-left: auto;
  background: transparent;
  border: 0;
}
.search-row {
  padding: 0 18px 8px;
}
.search-row input {
  width: 100%;
  height: 32px;
  padding: 0 10px;
  border: 1px solid rgb(var(--sp-ink));
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: var(--ui-size-13);
}
.search-row input::placeholder {
  color: rgb(var(--sp-quiet));
}
.note-textarea::placeholder {
  color: rgb(var(--sp-quiet-field));
}

/* View content */
.view-content {
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0 18px 12px;
}
.items-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Colour filter: 14px dots on a 32px pitch; the chosen one 21px with a ring */
.color-filter {
  display: flex;
  align-items: center;
  height: 44px;
  margin-left: -9px; /* the first 32px cell holds a dot at x = 18 */
}
.color-dot-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  background: none;
  border: 0;
}
.color-dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  transition:
    width 0.12s ease,
    height 0.12s ease,
    opacity 0.12s ease;
}
.color-dot-btn.is-dim .color-dot {
  opacity: 0.35;
}
.color-dot-btn.is-selected .color-dot {
  width: 21px;
  height: 21px;
  box-shadow: 0 0 0 1.5px rgb(var(--sp-ink));
}

/* Quiet hashtags */
.tag-filter {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin: 0 0 8px;
}
.tag-chip {
  padding: 4px 0;
  background: none;
  border: 0;
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  color: rgb(var(--sp-meta));
}
.tag-chip::before {
  content: "#";
}
.tag-chip.active {
  color: rgb(var(--sp-ink));
  text-decoration: underline;
  text-underline-offset: 3px;
}
.hashtag {
  padding: 0;
  background: none;
  border: 0;
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  color: rgb(var(--sp-meta));
}
.hashtag:hover {
  color: rgb(var(--sp-ink));
  text-decoration: underline;
}

/* Highlight rows: an 8px dot at x = 18, text at x = 38 (a 12px gap) */
.highlight-item {
  display: flex;
  gap: 12px;
  padding: 12px 0 14px;
  cursor: pointer;
}
.color-border {
  flex: none;
  width: 8px;
  height: 8px;
  margin-top: 7px; /* centred on the first 22px line */
  border-radius: 4px;
}
.item-body {
  flex: 1;
  min-width: 0;
}
.item-text {
  hyphens: none;
  overflow-wrap: break-word;
  margin: 0;
  font-size: var(--ui-size-15);
  line-height: 22px;
  color: rgb(var(--sp-ink));
}
.item-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 10px;
  margin-top: 6px;
}
.item-date {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  line-height: 14px;
  letter-spacing: 0.02em; /* 0.22px at 11px */
  text-transform: uppercase;
  color: rgb(var(--sp-meta));
}

/* Notes: composer */
.composer {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  padding: 4px 0 14px;
}
.note-textarea {
  width: 100%;
  min-height: 72px;
  padding: 10px 12px;
  border: 0;
  border-radius: 0;
  background: rgb(var(--sp-field));
  color: rgb(var(--sp-ink));
  font-family: var(--font-body);
  font-size: var(--ui-size-13);
  line-height: 1.45;
  resize: none;
}
.primary,
.ghost {
  min-height: 36px;
  padding: 0 14px;
  border: 1px solid rgb(var(--sp-ink));
  border-radius: 0;
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  font-weight: 500;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.primary {
  background: rgb(var(--sp-select));
  color: rgb(var(--sp-select-ink));
}
.ghost {
  background: transparent;
}

/* Note cards: the passage, the note, hashtags, then the meta line */
.note-card {
  padding: 4px 0 18px;
}
.highlight-preview {
  hyphens: none;
  overflow-wrap: break-word;
  display: flex;
  gap: 10px;
  margin: 0 0 8px;
  font-size: var(--ui-size-12);
  line-height: 15.6px;
  color: rgb(var(--sp-meta));
}
.color-border-sm {
  flex: none;
  width: 3px;
  align-self: stretch;
}
.note-content {
  hyphens: none;
  overflow-wrap: break-word;
  margin: 0;
  font-size: var(--ui-size-15);
  line-height: 22px;
  color: rgb(var(--sp-ink));
  white-space: pre-wrap;
}
.note-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0 10px;
  margin: 4px 0 0;
}
.note-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 6px;
}
.note-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.action-btn {
  padding: 4px 2px;
  background: none;
  border: 0;
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: rgb(var(--sp-meta));
}
.action-btn:hover {
  color: rgb(var(--sp-ink));
}
.icon-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  background: none;
  border: 0;
  color: rgb(var(--sp-ink));
}
.note-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.editor-actions,
.confirm-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.delete-confirm {
  padding: 6px 0;
}
.delete-confirm p {
  margin: 0 0 8px;
  font-size: var(--ui-size-13);
}

/* Trending: the same rows, no dot */
.trending-item {
  padding: 12px 0 14px;
  cursor: pointer;
}
.trending-meta {
  display: flex;
  justify-content: space-between;
  margin-top: 6px;
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  line-height: 14px;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: rgb(var(--sp-meta));
}

@media (pointer: coarse) {
  .segment,
  .search-btn,
  .icon-btn,
  .action-btn,
  .hashtag,
  .tag-chip {
    min-height: 32px;
  }
}
</style>
