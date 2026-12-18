<script setup>
import {
  ref,
  shallowRef,
  watch,
  computed,
  onBeforeUnmount,
  nextTick,
  inject,
  useId,
} from "vue";
import { confirmDiscard } from "@/composables/useReaderEdits";
import { clickedText } from "@/editor/editCaret";
import { Editor, EditorContent } from "@tiptap/vue-3";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import CloseIcon from "@/icons/custom/CloseIcon.vue";
import ParagraphEditor from "@/components/chapterEditor/ParagraphEditor.vue";
import { normalizeLinkHref } from "@/editor/linkHref.mjs";

const props = defineProps({
  content: {
    type: String,
    default: "",
  },
  // sections.title is plain text. Never offer formatting it cannot store.
  plainTitle: Boolean,
  blockId: { type: String, default: "" },
  paragraphId: {
    type: String,
    required: true,
  },
  isCreator: {
    type: Boolean,
    default: false,
  },
  tag: {
    type: String,
    default: "p", // p, h1, h2, h3, span
  },
  className: {
    type: String,
    default: "",
  },
  // Bound by `@save`: declared as a prop so the block can await the parent's
  // save and keep the editor open with the error if it fails (OPENBRAIN-58).
  onSave: {
    type: Function,
    default: null,
  },
  // Body paragraphs drive the figure pane, so they offer "Figure…"
  // (OPENBRAIN-65). Intro paragraphs and titles don't.
  canFigure: {
    type: Boolean,
    default: false,
  },
});

defineEmits(["cancel"]);

const isEditing = ref(false);
const isSaving = ref(false);
const hasChanges = ref(false);
const originalContent = ref(props.content);
const saveError = ref("");
const titleInput = ref(null);
const titleDraft = ref("");
const trigger = ref(null);
watch(isEditing, (active, wasActive) => {
  if (wasActive && !active)
    nextTick(() => trigger.value?.focus({ preventScroll: true }));
});

// Paragraph rows carry their stored blocks (TextComp's map). With blocks,
// Edit mode opens the chapter editor's lossless ParagraphEditor, so
// citations, figure refs, images and widgets survive a save (OPENBRAIN-64).
// Section rows use a single text field. A legacy rich fragment with no
// stored blocks still uses the inline formatting tools.
const blocksFor = inject("blocksFor", () => null);
const readingEdits = inject("readerEdits", null);
const editId = Symbol("inline edit");
const caret = shallowRef(null);
const openedBlocks = shallowRef(null);
const storedBlocks = computed(() =>
  blocksFor(props.blockId || props.paragraphId)
);
watch(
  [isEditing, hasChanges],
  ([open, changed]) => readingEdits?.report(editId, open && changed),
  { flush: "sync" }
);
const blocksMode = computed(() => Array.isArray(storedBlocks.value));
const changeFigure = inject("changeFigure", null);
const showFigureButton = computed(
  () => props.canFigure && blocksMode.value && !!changeFigure
);

async function saveBlocks(blocks) {
  if (isSaving.value) return;
  isSaving.value = true;
  saveError.value = "";
  try {
    if (!props.onSave) throw new Error("This paragraph cannot be saved here.");
    await props.onSave({
      paragraphId: props.paragraphId,
      blocks,
      originalBlocks: openedBlocks.value,
    });
    hasChanges.value = false;
    isEditing.value = false;
  } catch (error) {
    console.error("Failed to save:", error);
    saveError.value = error?.message || "Couldn't save. Try again.";
  } finally {
    isSaving.value = false;
  }
}

// Body blocks open ParagraphEditor on demand. Avoid constructing a second,
// idle TipTap instance for every paragraph on entering reader edit mode.
const editor = shallowRef(null);
function legacyEditor() {
  return new Editor({
    content: props.content,
    editable: false,
    extensions: [
      StarterKit.configure({
        link: false,
        heading: {
          levels: [1, 2, 3],
        },
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: "text-violet-600 underline",
        },
      }),
      Placeholder.configure({
        placeholder: "Start writing...",
      }),
    ],
    onUpdate: ({ editor }) => {
      hasChanges.value = editor.getHTML() !== originalContent.value;
    },
  });
}

// Watch for external content changes
watch(
  () => props.content,
  (newValue) => {
    if (isEditing.value) return;
    originalContent.value = newValue;
    if (editor.value) {
      editor.value.commands.setContent(newValue, false);
    }
  }
);

// Enter edit mode
const startEditing = (event) => {
  if (!props.isCreator || isEditing.value) return;
  if (
    event?.target?.closest("a,select,input,textarea") ||
    (window.getSelection()?.type === "Range" &&
      event?.currentTarget?.contains(window.getSelection().anchorNode))
  )
    return;
  saveError.value = "";
  hasChanges.value = false;
  if (blocksMode.value) {
    openedBlocks.value = storedBlocks.value;
    caret.value = event ? clickedText(event) : null;
    isEditing.value = true;
    return;
  }

  if (props.plainTitle) {
    const at = event && clickedText(event);
    titleDraft.value = originalContent.value = props.content;
    isEditing.value = true;
    nextTick(() => {
      const input = titleInput.value;
      if (!input) return;
      input.focus({ preventScroll: true });
      if (at && at.text === titleDraft.value)
        input.setSelectionRange(at.offset, at.offset);
      else input.select();
      input.form?.scrollIntoView?.({ block: "nearest", behavior: "instant" });
    });
    return;
  }

  if (!editor.value) editor.value = legacyEditor();
  isEditing.value = true;
  originalContent.value = editor.value.getHTML();

  nextTick(() => {
    if (editor.value) {
      editor.value.setEditable(true);
      editor.value.commands.focus("end");
    }
  });
};

function onTitleInput(event) {
  hasChanges.value = event.target.value !== originalContent.value;
  saveError.value = "";
}

// Save changes
const saveChanges = async () => {
  if (isSaving.value) return;
  if (!hasChanges.value) return cancelEditing();
  if (props.plainTitle && !titleDraft.value.trim()) {
    saveError.value = "Enter a section title.";
    titleInput.value?.focus();
    return;
  }
  isSaving.value = true;
  saveError.value = "";
  const newContent = props.plainTitle
    ? titleDraft.value.trim()
    : editor.value.getHTML();

  try {
    if (!props.onSave) throw new Error("This title cannot be saved here.");
    await props.onSave({
      paragraphId: props.paragraphId,
      content: newContent,
      ...(props.plainTitle ? { originalTitle: originalContent.value } : {}),
    });

    originalContent.value = newContent;
    hasChanges.value = false;
    isEditing.value = false;
    editor.value?.setEditable(false);
  } catch (error) {
    // Keep the editor open with the text intact so nothing typed is lost.
    console.error("Failed to save:", error);
    saveError.value = error?.message || "Couldn't save. Try again.";
  } finally {
    isSaving.value = false;
  }
};

// Cancel editing
const cancelEditing = async () => {
  if (isSaving.value || (hasChanges.value && !(await confirmDiscard()))) return;
  if (editor.value) {
    editor.value.commands.setContent(originalContent.value, false);
    editor.value.setEditable(false);
  }
  isEditing.value = false;
  hasChanges.value = false;
  linkForm.value = null;
  linkNote.value = "";
};

// Clicking away never saves (it used to auto-save to the live chapter):
// with no changes the editor just closes; with changes it stays open until
// Save (✓ / Cmd+S) or Cancel (Esc).
const handleBlur = (event) => {
  if (event.relatedTarget?.closest(".editable-toolbar, .editable-link")) return;
  setTimeout(() => {
    // An open link field keeps the editor open: focus is in it.
    if (
      isEditing.value &&
      !hasChanges.value &&
      !isSaving.value &&
      !linkForm.value
    ) {
      cancelEditing();
    }
  }, 150);
};

// Handle keyboard shortcuts
const handleKeydown = (event) => {
  if (!isEditing.value || event.isComposing) return;

  // Cmd/Ctrl + S to save
  if ((event.metaKey || event.ctrlKey) && event.key === "s") {
    event.preventDefault();
    saveChanges();
  }

  // Cmd/Ctrl + K to link the selected words
  if (
    !props.plainTitle &&
    (event.metaKey || event.ctrlKey) &&
    event.key.toLowerCase() === "k"
  ) {
    event.preventDefault();
    openLink();
  }

  // Escape to cancel
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    cancelEditing();
  }
};

// Toolbar actions
const toggleBold = () => editor.value?.chain().focus().toggleBold().run();
const toggleItalic = () => editor.value?.chain().focus().toggleItalic().run();
// ---- link field (OPENBRAIN-74; it was a browser prompt) ----
// The same field as the chapter editor's (ParagraphEditor, OPENBRAIN-71):
// the address is typed under the block, checked by normalizeLinkHref, and
// the words to link stay selected in the editor meanwhile.
// { href, existing, error } while the field is open.
const linkForm = ref(null);
const linkInput = ref(null);
const linkNote = ref("");
const linkId = useId();
function openLink() {
  const ed = editor.value;
  if (!ed) return;
  linkNote.value = "";
  if (linkForm.value) return closeLink();
  const existing = ed.getAttributes("link")?.href || "";
  if (!existing && ed.state.selection.empty) {
    linkNote.value = "Select the words that should become a link.";
    return;
  }
  linkForm.value = { href: existing, existing: !!existing, error: "" };
  nextTick(() => {
    linkInput.value?.focus();
    linkInput.value?.select();
  });
}
function closeLink() {
  linkForm.value = null;
  editor.value?.commands.focus();
}
function applyLink() {
  const { href, error } = normalizeLinkHref(linkForm.value.href);
  if (error) {
    linkForm.value.error = error;
    linkInput.value?.focus();
    return;
  }
  editor.value.chain().focus().extendMarkRange("link").setLink({ href }).run();
  linkForm.value = null;
}
function removeLink() {
  editor.value.chain().focus().extendMarkRange("link").unsetLink().run();
  linkForm.value = null;
}

const isActive = (type) => editor.value?.isActive(type) ?? false;

onBeforeUnmount(() => {
  readingEdits?.report(editId, false);
  if (editor.value) {
    editor.value.destroy();
  }
});
</script>

<template>
  <div
    class="editable-block-wrapper"
    :class="{
      'is-editing': isEditing,
      'is-creator': isCreator,
      'is-saving': isSaving,
    }"
  >
    <!-- Edit indicator for creators (shown on hover) -->
    <button
      v-if="isCreator && !isEditing"
      type="button"
      :aria-label="tag.startsWith('h') ? 'Edit heading' : 'Edit paragraph'"
      ref="trigger"
      class="edit-indicator"
      @click="startEditing"
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
      >
        <path
          d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"
        ></path>
        <path
          d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"
        ></path>
      </svg>
    </button>

    <button
      v-if="isCreator && !isEditing && showFigureButton"
      type="button"
      class="figure-indicator"
      title="Change this paragraph's figure"
      aria-label="Change figure"
      @click.stop="changeFigure(paragraphId)"
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        aria-hidden="true"
      >
        <rect x="3" y="3" width="18" height="18" rx="2"></rect>
        <circle cx="8.5" cy="8.5" r="1.5"></circle>
        <polyline points="21 15 16 10 5 21"></polyline>
      </svg>
    </button>

    <!-- Paragraph rows: the chapter editor's lossless editor, in place -->
    <div v-if="isEditing && blocksMode" class="blocks-editor">
      <ParagraphEditor
        :blocks="openedBlocks"
        :initial-caret="caret"
        @dirty="hasChanges = $event"
        :saving="isSaving"
        :error="saveError"
        @save="saveBlocks"
        @cancel="cancelEditing"
      >
        <template v-if="showFigureButton" #actions>
          <button
            type="button"
            class="inline-figure"
            :disabled="isSaving || readingEdits?.saving.value"
            aria-haspopup="dialog"
            @click="changeFigure(paragraphId)"
          >
            Figure…
          </button>
        </template>
      </ParagraphEditor>
    </div>

    <form
      v-else-if="isEditing && plainTitle"
      class="section-title-form"
      :aria-busy="isSaving"
      @submit.prevent="saveChanges"
      @keydown="handleKeydown"
    >
      <label>
        Section title
        <input
          ref="titleInput"
          v-model="titleDraft"
          type="text"
          required
          autocomplete="off"
          :readonly="isSaving"
          @input="onTitleInput"
        />
      </label>
      <button
        type="button"
        class="cancel-btn"
        :disabled="isSaving"
        @click="cancelEditing"
      >
        Cancel
      </button>
      <button
        type="submit"
        class="save-btn"
        :disabled="isSaving || !hasChanges || !titleDraft.trim()"
      >
        {{ isSaving ? "Saving…" : "Save" }}
      </button>
    </form>

    <!-- Legacy rich text with no block array -->
    <div
      v-else-if="isEditing"
      class="editable-toolbar"
      :inert="isSaving || undefined"
    >
      <button
        @mousedown.prevent
        @click="toggleBold"
        :class="{ active: isActive('bold') }"
        title="Bold (Ctrl+B)"
      >
        <strong>B</strong>
      </button>
      <button
        @mousedown.prevent
        @click="toggleItalic"
        :class="{ active: isActive('italic') }"
        title="Italic (Ctrl+I)"
      >
        <em>I</em>
      </button>
      <button
        type="button"
        :class="{ active: isActive('link') || !!linkForm }"
        title="Link (Ctrl+K)"
        aria-label="Link"
        :aria-expanded="linkForm ? 'true' : 'false'"
        :aria-controls="`${linkId}-form`"
        @mousedown.prevent
        @click="openLink"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
        >
          <path
            d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"
          ></path>
          <path
            d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"
          ></path>
        </svg>
      </button>
      <span class="toolbar-divider"></span>
      <button
        @mousedown.prevent
        @click="saveChanges"
        class="save-btn"
        :disabled="!hasChanges"
        title="Save (Ctrl+S)"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
        >
          <polyline points="20 6 9 17 4 12"></polyline>
        </svg>
      </button>
      <button
        @mousedown.prevent
        @click="cancelEditing"
        class="cancel-btn"
        title="Cancel (Esc)"
      >
        <CloseIcon :width="14" :height="14" />
      </button>
    </div>

    <!-- Editor content -->
    <component
      :is="isEditing ? 'div' : tag"
      v-if="!isEditing || (!blocksMode && !plainTitle)"
      :id="paragraphId"
      :class="[
        className,
        {
          'editable-content': true,
          editing: isEditing,
          P: tag === 'p' && !isEditing,
        },
      ]"
      @click="startEditing"
      @keydown="handleKeydown"
    >
      <EditorContent
        v-if="isEditing"
        :editor="editor"
        class="inline-editor"
        :inert="isSaving || undefined"
        @blur="handleBlur"
      />
      <span v-else-if="plainTitle">{{ content }}</span>
      <span v-else v-html="content"></span>
    </component>

    <!-- The link's address, under the block (it was a browser prompt) -->
    <form
      v-if="isEditing && !blocksMode && linkForm"
      :id="`${linkId}-form`"
      class="editable-link"
      novalidate
      @submit.prevent="applyLink"
      @keydown.esc.stop.prevent="closeLink"
    >
      <label :for="linkId">Link address</label>
      <input
        :id="linkId"
        ref="linkInput"
        v-model="linkForm.href"
        type="text"
        inputmode="url"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        placeholder="https://…"
        :aria-invalid="linkForm.error ? 'true' : undefined"
        :aria-describedby="linkForm.error ? `${linkId}-error` : undefined"
        @input="linkForm.error = ''"
      />
      <button type="submit" class="is-primary">
        {{ linkForm.existing ? "Update link" : "Add link" }}
      </button>
      <button v-if="linkForm.existing" type="button" @click="removeLink">
        Remove link
      </button>
      <button type="button" @click="closeLink">Cancel</button>
      <p
        v-if="linkForm.error"
        :id="`${linkId}-error`"
        class="editable-link-error"
        role="alert"
      >
        {{ linkForm.error }}
      </p>
    </form>
    <p
      v-if="isEditing && !blocksMode && linkNote"
      class="edit-note"
      role="status"
    >
      {{ linkNote }}
    </p>

    <!-- Saving indicator -->
    <div v-if="isSaving && !plainTitle && !blocksMode" class="saving-indicator">
      Saving…
    </div>
    <p v-if="saveError && !blocksMode" class="edit-note is-error" role="alert">
      {{ saveError }}
    </p>
    <p
      v-if="hasChanges && isEditing && !saveError && !blocksMode && !plainTitle"
      class="edit-note"
    >
      Unsaved changes. Press ✓ or Cmd+S to save, or Esc to cancel.
    </p>
  </div>
</template>

<style scoped>
.editable-block-wrapper {
  position: relative;
}
.blocks-editor {
  scroll-margin-block: calc(var(--reader-topbar-h, 3rem) + 5rem) 4rem;
  position: relative;
  z-index: 60;
  margin: 0.5rem -0.75rem;
  pointer-events: auto;
}
/* Keep formatting just under the two reader bars for long paragraphs. */
@media (min-height: 600px) {
  .blocks-editor :deep(.pe-toolbar) {
    position: sticky;
    top: calc(var(--reader-topbar-h, 3rem) + 4.5rem);
    z-index: 2;
    background: rgb(var(--color-paper));
  }
  .blocks-editor :deep(.pe-footer) {
    position: sticky;
    bottom: var(--reader-timeline-h, 28px);
    background: rgb(var(--color-paper));
    z-index: 1;
  }
}
@media (max-width: 700px) {
  .blocks-editor {
    margin: 8px 0;
  }
  .blocks-editor :deep(.pe-hint) {
    display: none;
  }
}
@media (max-width: 620px) and (min-height: 600px) {
  .blocks-editor :deep(.pe-toolbar) {
    top: calc(var(--reader-topbar-h, 3rem) + 3.5rem);
  }
}
.inline-figure {
  min-height: 40px;
  padding: 6px 9px;
  font: 500 0.875rem/1.35 var(--font-ui);
  color: rgb(var(--color-ink));
  border: 1px solid rgb(var(--color-line));
  background: rgb(var(--color-paper));
  cursor: pointer;
}
.inline-figure:hover,
.inline-figure:focus-visible {
  border-color: currentColor;
}
.inline-figure:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 2px;
}
@media (pointer: coarse) {
  /* A touch user taps the paragraph and gets Figure in its footer. */
  .editable-block-wrapper .figure-indicator {
    display: none;
  }
  .editable-block-wrapper .edit-indicator {
    right: 0;
    pointer-events: none;
  }
}
.section-title-form {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: flex-end;
  gap: 10px;
  padding: 14px;
  border: 1px solid rgb(var(--color-line));
  border-top: 3px solid rgb(var(--color-accent));
  background: rgb(var(--color-paper));
  color: rgb(var(--color-ink));
  font: 500 0.875rem/1.4 var(--font-ui);
  letter-spacing: normal;
  scroll-margin-block: calc(var(--reader-topbar-h, 3rem) + 5rem) 4rem;
}
.section-title-form label {
  display: grid;
  gap: 6px;
  flex: 1 1 17rem;
  min-width: 0;
}
.section-title-form input,
.section-title-form button {
  min-width: 0;
  min-height: 44px;
  border: 1px solid rgb(var(--color-line));
  font: inherit;
  color: inherit;
  background: rgb(var(--color-paper));
  padding: 8px 14px;
}
.section-title-form input {
  width: 100%;
  font: 500 1.125rem/1.3 var(--font-body);
  padding-inline: 10px;
  background: rgb(var(--color-bg));
}
.section-title-form button {
  cursor: pointer;
}
.section-title-form .save-btn {
  color: rgb(var(--color-paper));
  background: rgb(var(--color-ink));
}
.section-title-form button:disabled {
  cursor: default;
  opacity: 0.5;
}
.section-title-form :is(button, input):focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 2px;
}
.edit-note {
  margin: 6px 0 0;
  padding: 6px 10px;
  border-radius: var(--radius-control);
  background: rgb(var(--color-warn) / 0.14);
  color: rgb(var(--color-ink));
  font-family: var(--font-ui);
  font-size: var(--ui-size-13);
  line-height: 1.4;
  pointer-events: auto;
}
.edit-note.is-error {
  background: rgb(var(--color-accent) / 0.12);
}
/* The link field (OPENBRAIN-74), as in the chapter editor. */
.editable-link {
  position: relative;
  z-index: 110;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 18px -16px 0;
  padding: 8px 10px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: rgb(var(--color-bg));
  font-family: var(--font-ui);
  font-size: var(--ui-size-13);
  font-weight: 400;
  letter-spacing: 0;
  line-height: 1.4;
  text-transform: none;
  pointer-events: auto;
}
.editable-link label {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--color-ink));
}
.editable-link input {
  flex: 1 1 14rem;
  min-width: 0;
  padding: 6px 10px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: rgb(var(--color-paper));
  color: rgb(var(--color-ink));
  font-family: var(--font-ui);
  font-size: var(--ui-size-14);
}
.editable-link input[aria-invalid="true"] {
  border-color: rgb(var(--color-accent));
}
.editable-link input:focus-visible,
.editable-link button:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 1px;
}
.editable-link button {
  min-height: 32px;
  padding: 4px 10px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: rgb(var(--color-paper));
  color: rgb(var(--color-ink));
  font: inherit;
  cursor: pointer;
}
.editable-link button.is-primary {
  border-color: rgb(var(--color-ink));
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
}
.editable-link-error {
  flex-basis: 100%;
  margin: 0;
  color: rgb(var(--color-ink));
}
.edit-note-close {
  margin-left: 8px;
  padding: 0 6px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: transparent;
  font: inherit;
  cursor: pointer;
}

/* Creator hover state */
.editable-block-wrapper.is-creator:not(.is-editing) {
  cursor: text;
}

.editable-block-wrapper.is-creator:not(.is-editing):hover {
  background-color: rgb(var(--color-accent) / 0.055);
  border-radius: var(--radius-control);
  margin-left: -8px;
  margin-right: -8px;
  padding-left: 8px;
  padding-right: 8px;
}

.editable-block-wrapper.is-creator:not(.is-editing):hover .edit-indicator,
.editable-block-wrapper.is-creator:not(.is-editing):hover .figure-indicator,
.edit-indicator:focus-visible,
.figure-indicator:focus-visible {
  opacity: 1;
}

/* Change figure, under the pencil (OPENBRAIN-65) */
.figure-indicator {
  position: absolute;
  top: 28px;
  right: -30px;
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid
    color-mix(in srgb, rgb(var(--color-accent)) 55%, rgb(var(--color-ink)));
  border-radius: var(--radius-control);
  background: white;
  color: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.15s ease;
  z-index: 10;
}
.figure-indicator:hover {
  background: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
  color: white;
}

.edit-indicator:focus-visible,
.figure-indicator:focus-visible {
  outline: 2px solid rgb(var(--color-ink));
  outline-offset: 2px;
}
/* Edit indicator */
.edit-indicator {
  border: 0;
  padding: 0;
  position: absolute;
  top: 0;
  right: -30px;
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
  border-radius: var(--radius-control);
  color: white;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.15s ease;
  z-index: 10;
}

.edit-indicator:hover {
  background: rgb(var(--color-ink));
}

/* Editing state */
.editable-block-wrapper.is-editing {
  position: relative;
  z-index: 100;
}

.editable-content.editing {
  background: white;
  border: 2px solid
    color-mix(in srgb, rgb(var(--color-accent)) 55%, rgb(var(--color-ink)));
  border-radius: var(--radius-control);
  padding: 12px 16px;
  margin: -12px -16px;
  box-shadow: 0 4px 20px rgba(151, 71, 255, 0.2);
}

/* Inline editor styles */
.inline-editor {
  outline: none;
}

.inline-editor :deep(.ProseMirror) {
  outline: none;
  min-height: 1.5em;
}

.inline-editor :deep(.ProseMirror p) {
  margin: 0;
}

.inline-editor :deep(.ProseMirror p.is-editor-empty:first-child::before) {
  content: attr(data-placeholder);
  color: #999;
  pointer-events: none;
  float: left;
  height: 0;
}

/* Inline toolbar */
.editable-toolbar {
  position: absolute;
  top: -40px;
  left: 0;
  display: flex;
  gap: 4px;
  padding: 6px 8px;
  background: rgb(var(--color-dark-surface));
  border-radius: var(--radius-control);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  z-index: 110;
}

.editable-toolbar button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  background: transparent;
  border: none;
  border-radius: var(--radius-control);
  color: rgba(255, 255, 255, 0.7);
  font-size: var(--ui-size-14);
  cursor: pointer;
  transition: all 0.1s ease;
}

.editable-toolbar button:hover {
  background: rgba(255, 255, 255, 0.1);
  color: white;
}

.editable-toolbar button.active {
  background: rgba(151, 71, 255, 0.3);
  color: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
}

.editable-toolbar button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.editable-toolbar .save-btn:not(:disabled):hover {
  background: rgba(34, 197, 94, 0.2);
  color: rgb(34, 197, 94);
}

.editable-toolbar .cancel-btn:hover {
  background: rgba(239, 68, 68, 0.2);
  color: rgb(239, 68, 68);
}

.toolbar-divider {
  width: 1px;
  background: rgba(255, 255, 255, 0.2);
  margin: 0 4px;
}

/* Saving indicator */
.saving-indicator {
  position: absolute;
  top: -40px;
  right: 0;
  padding: 6px 12px;
  background: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
  color: white;
  font-size: var(--ui-size-12);
  border-radius: var(--radius-control);
  animation: pulse 1s infinite;
}

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.7;
  }
}
</style>
