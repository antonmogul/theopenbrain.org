<script setup>
/*
 * Deck editor — /dashboard/decks/:slug (OPENBRAIN-129).
 *
 * A full page outside the dashboard shell, like the chapter block page:
 * the slide rail on the left, a live preview of the selected slide in the
 * middle, and the slide's form on the right (from 1024 to 1279px the rail
 * becomes a strip of thumbnails above the other two). Below 1024px there is
 * no editor, only Present draft, Share and the way back.
 *
 * useDeckEditor owns the deck: every edit goes into its undo history and
 * autosaves to the private working copy a second later. Publish copies the
 * working copy into the snapshot funders see. This view wires the parts
 * together and adds what is page-level: the header and its save state, the
 * dialogs, a local toast, the keyboard shortcuts (bound on the editor root,
 * never window) and saving before the route is left.
 */
import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  shallowRef,
  toRef,
  watch,
} from "vue";
import { matchedRouteKey, onBeforeRouteLeave, useRouter } from "vue-router";
import {
  BaseModal,
  Button,
  ConfirmDialog,
  ErrorState,
  LoadingState,
  StatusBadge,
} from "@/components/dashboard/shared";
import SlidePreview from "@/components/deck/SlidePreview.vue";
import DeckSlideRail from "@/components/deck/editor/DeckSlideRail.vue";
import DeckSlideForm from "@/components/deck/editor/DeckSlideForm.vue";
import AddSlideDialog from "@/components/deck/editor/AddSlideDialog.vue";
import AddFromChapterDialog from "@/components/deck/editor/AddFromChapterDialog.vue";
import DeckLecturesDialog from "@/components/deck/editor/DeckLecturesDialog.vue";
import DeckShareDialog from "@/components/deck/editor/DeckShareDialog.vue";
import DeckProblems from "@/components/deck/editor/DeckProblems.vue";
import { useDialogFocus } from "@/components/deck/editor/editorA11y.js";
import {
  DECK_CAN_UPLOAD,
  DECK_UPDATE_ENTRY,
} from "@/components/deck/editor/fieldPaths.js";
import { IconError, IconWarn } from "@/components/deck/editor/editorIcons.js";
import { askToConfirm } from "@/composables/useConfirm.js";
import { useDeckEditor } from "@/composables/useDeckEditor";
import {
  DECK_LOCKED_MESSAGE,
  deckHomeLabel,
  useDecks,
} from "@/composables/useDecks";
import { useAuth } from "@/composables/useAuth";
import { formatLectureDate } from "@/composables/useLectureSessions";
import { LAYOUT_SCHEMAS } from "@/data/decks/fields.js";
import { cloneEntry, fieldId } from "@/data/decks/validate.js";
import { slideSource, uploadedSlideEntry } from "@/data/decks/lecture.js";
import { uploadDeckImage } from "@/services/api/storage";
import { smartPunctuation } from "@/data/decks/text.js";

const props = defineProps({
  slug: { type: String, required: true },
});

const ed = useDeckEditor(toRef(props, "slug"));
const {
  status,
  loadError,
  deck,
  title,
  entries,
  selectedId,
  selected,
  selectedIndex,
  problems,
  problemsById,
  errorCount,
  warningCount,
  saveState,
  lastSavedAt,
  saveError,
  conflict,
  dirtySincePublish,
  canUndo,
  canRedo,
  lockedOn,
} = ed;
const decksApi = useDecks();
// Where the pinned deck shows: this site's /deck.
const deckHome = deckHomeLabel();
// An upload that finishes after its slide's form is gone (another slide is
// selected) still lands on the slide it was for.
provide(DECK_UPDATE_ENTRY, {
  updateEntry: ed.updateEntry,
  selectedId: () => ed.selectedId.value,
  entryOf: (id) => ed.entries.value.find((e) => e?.id === id) ?? null,
});

onMounted(() => ed.load());
// Duplicating a taught deck opens the copy on this same page.
watch(
  () => props.slug,
  () => ed.load()
);

// ── who is editing (OPENBRAIN-65) ────────────────────────────────────────
// A professor edits their own decks from the professor dashboard. Showing a
// deck at /deck and uploading images stay with creators.
const router = useRouter();
const auth = useAuth();
const isProfessor = computed(() => auth.userRole?.value === "professor");
const decksHome = computed(() =>
  isProfessor.value ? "/professor?section=lectures" : "/dashboard?section=decks"
);
const decksHomeLabel = computed(() =>
  isProfessor.value ? "Lectures" : "Decks"
);
const canUpload = computed(() => !isProfessor.value);
provide(DECK_CAN_UPLOAD, canUpload);

// ── the lock (OPENBRAIN-65) ──────────────────────────────────────────────
// From the day of its first lecture the deck is a record of what was
// taught: it opens read-only, and Duplicate makes a copy to change.
const locked = computed(() => Boolean(lockedOn.value));
const lockedDate = computed(() => formatLectureDate(lockedOn.value));
const duplicating = ref(false);
async function duplicateLocked() {
  if (duplicating.value || !deck.value) return;
  duplicating.value = true;
  try {
    const row = await decksApi.duplicateDeck(deck.value);
    if (!row?.slug) throw new Error("The deck couldn't be duplicated.");
    showToast(`“${title.value}” duplicated. This is the copy: a draft.`);
    await router?.push(`/dashboard/decks/${encodeURIComponent(row.slug)}`);
  } catch (err) {
    showToast(err?.message || "The deck couldn't be duplicated.", {
      error: true,
    });
  } finally {
    duplicating.value = false;
  }
}

// ── layout ───────────────────────────────────────────────────────────────
// The editor needs a laptop's width: below it, only presenting and sharing.
const EDITOR_MIN_PX = 1024;
const wideQuery =
  typeof window !== "undefined" && window.matchMedia
    ? window.matchMedia(`(min-width: ${EDITOR_MIN_PX}px)`)
    : null;
const wide = ref(wideQuery ? wideQuery.matches : true);
const onWideChange = (e) => (wide.value = e.matches);
wideQuery?.addEventListener?.("change", onWideChange);
onBeforeUnmount(() => wideQuery?.removeEventListener?.("change", onWideChange));

// ── header ───────────────────────────────────────────────────────────────
const ready = computed(() => status.value === "ready");
const isPublished = computed(() => deck.value?.status === "published");
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

const clock = (date) =>
  date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const saveLabel = computed(() => {
  switch (saveState.value) {
    case "pending":
    case "saving":
      return "Saving…";
    case "error":
    case "refused":
      return "Not saved";
    case "conflict":
      return "Not saved · changed elsewhere";
    default:
      return lastSavedAt.value ? `Saved ${clock(lastSavedAt.value)}` : "Saved";
  }
});
const canRetry = computed(
  () => saveState.value === "error" || saveState.value === "refused"
);

function onTitleInput(e) {
  ed.setTitle(e.target.value);
}
function onTitleBlur(e) {
  const next = smartPunctuation(e.target.value);
  if (next !== e.target.value) ed.setTitle(next);
}

const problemsLabel = computed(() => {
  if (!errorCount.value && !warningCount.value) return "No problems";
  return [
    errorCount.value && plural(errorCount.value, "error"),
    warningCount.value && plural(warningCount.value, "warning"),
  ]
    .filter(Boolean)
    .join(", ");
});

const publishLabel = computed(() =>
  isPublished.value ? "Publish changes" : "Publish"
);
// Why Publish is off, also read out with the button.
const publishBlocked = computed(() => {
  if (!ready.value) return "The deck is still loading.";
  if (locked.value) return DECK_LOCKED_MESSAGE;
  if (errorCount.value)
    return `Fix ${plural(errorCount.value, "problem")} to publish.`;
  if (isPublished.value && !dirtySincePublish.value)
    return "No changes since the deck was published.";
  return "";
});

// ── toast ────────────────────────────────────────────────────────────────
// One message at a time, with an optional action (Undo, Copy link). A
// shallowRef: an Undo action compares the deck's arrays by identity, which a
// deep reactive proxy would break.
const toast = shallowRef(null);
let toastTimer;
function showToast(message, { action = null, error = false } = {}) {
  clearTimeout(toastTimer);
  toast.value = { message, action, error };
  toastTimer = setTimeout(() => (toast.value = null), action ? 10000 : 6000);
}
// An Undo in a toast undoes the change the toast is about, and nothing
// else. Every edit replaces `entries` or `title` with a new value, so the
// action records the ones its change produced; once anything else changes
// the deck (an edit, an undo, a redo) the toast closes, because the undo
// stack's top is no longer its step. Call it right after the change.
function undoAction() {
  const at = { entries: entries.value, title: title.value };
  return { label: "Undo", at, run: () => ed.undo() };
}
const stillAt = (at) =>
  !at || (entries.value === at.entries && title.value === at.title);
watch([entries, title], () => {
  if (!stillAt(toast.value?.action?.at)) toast.value = null;
});
function runToastAction() {
  const action = toast.value?.action;
  toast.value = null;
  if (action && stillAt(action.at)) action.run();
}
onBeforeUnmount(() => clearTimeout(toastTimer));

async function copyText(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(done);
  } catch {
    showToast("The clipboard isn't available here. Copy it from the page.", {
      error: true,
    });
  }
}

// ── keyboard ─────────────────────────────────────────────────────────────
// On the editor root, so nothing reaches DeckStage-style window bindings.
// Undo and redo leave text fields alone: they keep their native undo.
const EDITABLE = "input, textarea, select, [contenteditable]";
function onKeydown(e) {
  const mod = e.metaKey || e.ctrlKey;
  if (!mod || e.altKey || !ready.value) return;
  const key = String(e.key || "").toLowerCase();
  if (key === "s") {
    e.preventDefault();
    ed.flush();
    return;
  }
  const inField = e.target instanceof Element && e.target.closest(EDITABLE);
  if (inField) return;
  if (key === "z" && !e.shiftKey) {
    e.preventDefault();
    ed.undo();
  } else if ((key === "z" && e.shiftKey) || (key === "y" && e.ctrlKey)) {
    e.preventDefault();
    ed.redo();
  }
}

// ── slides ───────────────────────────────────────────────────────────────
const selectedProblems = computed(() =>
  problems.value.filter((p) => p.slideId && p.slideId === selectedId.value)
);
const previewLabel = computed(() =>
  selected.value
    ? `Preview of slide ${selectedIndex.value + 1}: ${selected.value.label || "Untitled"}`
    : ""
);
const previewPane = ref(null);
// The other slides' ids, by position (a deck saved with a duplicate still
// lists the copy), so the form can refuse an id that is taken.
const takenIds = computed(() =>
  entries.value
    .filter((_, i) => i !== selectedIndex.value)
    .map((e) => e?.id)
    .filter(Boolean)
);

function onOverflow(overflowing) {
  if (selectedId.value) ed.setOverflow(selectedId.value, overflowing);
}

function onRemove(id) {
  if (ed.remove(id)) showToast("Slide deleted.", { action: undoAction() });
}

// Focus a field of the selected slide once its form has rendered. A field
// can be out of sight: inside the closed Advanced section, or a list item
// card that was collapsed. Those open first (the `deck-reveal` event asks
// each list card around the field to expand). Returns whether something
// took focus.
async function focusField(slideId, path) {
  await nextTick();
  const id = fieldId(slideId, path);
  let el = document.getElementById(id);
  if (!el) return false;
  for (
    let d = el.closest("details");
    d;
    d = d.parentElement?.closest("details")
  )
    d.setAttribute("open", "");
  el.dispatchEvent(new CustomEvent("deck-reveal", { bubbles: true }));
  await nextTick();
  el = document.getElementById(id) ?? el;
  el.focus();
  el.scrollIntoView?.({ block: "nearest" });
  return document.activeElement === el || el.contains(document.activeElement);
}

// ── add slide ────────────────────────────────────────────────────────────
const addOpen = ref(false);
const addAfter = ref(null);
function openAdd(afterId) {
  addAfter.value = afterId ?? selectedId.value ?? null;
  addOpen.value = true;
}
// The new slide's title field, or (the role layout has no title) its first
// text field.
function firstTextPath(layout) {
  const fields = LAYOUT_SCHEMAS[layout]?.fields || {};
  if (fields.title) return "props.title";
  const key = Object.keys(fields).find((k) =>
    ["text", "longtext"].includes(fields[k].type)
  );
  return key ? `props.${key}` : "label";
}
async function onPick(entry) {
  const ids = entries.value.map((e) => e.id);
  const id = ed.insert(cloneEntry(entry, ids), { after: addAfter.value });
  addOpen.value = false;
  const layout = entries.value.find((e) => e.id === id)?.layout;
  if (!(await focusField(id, firstTextPath(layout))))
    await focusField(id, "label");
}

// ── add from chapter, lectures (OPENBRAIN-58) ────────────────────────────
// Slides made from the book go in after the selected slide, as one undo
// step. Each keeps its paragraph in `source`, shown above the form.
const chapterOpen = ref(false);
const existingIds = computed(() =>
  entries.value.map((e) => e?.id).filter(Boolean)
);
function onAddFromChapter(list) {
  const added = ed.insertMany(list, { after: selectedId.value });
  chapterOpen.value = false;
  if (added.length)
    showToast(`${plural(added.length, "slide")} added from the chapter.`, {
      action: undoAction(),
    });
}
// "Upload slides" (OPENBRAIN-61, the minimum): each picture becomes a slide
// that shows it whole, after the selected slide, in the order chosen. A
// file that can't be uploaded is named and the rest still go in.
const uploadingSlides = ref(false);
async function onUploadSlides(files) {
  if (uploadingSlides.value || !deck.value?.id) return;
  uploadingSlides.value = true;
  const made = [];
  const failed = [];
  const taken = [...existingIds.value];
  try {
    for (const file of files) {
      try {
        const { src } = await uploadDeckImage(file, { deckId: deck.value.id });
        const entry = uploadedSlideEntry({
          src,
          name: file.name,
          existingIds: taken,
        });
        taken.push(entry.id);
        made.push(entry);
      } catch (err) {
        failed.push(`${file.name}: ${err?.message || "couldn't be uploaded"}`);
      }
    }
  } finally {
    uploadingSlides.value = false;
  }
  const added = made.length
    ? ed.insertMany(made, { after: selectedId.value })
    : [];
  if (failed.length)
    showToast(
      `${added.length ? `${plural(added.length, "slide")} added. ` : ""}Not uploaded: ${failed.join("; ")}`,
      { error: true }
    );
  else if (added.length)
    showToast(`${plural(added.length, "slide")} added from your pictures.`, {
      action: undoAction(),
    });
}
const selectedSource = computed(() => slideSource(selected.value));
const lecturesOpen = ref(false);
async function openLectures() {
  // A lecture shows the published slides: have the latest edits saved, so
  // the dialog's "unpublished changes" note is about what is on this page.
  await ed.flush();
  lecturesOpen.value = true;
}
// A lecture dated today (or one deleted) changes whether the deck is locked.
function closeLectures() {
  lecturesOpen.value = false;
  ed.checkLock();
}

// ── problems ─────────────────────────────────────────────────────────────
const problemsOpen = ref(false);
async function onJump({ slideId, path }) {
  if (slideId) ed.select(slideId);
  if (slideId && path && (await focusField(slideId, path))) return;
  // A problem about the whole slide (text running off it) or the deck: the
  // preview, where it shows.
  await nextTick();
  previewPane.value?.focus();
}
function onRenumber() {
  if (ed.renumber())
    showToast("Eyebrows renumbered.", { action: undoAction() });
  else showToast("Eyebrows already match their slides.");
}

// ── present draft ────────────────────────────────────────────────────────
// Saved first, so the new tab shows what is here. The tab opens at once
// (a popup blocker allows it during the click) and navigates when the save
// is done.
const visiblePosition = computed(() => {
  const i = Math.max(selectedIndex.value, 0);
  const before = entries.value
    .slice(0, i)
    .filter((e) => e.hidden !== true).length;
  return before + 1;
});
const presentUrl = computed(
  () =>
    `/dashboard/decks/${encodeURIComponent(props.slug)}/present${
      visiblePosition.value > 1 ? `#${visiblePosition.value}` : ""
    }`
);
async function presentDraft() {
  const tab = window.open("about:blank", "_blank");
  const saved = await ed.flush();
  if (!saved)
    showToast(
      "The latest changes aren't saved: the draft shows the last save.",
      {
        error: true,
      }
    );
  if (tab) {
    tab.opener = null;
    tab.location.href = presentUrl.value;
  } else window.open(presentUrl.value, "_blank", "noopener");
}

// ── publish ──────────────────────────────────────────────────────────────
const publishAsk = ref(false);
const publishing = ref(false);
const visibleCount = computed(
  () => entries.value.filter((e) => e.hidden !== true).length
);
async function askPublish() {
  if (publishBlocked.value) return;
  if (!(await ed.flush())) {
    if (saveState.value !== "conflict")
      showToast(saveError.value || "Save the deck before publishing.", {
        error: true,
      });
    return;
  }
  publishAsk.value = true;
}
async function confirmPublish() {
  const first = !deck.value?.published_at;
  publishing.value = true;
  try {
    const meta = await ed.publish();
    publishAsk.value = false;
    // null: another save got there first; the conflict dialog takes over.
    if (!meta) return;
    showToast("Published.", {
      action: {
        label: "Copy link",
        run: () => copyText(decksApi.shareUrl(deck.value), "Link copied."),
      },
    });
    if (first) shareOpen.value = true;
  } catch (err) {
    publishAsk.value = false;
    showToast(err?.message || "The deck couldn't be published.", {
      error: true,
    });
  } finally {
    publishing.value = false;
  }
}

// ── share ────────────────────────────────────────────────────────────────
const shareOpen = ref(false);
const shareBusy = ref(false);
const shareError = ref("");
async function shareWrite(run, done) {
  shareBusy.value = true;
  shareError.value = "";
  try {
    await run();
    if (done) showToast(done);
  } catch (err) {
    shareError.value = err?.message || "That didn't work.";
  } finally {
    shareBusy.value = false;
  }
}
// Each share write merges only the columns it changes. The row it gets back
// also carries `version`, read whenever the write ran: merging that could
// put the editor's version behind its own save that landed meanwhile (a
// false conflict), or ahead past another tab's save (an overwrite with no
// conflict). The version only ever comes from this editor's own saves.
const onRotate = () =>
  shareWrite(async () => {
    const row = await decksApi.rotateLink(deck.value);
    if (row?.share_token) ed.applyMeta({ share_token: row.share_token });
  }, "New link made. The old one no longer works.");
const onUnpublish = () =>
  shareWrite(async () => {
    const row = await decksApi.unpublishDeck(deck.value);
    // No row back: the database refused, so nothing changed.
    if (row) ed.applyMeta({ status: row.status, pinned: row.pinned });
  }, "Unpublished. The link stops working until you publish again.");
// Off unpins this deck's own row: never whichever deck /deck shows now.
const onPin = (on) =>
  shareWrite(
    async () => {
      const row = await decksApi.setPinned(deck.value, on);
      ed.applyMeta({ pinned: on ? true : Boolean(row?.pinned) });
    },
    on
      ? `Shown at ${deckHome}.`
      : "No longer shown at /deck: it shows the bundled October copy."
  );
function openShare() {
  shareError.value = "";
  shareOpen.value = true;
}

// ── more menu ────────────────────────────────────────────────────────────
const moreOpen = ref(false);
const moreButton = ref(null);
const moreMenu = ref(null);
function toggleMore() {
  moreOpen.value = !moreOpen.value;
  if (moreOpen.value)
    nextTick(() => moreMenu.value?.querySelector("button")?.focus());
}
const moreButtonEl = () => moreButton.value?.$el ?? moreButton.value;
function closeMore({ refocus = false } = {}) {
  moreOpen.value = false;
  if (refocus) nextTick(() => moreButtonEl()?.focus());
}
function moreAction(fn) {
  closeMore({ refocus: true });
  fn();
}
function onMoreKeydown(e) {
  if (e.key !== "Escape") return;
  e.stopPropagation();
  closeMore({ refocus: true });
}
function onDocumentPointer(e) {
  if (!e.target.closest?.(".de-more")) closeMore();
}
watch(moreOpen, (open) => {
  if (open) document.addEventListener("pointerdown", onDocumentPointer);
  else document.removeEventListener("pointerdown", onDocumentPointer);
});
onBeforeUnmount(() =>
  document.removeEventListener("pointerdown", onDocumentPointer)
);

const canDiscard = computed(
  () => isPublished.value && dirtySincePublish.value && !locked.value
);
const discardAsk = ref(false);
const discarding = ref(false);
async function confirmDiscard() {
  discarding.value = true;
  try {
    const done = await ed.discardUnpublished();
    discardAsk.value = false;
    if (done)
      showToast("Unpublished changes discarded.", { action: undoAction() });
  } catch (err) {
    discardAsk.value = false;
    showToast(err?.message || "The changes couldn't be discarded.", {
      error: true,
    });
  } finally {
    discarding.value = false;
  }
}

const copyJson = () =>
  copyText(JSON.stringify(entries.value, null, 2), "Deck JSON copied.");

// ── conflict ─────────────────────────────────────────────────────────────
// Its own dialog rather than a ConfirmDialog: Escape or the close button
// must not pick an answer. Closing it leaves the deck unsaved, with
// "Resolve" in the header to come back.
const conflictOpen = ref(false);
const conflictText = ref(null);
const resolving = ref(false);
watch(saveState, (s) => {
  if (s === "conflict") conflictOpen.value = true;
});
const conflictTime = computed(() => {
  const at = conflict.value?.updatedAt;
  if (!at) return "a moment ago";
  const date = new Date(at);
  return date.toDateString() === new Date().toDateString()
    ? clock(date)
    : date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
});
async function resolve(choice) {
  resolving.value = true;
  try {
    const ok = await ed.resolveConflict(choice);
    conflictOpen.value = false;
    // Undo after "Load theirs" brings this tab's version back (and saves it
    // over theirs).
    if (ok && choice === "theirs")
      showToast(
        "Loaded the latest version.",
        ed.canUndo.value ? { action: undoAction() } : {}
      );
    else if (ok) showToast("Saved your version over theirs.");
  } finally {
    resolving.value = false;
  }
}
// The dialog opens by itself, from an autosave, while the creator may still
// be typing, and both answers drop someone's work: focus goes to its text,
// so a stray Space or Enter answers nothing. Tab reaches both buttons.
useDialogFocus(
  () => conflictOpen.value,
  () => conflictText.value
);

// ── leaving ──────────────────────────────────────────────────────────────
// Save on the way out; if that fails, ask. useDeckEditor already saves when
// the tab is hidden and asks before the page unloads. The guard needs the
// page to be a route (a story renders it without a router view).
if (inject(matchedRouteKey, null)?.value)
  onBeforeRouteLeave(
    async () =>
      (await ed.flush()) ||
      askToConfirm({
        title: "Leave without saving?",
        message:
          "Your latest changes didn't save. If you leave now they are lost.",
        confirmLabel: "Leave without saving",
        cancelLabel: "Stay",
      })
  );
</script>

<template>
  <div class="de" @keydown="onKeydown">
    <header class="de-top">
      <router-link :to="decksHome" class="de-back"
        >← {{ decksHomeLabel }}</router-link
      >

      <template v-if="ready">
        <template v-if="wide">
          <h1 class="sr-only">Edit deck: {{ title }}</h1>
          <input
            class="de-title"
            type="text"
            :value="title"
            maxlength="200"
            aria-label="Deck title"
            :readonly="locked"
            @input="onTitleInput"
            @blur="onTitleBlur"
          />
        </template>
        <h1 v-else class="de-title-text">{{ title }}</h1>
        <StatusBadge :status="deck?.status || 'draft'" />

        <span v-if="locked" class="de-save">
          <span class="de-save-state">Read-only</span>
        </span>
        <span v-else class="de-save">
          <span class="de-save-state" role="status" aria-live="polite">{{
            saveLabel
          }}</span>
          <button
            v-if="canRetry"
            type="button"
            class="de-link"
            @click="ed.retry()"
          >
            Retry
          </button>
          <button
            v-else-if="saveState === 'conflict' && !conflictOpen"
            type="button"
            class="de-link"
            @click="conflictOpen = true"
          >
            Resolve
          </button>
        </span>

        <span class="de-spacer" />

        <template v-if="wide && !locked">
          <Button
            variant="ghost"
            size="sm"
            :disabled="!canUndo"
            title="Undo (Ctrl/⌘ Z)"
            @click="ed.undo()"
            >Undo</Button
          >
          <Button
            variant="ghost"
            size="sm"
            :disabled="!canRedo"
            title="Redo (Shift Ctrl/⌘ Z)"
            @click="ed.redo()"
            >Redo</Button
          >
          <Button
            variant="outline"
            size="sm"
            class="de-problems"
            @click="problemsOpen = true"
          >
            Problems<span class="sr-only">: {{ problemsLabel }}</span>
            <span v-if="errorCount" class="de-count is-error" aria-hidden="true"
              ><IconError />{{ errorCount }}</span
            >
            <span
              v-if="warningCount"
              class="de-count is-warn"
              aria-hidden="true"
              ><IconWarn />{{ warningCount }}</span
            >
            <span
              v-if="!errorCount && !warningCount"
              class="de-count"
              aria-hidden="true"
              >0</span
            >
          </Button>
        </template>

        <template v-if="wide">
          <Button variant="outline" size="sm" @click="presentDraft"
            >Present draft</Button
          >
          <Button variant="outline" size="sm" @click="openShare">Share</Button>
          <!-- The title is on a wrapper: a disabled Button takes no pointer
               events, so a title on it would never show. -->
          <!-- A taught deck has no Publish: the banner says what to do. -->
          <span
            v-if="!locked"
            class="de-publish"
            :title="publishBlocked || undefined"
          >
            <Button
              variant="solid"
              size="sm"
              :disabled="!!publishBlocked"
              aria-describedby="de-publish-why"
              @click="askPublish"
              >{{ publishLabel }}</Button
            >
          </span>
          <span v-if="!locked" id="de-publish-why" class="sr-only">{{
            publishBlocked
          }}</span>

          <div class="de-more">
            <Button
              ref="moreButton"
              variant="outline"
              size="sm"
              class="de-morebtn"
              aria-label="More deck actions"
              :aria-expanded="moreOpen ? 'true' : 'false'"
              aria-controls="de-more-menu"
              @click="toggleMore"
              >More</Button
            >
            <ul
              v-if="moreOpen"
              id="de-more-menu"
              ref="moreMenu"
              class="de-menu"
              @keydown="onMoreKeydown"
            >
              <!-- Dated links to the published deck, for students
                   (OPENBRAIN-58). Here, not in the row of buttons: one more
                   there wraps the header on a laptop. -->
              <li>
                <button
                  type="button"
                  data-testid="de-lectures"
                  @click="moreAction(openLectures)"
                >
                  Lectures
                </button>
              </li>
              <li v-if="canDiscard">
                <button
                  type="button"
                  @click="moreAction(() => (discardAsk = true))"
                >
                  Discard unpublished changes
                </button>
              </li>
              <li v-if="!locked">
                <button type="button" @click="moreAction(onRenumber)">
                  Renumber eyebrows
                </button>
              </li>
              <li>
                <button type="button" @click="moreAction(copyJson)">
                  Copy deck JSON
                </button>
              </li>
            </ul>
          </div>
        </template>
      </template>
    </header>

    <!-- A deck that has been taught is a record: read-only, with the way to
         change it (OPENBRAIN-65). -->
    <p
      v-if="ready && locked"
      class="de-banner is-locked"
      role="status"
      data-testid="de-locked"
    >
      <span
        >Taught on {{ lockedDate }}. Duplicate to make changes.
        <span class="de-banner-more"
          >Its lectures show these slides, so they stay as they were
          taught.</span
        ></span
      >
      <Button
        variant="solid"
        size="sm"
        :loading="duplicating"
        data-testid="de-duplicate-locked"
        @click="duplicateLocked"
        >Duplicate</Button
      >
    </p>
    <p
      v-else-if="ready && saveState === 'refused'"
      class="de-banner is-error"
      role="alert"
    >
      {{ saveError }}
      <button type="button" class="de-link" @click="ed.retry()">
        Try again
      </button>
    </p>
    <p
      v-else-if="ready && saveState === 'error' && saveError"
      class="de-banner"
      role="alert"
    >
      {{ saveError }} Your changes are kept on this page.
      <button type="button" class="de-link" @click="ed.retry()">Retry</button>
    </p>

    <main class="de-main">
      <!-- States before there is a deck to edit. -->
      <LoadingState v-if="status === 'loading'" message="Loading deck…" />
      <ErrorState
        v-else-if="status === 'not-found'"
        :title="`No deck called “${slug}”`"
        message="It may have been deleted, or the link has a typo."
      >
        <template #action>
          <router-link :to="decksHome" class="de-back"
            >← Back to {{ decksHomeLabel }}</router-link
          >
        </template>
      </ErrorState>
      <ErrorState
        v-else-if="status === 'missing-table'"
        title="Decks need a database update"
        :show-retry="false"
      >
        <template #action>
          <p class="de-hint">
            Run <code>supabase db push</code> for
            <code>20261007010000_decks.sql</code>.
          </p>
        </template>
      </ErrorState>
      <ErrorState
        v-else-if="status === 'error'"
        title="The deck couldn't load"
        :message="loadError || 'Check your connection and try again.'"
        @retry="ed.load()"
      />

      <!-- Narrow screens: no editor. -->
      <div v-else-if="!wide" class="de-narrow">
        <h2>Open this on a laptop to edit decks</h2>
        <p>
          The editor needs a window at least {{ EDITOR_MIN_PX }} pixels wide.
          From here you can add slides from a chapter, present the draft, share
          the published deck or make a lecture link.
        </p>
        <div class="de-narrow-actions">
          <Button variant="solid" size="sm" @click="presentDraft"
            >Present draft</Button
          >
          <Button
            v-if="!locked"
            variant="outline"
            size="sm"
            data-testid="de-from-chapter-narrow"
            @click="chapterOpen = true"
            >Add from chapter</Button
          >
          <Button variant="outline" size="sm" @click="openShare">Share</Button>
          <Button variant="outline" size="sm" @click="openLectures"
            >Lectures</Button
          >
          <router-link :to="decksHome" class="de-back"
            >← {{ decksHomeLabel }}</router-link
          >
        </div>
      </div>

      <!-- The editor. -->
      <div v-else class="de-body">
        <div class="de-rail">
          <DeckSlideRail
            :entries="entries"
            :selected-id="selectedId"
            :problems-by-id="problemsById"
            @select="ed.select"
            @move="ed.move"
            @move-to="ed.moveTo"
            @duplicate="ed.duplicate"
            @remove="onRemove"
            @toggle-hidden="ed.toggleHidden"
            @add="openAdd"
            :read-only="locked"
            :can-upload="canUpload"
            :uploading="uploadingSlides"
            @from-chapter="chapterOpen = true"
            @upload="onUploadSlides"
          />
        </div>

        <section
          ref="previewPane"
          class="de-preview"
          aria-label="Slide preview"
          tabindex="-1"
        >
          <SlidePreview
            v-if="selected"
            :entry="selected"
            :debounce="100"
            :label="previewLabel"
            @overflow="onOverflow"
          />
          <div v-else class="de-empty">
            <p>No slides yet.</p>
            <Button
              v-if="!locked"
              variant="solid"
              size="sm"
              @click="openAdd(null)"
              >Add a slide</Button
            >
          </div>
        </section>

        <section class="de-form" aria-label="Slide settings and content">
          <p v-if="selectedSource" class="de-source" data-testid="de-source">
            <span class="de-source-label">From the book</span>
            {{ selectedSource.moduleTitle || selectedSource.moduleSlug
            }}<template v-if="selectedSource.sectionTitle">
              · {{ selectedSource.sectionTitle }}</template
            >. Students' notes on this slide are filed
            {{
              selectedSource.paragraphId
                ? "at its paragraph in the chapter"
                : "under this section in the chapter"
            }}.
          </p>
          <!-- A disabled fieldset turns off every control in the form at
               once; the composable refuses edits to a locked deck as well. -->
          <fieldset class="de-fieldset" :disabled="locked || null">
            <legend class="sr-only">
              {{ locked ? "Slide settings (read-only)" : "Slide settings" }}
            </legend>
            <DeckSlideForm
              v-if="selected"
              :entry="selected"
              :problems="selectedProblems"
              :position="selectedIndex + 1"
              :total="entries.length"
              :deck-id="deck?.id || ''"
              :taken-ids="takenIds"
              @update="ed.update"
              @change-layout="(layout) => ed.changeLayout(selectedId, layout)"
            />
          </fieldset>
        </section>
      </div>
    </main>

    <!-- Dialogs -->
    <AddSlideDialog :open="addOpen" @pick="onPick" @close="addOpen = false" />

    <AddFromChapterDialog
      :open="chapterOpen"
      :existing-ids="existingIds"
      @add="onAddFromChapter"
      @close="chapterOpen = false"
    />

    <DeckLecturesDialog
      v-if="deck"
      :open="lecturesOpen"
      :deck="deck"
      :locked-on="lockedOn"
      @close="closeLectures"
      @copy="showToast('Lecture link copied.')"
      @copy-failed="
        showToast(
          'The clipboard isn\'t available here. The link is selected: copy it by hand.',
          { error: true }
        )
      "
    />

    <DeckProblems
      :open="problemsOpen"
      :problems="problems"
      :entries="entries"
      @jump="onJump"
      @renumber="onRenumber"
      @close="problemsOpen = false"
    />

    <DeckShareDialog
      v-if="deck"
      :open="shareOpen"
      :deck="deck"
      :busy="shareBusy"
      :error="shareError"
      :can-pin="!isProfessor"
      @close="shareOpen = false"
      @copy="showToast('Link copied.')"
      @copy-failed="
        showToast(
          'The clipboard isn\'t available here. The link is selected: copy it by hand.',
          { error: true }
        )
      "
      @rotate="onRotate"
      @unpublish="onUnpublish"
      @pin="onPin"
    />

    <ConfirmDialog
      v-model="publishAsk"
      :title="isPublished ? 'Publish these changes?' : 'Publish this deck?'"
      :confirm-label="publishLabel"
      variant="info"
      :loading="publishing"
      @confirm="confirmPublish"
    >
      Publish {{ plural(visibleCount, "slide") }}? Anyone with the share
      link<template v-if="deck?.pinned"> and {{ deckHome }}</template> will see
      this version. Later edits stay private until you publish again. Speaker
      notes are only shown to signed-in creators.
    </ConfirmDialog>

    <ConfirmDialog
      v-model="discardAsk"
      title="Discard unpublished changes?"
      confirm-label="Discard changes"
      variant="warn"
      :loading="discarding"
      @confirm="confirmDiscard"
    >
      The working copy goes back to the version funders see now. You can undo
      this from the message that follows.
    </ConfirmDialog>

    <BaseModal
      :model-value="conflictOpen"
      title="This deck changed elsewhere"
      size="sm"
      :close-on-backdrop="false"
      @close="conflictOpen = false"
    >
      <p ref="conflictText" class="de-dialog-text" tabindex="-1">
        This deck changed in another tab or by another creator at
        {{ conflictTime }}. Load theirs to drop your unsaved edits (Undo brings
        them back), or keep yours to save them over it.
      </p>
      <template #footer>
        <Button
          variant="outline"
          size="sm"
          :loading="resolving"
          @click="resolve('theirs')"
          >Load theirs</Button
        >
        <Button
          variant="solid"
          size="sm"
          :loading="resolving"
          @click="resolve('mine')"
          >Keep mine</Button
        >
      </template>
    </BaseModal>

    <!-- The toast: read out through a live region that is always there;
         its buttons stay reachable in the visible toast. -->
    <p class="sr-only" role="status" aria-live="polite">
      {{ toast?.message || "" }}
    </p>
    <div v-if="toast" class="de-toast" :class="{ 'is-error': toast.error }">
      <IconError v-if="toast.error" class="de-toast-icon" />
      <span aria-hidden="true">{{ toast.message }}</span>
      <button
        v-if="toast.action"
        type="button"
        class="de-toast-action"
        @click="runToastAction"
      >
        {{ toast.action.label }}
      </button>
      <button
        type="button"
        class="de-toast-close"
        aria-label="Dismiss"
        @click="toast = null"
      >
        &times;
      </button>
    </div>
  </div>
</template>

<style scoped>
.de {
  display: flex;
  flex-direction: column;
  height: 100vh;
  min-height: 0;
  background: rgb(var(--color-bg));
  color: rgb(var(--color-ink));
  font-family: var(--font-ui);
}

/* ── header ─────────────────────────────────────────────────────────────── */
.de-top {
  position: relative;
  z-index: 20;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  padding: 10px clamp(16px, 2vw, 24px);
  background: rgb(var(--color-paper));
  border-bottom: 1px solid rgb(var(--color-line));
}
.de-back {
  padding: 6px 10px;
  border-radius: var(--radius-control);
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--color-ink));
  text-decoration: none;
  white-space: nowrap;
}
.de-back:hover,
.de-back:focus-visible {
  background: rgb(var(--color-line));
}
.de-title {
  flex: 0 1 22rem;
  min-width: 10rem;
  padding: 6px 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  background: transparent;
  color: rgb(var(--color-ink));
  font-family: var(--font-ui);
  font-size: var(--ui-size-16);
  font-weight: 600;
}
.de-title:hover {
  border-color: rgb(var(--color-line));
}
.de-title:focus {
  outline: none;
  border-color: rgb(var(--color-ink));
  background: rgb(var(--color-bg));
}
.de-title-text {
  margin: 0;
  /* The global h1 rule adds 16px below, which knocks it off the header line. */
  padding: 0;
  min-width: 0;
  font-size: var(--ui-size-16);
  font-weight: 600;
  overflow-wrap: anywhere;
}
.de-save {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.de-save-state {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
  white-space: nowrap;
}
/* Where a slide made from the book came from (OPENBRAIN-58). */
.de-source {
  margin: 0 0 16px;
  padding: 8px 10px;
  border-left: 3px solid rgb(var(--color-complete));
  background: rgb(var(--color-complete) / 0.08);
  font-size: var(--ui-size-13);
  line-height: 1.45;
  color: rgb(var(--color-ink));
}
.de-source-label {
  display: block;
  font-family: var(--font-mono);
  font-size: var(--ui-size-10);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: rgb(var(--color-mute));
}
.de-spacer {
  flex: 1;
}
/* Small text: ink, not the accent, which is under 4.5:1 on paper for every
   accent in one theme or the other. The underline marks it as an action. */
.de-link {
  padding: 0;
  border: 0;
  background: none;
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--color-ink));
  text-decoration: underline;
  text-decoration-color: rgb(var(--color-accent));
  text-decoration-thickness: 2px;
  text-underline-offset: 3px;
  cursor: pointer;
}
.de-publish {
  display: inline-flex;
}
.de-publish[title] {
  cursor: not-allowed;
}
.de-count {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 5px;
  border: 1px solid currentColor;
  border-radius: var(--radius-control);
  font-size: var(--ui-size-10);
  color: rgb(var(--color-mute));
}
.de-count :deep(svg) {
  width: 11px;
  height: 11px;
}
.de-count.is-error {
  color: rgb(var(--color-ink));
  border-color: rgb(var(--color-accent));
}
.de-count.is-error :deep(svg) {
  color: rgb(var(--color-accent));
}
.de-count.is-warn {
  color: rgb(var(--color-ink));
  border-color: rgb(var(--color-warn));
  background: rgb(var(--color-warn) / 0.16);
}
/* An outline Button fills with ink on hover: the counts take its paper
   colour rather than going ink on ink. */
.de-problems:hover .de-count,
.de-problems:hover .de-count :deep(svg) {
  color: inherit;
  border-color: currentColor;
  background: transparent;
}
.de-more {
  position: relative;
}
.de-menu {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 30;
  display: grid;
  min-width: 240px;
  margin: 0;
  padding: 4px;
  list-style: none;
  border: 1px solid rgb(var(--color-line));
  background: rgb(var(--color-paper));
  box-shadow: 0 8px 24px rgb(var(--color-ink) / 0.12);
}
.de-menu button {
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: var(--radius-control);
  background: none;
  color: rgb(var(--color-ink));
  font-family: var(--font-ui);
  font-size: var(--ui-size-14);
  text-align: left;
  cursor: pointer;
}
.de-menu button:hover {
  background: rgb(var(--color-ink) / 0.06);
}
.de-back:focus-visible,
.de-link:focus-visible,
.de-problems:focus-visible,
.de-morebtn:focus-visible,
.de-publish :deep(.btn:focus-visible),
.de-menu button:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 2px;
}
/* The toast is always ink: its ring is the toast's own text colour, which
   shows whatever the theme and accent. */
.de-toast button:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}

.de-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin: 0;
  padding: 10px clamp(16px, 2vw, 24px);
  border-bottom: 1px solid rgb(var(--color-warn));
  background: rgb(var(--color-warn) / 0.16);
  font-size: var(--ui-size-14);
}
.de-banner.is-locked {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  font-weight: 500;
}
.de-banner-more {
  font-weight: 400;
  color: rgb(var(--color-mute));
}
.de-fieldset {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.de-fieldset:disabled {
  opacity: 0.7;
}
.de-banner.is-error {
  border-bottom-color: rgb(var(--color-accent));
  background: rgb(var(--color-accent) / 0.08);
}
.de-hint {
  margin: 0;
  font-size: var(--ui-size-14);
  color: rgb(var(--color-mute));
}
.de-hint code {
  font-family: var(--font-mono);
  font-size: var(--ui-size-13);
  color: rgb(var(--color-ink));
}

/* ── body: rail · preview · form ───────────────────────────────────────── */
/* Every scrolling pane is also a containing block. The forms are full of
   .sr-only text and a .sr-only file input (position: absolute); with no
   positioned ancestor inside the pane they sit at their unscrolled place,
   stretch the page far below the editor, and a wheel past the end of the
   form, or focus on such an input, scrolled the whole editor off screen. */
.de-main,
.de-rail,
.de-preview,
.de-form {
  position: relative;
}
.de-main {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
}
.de-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr) 420px;
  grid-template-areas: "rail preview form";
}
.de-rail {
  grid-area: rail;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 12px 24px;
  border-right: 1px solid rgb(var(--color-line));
  background: rgb(var(--color-paper));
}
.de-preview {
  grid-area: preview;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  padding: 24px clamp(16px, 2vw, 32px);
}
.de-preview:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: -2px;
}
.de-form {
  grid-area: form;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 20px 48px;
  border-left: 1px solid rgb(var(--color-line));
  background: rgb(var(--color-paper));
}
.de-empty {
  display: grid;
  justify-items: center;
  gap: 12px;
  padding: 64px 16px;
  color: rgb(var(--color-mute));
  font-size: var(--ui-size-14);
}
.de-empty p {
  margin: 0;
}

/* 1024–1279px: the rail becomes a strip of thumbnails across the top. */
@media (max-width: 1279px) {
  .de-body {
    grid-template-columns: minmax(0, 1fr) 380px;
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-areas:
      "rail rail"
      "preview form";
  }
  .de-rail {
    overflow: visible;
    padding: 12px 16px;
    border-right: 0;
    border-bottom: 1px solid rgb(var(--color-line));
  }
}

/* ── narrow screens ─────────────────────────────────────────────────────── */
.de-narrow {
  display: grid;
  gap: 12px;
  max-width: 32rem;
  margin: 0 auto;
  padding: 48px 16px;
}
.de-narrow h2 {
  margin: 0;
  font-size: var(--ui-size-20);
  line-height: 1.3;
}
.de-narrow p {
  margin: 0;
  font-size: var(--ui-size-15);
  line-height: 1.5;
  color: rgb(var(--color-mute));
}
.de-narrow-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}

.de-dialog-text {
  margin: 0;
  font-family: var(--font-body);
  font-size: var(--ui-size-15);
  line-height: 1.5;
}
/* Focused by the dialog, never by the creator: no ring, like
   [data-jump-target]:focus in index.css. */
.de-dialog-text:focus {
  outline: none;
}

/* ── toast ──────────────────────────────────────────────────────────────── */
.de-toast {
  position: fixed;
  left: 50%;
  bottom: 24px;
  z-index: 60;
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: min(560px, calc(100vw - 32px));
  padding: 10px 12px 10px 16px;
  transform: translateX(-50%);
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
  font-size: var(--ui-size-14);
  box-shadow: 0 8px 24px rgb(var(--color-ink) / 0.2);
}
/* An error keeps the ink toast (paper on ink reads at any accent) and is
   marked by an accent edge and an icon, not by colour alone. */
.de-toast.is-error {
  border-left: 4px solid rgb(var(--color-accent));
}
.de-toast-icon {
  flex: none;
  width: 16px;
  height: 16px;
  color: rgb(var(--color-accent));
}
.de-toast button {
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
}
.de-toast-action {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.de-toast-close {
  font-size: var(--ui-size-18);
  line-height: 1;
}
</style>
