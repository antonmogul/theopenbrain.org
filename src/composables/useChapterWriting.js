/**
 * The block being written can be an existing paragraph or an insertion
 * between two paragraphs. They share one discard guard and one recovery
 * copy. Only an explicit save in the editor can write to the chapter.
 */
import {
  computed,
  inject,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
} from "vue";
import {
  matchedRouteKey,
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  useRouter,
} from "vue-router";
import { useAuth } from "@/composables/useAuth";
import { chapterLockReason } from "@/editor/safety";
import {
  draftKey,
  readDraft,
  storeDraft,
  insertAnchor,
  restoreTarget,
} from "@/editor/chapterDraft";

const starters = {
  text: [{ type: "text", content: "" }],
  heading: [{ type: "heading", level: 3, content: "" }],
  quote: [{ type: "blockquote", content: "" }],
  list: [{ type: "list", ordered: false, items: [""] }],
  subsection: [{ type: "text", content: "" }],
};

export function useChapterWriting(ed, { whenLive, showToast, focusBlockTool }) {
  const router = useRouter();
  const { user } = useAuth();
  const editingId = ref(null);
  const caret = shallowRef(null);
  const pendingInsert = shallowRef(null);
  const editError = ref("");
  const editDirty = ref(false);
  const detailsDirty = ref(false);
  const pendingDiscard = shallowRef(null);
  const restored = shallowRef(null);
  const recovery = shallowRef(null);
  const reviewCopy = ref(false);
  const copyStatus = ref("");
  const writing = computed(() => !!(editingId.value || pendingInsert.value));
  const hasUnsaved = computed(
    () => (writing.value && editDirty.value) || detailsDirty.value
  );
  const key = computed(() => draftKey(user.value?.id, ed.module.value?.id));
  const rowsOf = (id) => ed.paragraphsBySection.value.get(id);
  const target = computed(() => {
    const copy = recovery.value;
    if (!copy?.blocks || (!copy.id && !Object.hasOwn(starters, copy.kind)))
      return null;
    const position = restoreTarget(copy, rowsOf(copy.sectionId));
    return position && !chapterLockReason(copy.blocks) ? position : null;
  });

  watch(editingId, (id, previous) => {
    ed.holdText(id);
    if (previous && !id && !pendingInsert.value)
      focusBlockTool(previous, "edit");
  });

  // A long paragraph can change on every keystroke. The latest copy stays
  // in memory during the debounce and is flushed before a reload.
  let timer;
  let queued;
  function flush() {
    clearTimeout(timer);
    if (!queued || queued.key !== key.value) return;
    const saved = storeDraft(queued.key, queued.copy);
    if (saved && queued.copy.blocks) copyStatus.value = "Saved in this tab";
    else
      copyStatus.value =
        readDraft(queued.key)?.text === queued.copy.text
          ? "Only text saved in this tab"
          : "Local copy unavailable";
    queued = null;
  }
  function clearCopy() {
    clearTimeout(timer);
    queued = null;
    copyStatus.value = "";
    storeDraft(key.value, null);
  }
  function capture({ blocks, text }) {
    if (!writing.value) return;
    if (!editDirty.value) return clearCopy();
    const pending = pendingInsert.value;
    const row =
      editingId.value &&
      ed.paragraphs.value.find((p) => p.id === editingId.value);
    if (!key.value || (!pending && !row)) {
      clearTimeout(timer);
      queued = null;
      copyStatus.value = "Local copy unavailable";
      return;
    }
    const position = row
      ? {
          id: row.id,
          sectionId: row.section_id,
          original: JSON.stringify(row.content?.blocks || []),
        }
      : {
          sectionId: pending.sectionId,
          kind: pending.kind,
          ...insertAnchor(rowsOf(pending.sectionId), pending.index),
        };
    queued = { key: key.value, copy: { ...position, blocks, text } };
    copyStatus.value = "Saving in this tab…";
    clearTimeout(timer);
    timer = setTimeout(flush, 250);
  }

  function resetWriting() {
    editingId.value = null;
    caret.value = null;
    pendingInsert.value = null;
    editError.value = "";
    editDirty.value = false;
    restored.value = null;
  }
  function finishWriting() {
    clearCopy();
    resetWriting();
  }
  function discardCopy() {
    clearCopy();
    reviewCopy.value = false;
    recovery.value = null;
  }
  watch(
    key,
    (now, before) => {
      if (before) {
        clearTimeout(timer);
        queued = null;
        pendingDiscard.value = null;
        resetWriting();
      }
      recovery.value = readDraft(now);
      reviewCopy.value = !!recovery.value;
    },
    { immediate: true, flush: "sync" }
  );

  function resumeCopy() {
    if (!target.value || ed.saving.value) return;
    reviewCopy.value = false;
    whenLive(() => {
      const destination = target.value;
      if (!destination) return;
      if (destination.id) editingId.value = destination.id;
      else
        pendingInsert.value = {
          ...destination,
          blocks: starters[destination.kind],
        };
      restored.value = recovery.value.blocks;
      editDirty.value = true;
      copyStatus.value = "Saved in this tab";
      recovery.value = null;
    });
  }
  function leaveEdit(next) {
    if (ed.saving.value) return;
    if (recovery.value) {
      reviewCopy.value = true;
      return;
    }
    if (writing.value && editDirty.value) pendingDiscard.value = { next };
    else {
      resetWriting();
      next();
    }
  }
  function confirmDiscard() {
    const pending = pendingDiscard.value;
    if (!pending) return;
    pendingDiscard.value = null;
    // An author can keep an earlier block for later and then edit the
    // chapter details. Leaving those details must not delete that draft.
    if (writing.value) finishWriting();
    pending.next();
  }
  function cancelEdit() {
    leaveEdit(() => {});
  }
  function startEdit(p, position = null) {
    if (editingId.value !== p.id)
      leaveEdit(() =>
        whenLive(() => {
          caret.value = position;
          editingId.value = p.id;
        })
      );
  }
  function startInsert(sectionId, index, kind) {
    if (!Object.hasOwn(starters, kind)) return false;
    pendingInsert.value = { sectionId, index, kind, blocks: starters[kind] };
    return true;
  }

  function warnUnload(event) {
    if (!hasUnsaved.value && !ed.saving.value) return;
    flush();
    event.preventDefault();
    event.returnValue = "";
  }
  onMounted(() => {
    window.addEventListener("beforeunload", warnUnload);
    window.addEventListener("pagehide", flush);
  });
  onBeforeUnmount(() => {
    flush();
    window.removeEventListener("beforeunload", warnUnload);
    window.removeEventListener("pagehide", flush);
  });

  // Same-route chapter switches also leave this document. A new slug gets
  // its own editor instance and undo stack in App.vue.
  let leaving = false;
  function guard(to) {
    if (ed.saving.value) {
      showToast("Please wait for the chapter to finish saving.");
      return false;
    }
    if (leaving || !hasUnsaved.value) return true;
    pendingDiscard.value = {
      leavingChapter: true,
      next() {
        leaving = true;
        Promise.resolve(router.push(to.fullPath)).finally(() => {
          leaving = false;
        });
      },
    };
    return false;
  }
  if (inject(matchedRouteKey, null)?.value) {
    onBeforeRouteLeave(guard);
    onBeforeRouteUpdate(
      (to, from) => to.params.slug === from.params.slug || guard(to)
    );
  }

  return {
    editingId,
    caret,
    pendingInsert,
    editError,
    editDirty,
    detailsDirty,
    pendingDiscard,
    writing,
    hasUnsaved,
    confirmDiscard,
    cancelEdit,
    startEdit,
    startInsert,
    leaveEdit,
    finishWriting,
    capture,
    copyStatus,
    restored,
    recovery,
    reviewCopy,
    target,
    resumeCopy,
    discardCopy,
  };
}
