<script setup>
import { ref, computed, inject, onMounted } from "vue";
import { HIGHLIGHT_COLORS, HIGHLIGHT_HEX } from "@/composables/useHighlights";
import { useTrendingHighlights } from "@/composables/useTrendingHighlights";
import { jumpToId } from "@/helper/readerJump";
import { dateTime as formatDate } from "@/utils/format";
import {
  EmptyState,
  LoadingState,
  Button,
} from "@/components/dashboard/shared";
import NotebookLectureNotes from "./NotebookLectureNotes.vue";

defineProps({
  moduleId: {
    type: String,
    default: null,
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
const activeView = ref("highlights"); // "highlights" | "notes" | "trending"

// Color filter state — null means "show all"
const selectedColor = ref(null);

function toggleColorFilter(color) {
  selectedColor.value = selectedColor.value === color ? null : color;
}

// Tag filter: tags are labels for grouping highlights, so the Notebook can
// show one group at a time (OPENBRAIN-103). null means every tag.
const selectedTag = ref(null);
const allTags = computed(() =>
  [...new Set((highlights?.value || []).flatMap((h) => h.tags || []))].sort()
);
function toggleTagFilter(tag) {
  selectedTag.value = selectedTag.value === tag ? null : tag;
}

// Filtered highlights based on the selected color and tag
const filteredHighlights = computed(() => {
  if (!highlights?.value) return [];
  return highlights.value.filter(
    (h) =>
      (!selectedColor.value || h.color === selectedColor.value) &&
      (!selectedTag.value || (h.tags || []).includes(selectedTag.value))
  );
});

// Notes UI state (migrated from NotesSidebar)
const isAddingNote = ref(false);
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

// === Notes handlers (migrated from NotesSidebar) ===
function startNewNote() {
  isAddingNote.value = true;
  newNoteContent.value = "";
}

function cancelNewNote() {
  isAddingNote.value = false;
  newNoteContent.value = "";
}

async function saveNewNote() {
  if (!newNoteContent.value.trim() || !createNote) return;
  try {
    await createNote({ content: newNoteContent.value.trim() });
    cancelNewNote();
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
</script>

<template>
  <div class="notebook-tab">
    <!-- Sub-navigation pills -->
    <div class="sub-nav">
      <button
        class="pill"
        :class="{ active: activeView === 'highlights' }"
        @click="activeView = 'highlights'"
      >
        Highlights
        <span v-if="highlights?.length" class="badge">{{
          highlights.length
        }}</span>
      </button>
      <button
        class="pill"
        :class="{ active: activeView === 'notes' }"
        @click="activeView = 'notes'"
      >
        Notes
        <span v-if="(notes?.length || 0) + lectureCount" class="badge">{{
          (notes?.length || 0) + lectureCount
        }}</span>
      </button>
      <button
        class="pill"
        :class="{ active: activeView === 'trending' }"
        @click="activeView = 'trending'"
      >
        Trending
      </button>
    </div>

    <!-- HIGHLIGHTS VIEW -->
    <div v-if="activeView === 'highlights'" class="view-content">
      <!-- Color filter dots -->
      <div v-if="highlights?.length" class="color-filter">
        <button
          class="color-dot-btn"
          :class="{ active: !selectedColor }"
          @click="selectedColor = null"
          title="All colors"
        >
          <span class="dot-all">All</span>
        </button>
        <button
          v-for="c in HIGHLIGHT_COLORS"
          :key="c.value"
          class="color-dot-btn"
          :class="{ active: selectedColor === c.value }"
          @click="toggleColorFilter(c.value)"
          :title="c.name"
        >
          <span
            class="color-dot"
            :style="{ backgroundColor: getColorBorder(c.value) }"
          ></span>
        </button>
      </div>

      <!-- Tag filter -->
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
        message="Try a different colour or tag"
      />
      <div v-else class="items-list">
        <div
          v-for="h in filteredHighlights"
          :key="h.id"
          class="highlight-item"
          @click="scrollToHighlightInText(h)"
        >
          <div
            class="color-border"
            :style="{ backgroundColor: getColorBorder(h.color) }"
          ></div>
          <div class="item-body">
            <p class="item-text">
              "{{
                h.selected_text?.length > 120
                  ? h.selected_text.slice(0, 120) + "..."
                  : h.selected_text
              }}"
            </p>
            <div v-if="h.tags?.length" class="tag-list">
              <button
                v-for="tag in h.tags"
                :key="tag"
                type="button"
                class="tag-chip"
                :title="`Show highlights tagged ${tag}`"
                @click.stop="toggleTagFilter(tag)"
              >
                {{ tag }}
              </button>
            </div>
            <span class="item-date">{{ formatDate(h.created_at) }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- NOTES VIEW -->
    <div v-if="activeView === 'notes'" class="view-content">
      <!-- Add note button -->
      <div class="add-note-section">
        <button @click="startNewNote" class="add-note-btn">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          Add Note
        </button>
      </div>

      <!-- New note editor -->
      <div v-if="isAddingNote" class="note-editor">
        <textarea
          v-model="newNoteContent"
          class="note-textarea"
          placeholder="Write your note..."
          rows="4"
          autofocus
        ></textarea>
        <div class="editor-actions">
          <Button variant="outline" size="sm" @click="cancelNewNote"
            >Cancel</Button
          >
          <Button
            variant="solid"
            size="sm"
            :disabled="!newNoteContent.trim()"
            @click="saveNewNote"
            >Save</Button
          >
        </div>
      </div>

      <!-- Notes list -->
      <div v-if="notes && notes.length > 0" class="items-list">
        <div v-for="note in notes" :key="note.id" class="note-card">
          <!-- Delete confirmation -->
          <div v-if="deleteConfirmId === note.id" class="delete-confirm">
            <p>Delete this note?</p>
            <div class="confirm-actions">
              <Button variant="outline" size="sm" @click="cancelDelete"
                >Cancel</Button
              >
              <Button variant="danger" size="sm" @click="executeDelete"
                >Delete</Button
              >
            </div>
          </div>

          <template v-else>
            <!-- Linked highlight preview -->
            <div v-if="note.highlight" class="highlight-preview">
              <div
                class="color-border-sm"
                :style="{
                  backgroundColor: getColorBorder(
                    note.highlight.color || 'yellow'
                  ),
                }"
              ></div>
              <span class="preview-text"
                >"{{ note.highlight.selected_text }}"</span
              >
            </div>

            <!-- Edit mode -->
            <div v-if="editingNoteId === note.id" class="note-editor inline">
              <textarea
                v-model="editNoteContent"
                class="note-textarea"
                rows="4"
              ></textarea>
              <div class="editor-actions">
                <Button variant="outline" size="sm" @click="cancelEditNote"
                  >Cancel</Button
                >
                <Button variant="solid" size="sm" @click="saveEditNote"
                  >Save</Button
                >
              </div>
            </div>

            <!-- View mode -->
            <template v-else>
              <p class="note-content">{{ note.content }}</p>
              <div class="note-footer">
                <span class="item-date">{{ formatDate(note.created_at) }}</span>
                <div class="note-actions">
                  <button @click="startEditNote(note)" class="action-btn">
                    Edit
                  </button>
                  <button
                    @click="confirmDeleteNote(note.id)"
                    class="action-btn danger"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </template>
          </template>
        </div>
      </div>

      <!-- Empty state -->
      <EmptyState
        v-if="!isAddingNote && (!notes || notes.length === 0) && !lectureCount"
        title="No notes yet"
        message='Select text and choose Note, or click "Add Note"'
      />

      <!-- The lecture-notes layer, a labelled set per lecture session. -->
      <NotebookLectureNotes
        :layers="lectureLayers"
        @open="(note) => lectureCtx?.open?.(note)"
      />
    </div>

    <!-- TRENDING VIEW -->
    <div v-if="activeView === 'trending'" class="view-content">
      <LoadingState v-if="trendingLoading" message="Loading trending…" />

      <EmptyState
        v-else-if="trending.length === 0"
        title="No trending highlights"
        message="Be the first to highlight something!"
      />

      <div v-else class="items-list">
        <div
          v-for="item in trending"
          :key="item.id"
          class="trending-item"
          @click="scrollToTrendingHighlight(item)"
        >
          <p class="item-text">"{{ truncateText(item.selected_text, 100) }}"</p>
          <div class="trending-meta">
            <span class="people-count">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
              </svg>
              {{ item.highlight_count }}
              {{ item.highlight_count === 1 ? "person" : "people" }}
            </span>
            <span class="time-ago">{{
              formatRelativeTime(item.last_highlighted_at)
            }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Notebook tab — matches prototype FloatingPanel notebook (tools.jsx):
   text sub-tabs with teal count badge, color-filter row, borderless highlight
   rows (3px color bar + italic-serif quote + mono date). Token-driven. */
.notebook-tab {
  display: flex;
  flex-direction: column;
  height: 100%;
  font-family: var(--font-body);
}

/* Sub-navigation — text tabs, not pills */
.sub-nav {
  display: flex;
  gap: 16px;
  padding: 12px 18px 0;
  border-bottom: 1px solid rgb(var(--color-line));
}

.pill {
  padding: 0 0 10px;
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: rgb(var(--color-mute));
  cursor: pointer;
  transition:
    color 0.12s ease,
    border-color 0.12s ease;
  display: flex;
  align-items: center;
  gap: 5px;
}

.pill:hover {
  color: rgb(var(--color-ink));
}

.pill.active {
  color: rgb(var(--color-ink));
  border-bottom-color: rgb(var(--color-ink));
}

.badge {
  font-family: var(--font-mono);
  font-size: 0.5625rem;
  background: rgb(var(--color-complete));
  color: #0a3d33;
  padding: 1px 6px;
  border-radius: var(--radius-control);
}

/* View content */
.view-content {
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 8px 18px;
}

.items-list {
  display: flex;
  flex-direction: column;
}

/* Color filter */
.color-filter {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 -18px 0;
  padding: 12px 18px;
  border-bottom: 1px solid rgb(var(--color-line));
}

.color-dot-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 1.5px solid transparent;
  background: none;
  border-radius: 50%;
  cursor: pointer;
  transition: border-color 0.12s ease;
  padding: 0;
}

.color-dot-btn:hover {
  border-color: rgb(var(--color-line));
}

.color-dot-btn.active {
  border-color: rgb(var(--color-ink));
}

.dot-all {
  font-family: var(--font-mono);
  font-size: var(--ui-size-10);
  color: rgb(var(--color-mute));
}

.color-dot-btn.active .dot-all {
  color: rgb(var(--color-ink));
}

.color-dot {
  width: 16px;
  height: 16px;
  border-radius: 50%;
}

/* Tag chips */
.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 0 0 6px;
}

.tag-filter {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
  margin: 0.75rem 0;
}
.tag-chip--filter {
  padding: 3px 8px;
  font-size: var(--ui-size-10);
}
.tag-chip.active {
  background: rgb(var(--color-accent));
  color: rgb(var(--color-paper));
}
.tag-chip {
  display: inline-block;
  border: 0;
  cursor: pointer;
  padding: 1px 8px;
  background: rgb(var(--color-accent) / 0.12);
  color: rgb(var(--color-accent));
  border-radius: var(--radius-control);
  font-family: var(--font-mono);
  font-size: 0.5625rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

/* Highlight rows — borderless, hairline-separated, color bar + serif quote */
.highlight-item {
  display: flex;
  gap: 12px;
  padding: 12px 0;
  border-bottom: 1px solid rgb(var(--color-line));
  cursor: pointer;
  transition: padding-left 0.12s ease;
}

.highlight-item:hover {
  padding-left: 4px;
}

.color-border {
  width: 3px;
  border-radius: var(--radius-control);
  flex-shrink: 0;
}

.color-border-sm {
  width: 3px;
  height: 100%;
  min-height: 16px;
  border-radius: var(--radius-control);
  flex-shrink: 0;
}

.item-body {
  flex: 1;
  min-width: 0;
}

.item-text {
  font-size: var(--ui-size-13);
  color: rgb(var(--color-ink));
  line-height: 1.5;
  margin: 0 0 6px 0;
  font-style: italic;
}

.item-date {
  font-family: var(--font-mono);
  font-size: 0.5625rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: rgb(var(--color-mute));
}

/* Notes */
.add-note-section {
  margin: 8px 0 12px;
}

.add-note-btn {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 10px;
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
  border: none;
  border-radius: var(--radius-control);
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  cursor: pointer;
  transition: background 0.12s ease;
}

.add-note-btn:hover {
  background: rgb(var(--color-ink) / 0.85);
}

.note-editor {
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  padding: 12px;
  margin-bottom: 12px;
}

.note-editor.inline {
  border: none;
  padding: 0;
  margin-top: 8px;
}

.note-textarea {
  width: 100%;
  padding: 10px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  font-family: var(--font-body);
  font-size: var(--ui-size-14);
  resize: none;
  transition: border-color 0.12s ease;
}

.note-textarea:focus {
  outline: none;
  border-color: rgb(var(--color-ink));
}

.editor-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 8px;
}

.note-card {
  padding: 14px 0;
  border-bottom: 1px solid rgb(var(--color-line));
}

.highlight-preview {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 6px 8px;
  background: rgb(var(--color-bg));
  border-radius: var(--radius-control);
  margin-bottom: 8px;
  font-size: var(--ui-size-13);
  color: rgb(var(--color-mute));
  font-style: italic;
}

.preview-text {
  line-height: 1.4;
}

.note-content {
  font-size: var(--ui-size-14);
  color: rgb(var(--color-ink));
  line-height: 1.55;
  margin: 0;
  white-space: pre-wrap;
}

.note-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 8px;
}

.note-actions {
  display: flex;
  gap: 6px;
  opacity: 0;
  transition: opacity 0.15s;
}

.note-card:hover .note-actions {
  opacity: 1;
}

.action-btn {
  background: none;
  border: none;
  font-family: var(--font-mono);
  font-size: 0.5625rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: rgb(var(--color-mute));
  cursor: pointer;
  padding: 3px 6px;
  border-radius: var(--radius-control);
  transition: color 0.12s ease;
}

.action-btn:hover {
  color: rgb(var(--color-ink));
}
.action-btn.danger:hover {
  color: rgb(var(--color-accent));
}

.delete-confirm {
  text-align: center;
  padding: 6px;
}

.delete-confirm p {
  margin: 0 0 8px 0;
  font-size: var(--ui-size-13);
  color: rgb(var(--color-ink));
}

.confirm-actions {
  display: flex;
  justify-content: center;
  gap: 6px;
}

/* Trending rows — same austere treatment, no yellow card */
.trending-item {
  padding: 12px 0;
  border-bottom: 1px solid rgb(var(--color-line));
  cursor: pointer;
  transition: padding-left 0.12s ease;
}

.trending-item:hover {
  padding-left: 4px;
}

.trending-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-family: var(--font-mono);
  font-size: 0.5625rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: rgb(var(--color-mute));
  margin-top: 6px;
}

.people-count {
  display: flex;
  align-items: center;
  gap: 4px;
  color: rgb(var(--color-accent));
}

.people-count svg {
  opacity: 0.8;
}

.time-ago {
  color: rgb(var(--color-mute));
}
</style>
