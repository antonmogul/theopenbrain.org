<script setup>
/*
 * ParagraphEditor — edits one paragraph row in place on the chapter block
 * page (OPENBRAIN-60), with the shared lossless schema (src/editor/schema.js).
 * Citations and figure refs are chips; images, widgets and other structured
 * blocks are cards. Emits `save` with the new blocks (docToBlocks) or
 * `cancel`; Cmd/Ctrl+S saves, Esc cancels.
 *
 * A link's address is typed into a field that opens under the toolbar
 * (OPENBRAIN-71; it was a browser prompt), from the Link button or
 * Cmd/Ctrl+K. Toolbar buttons act on `click`, so the keyboard works them
 * too; `mousedown` is only stopped from taking the selection out of the text.
 */
import {
  computed,
  nextTick,
  onBeforeUnmount,
  ref,
  shallowRef,
  useId,
  watch,
} from "vue";
import { useEditor, EditorContent, VueNodeViewRenderer } from "@tiptap/vue-3";
import { vRovingToolbar } from "@/helper/rovingToolbar";
import { textPosition } from "@/editor/editCaret";
import { Selection, TextSelection } from "@tiptap/pm/state";
import { chapterExtensions } from "@/editor/schema";
import { blocksToDoc, docToBlocks } from "@/editor/blocks";
import { chapterLockReason } from "@/editor/safety";
import { normalizeLinkHref } from "@/editor/linkHref.mjs";
import InlineChip from "./nodes/InlineChip.vue";
import BlockCard from "./nodes/BlockCard.vue";

const props = defineProps({
  blocks: { type: Array, default: () => [] },
  saving: { type: Boolean, default: false },
  error: { type: String, default: "" },
  /** Offer "Hover image" (OPENBRAIN-70 D1); the page handles `hover-image`. */
  hoverImages: { type: Boolean, default: false },
  restored: { type: Array, default: null },
  nextBlock: Boolean,
  initialCaret: { type: Object, default: null },
  copyStatus: { type: String, default: "" },
});
// `dirty` (OPENBRAIN-67): true once the text differs from what was opened,
// so the page can ask before it is thrown away.
const emit = defineEmits([
  "save",
  "save-next",
  "next",
  "cancel",
  "hover-image",
  "dirty",
  "draft",
]);

const VIEWS = {
  citationRef: InlineChip,
  figureRef: InlineChip,
  imageBlock: BlockCard,
  widgetBlock: BlockCard,
  blockAtom: BlockCard,
};

const dirty = ref(!!props.restored);
const previewing = ref(false);
const preview = shallowRef(null);
const previewRegion = ref(null);
const original = JSON.stringify(props.blocks);
const starting = props.restored ?? props.blocks;
const serializationError = ref("");
const lockReason = computed(
  () =>
    chapterLockReason(props.blocks) ||
    (props.restored && chapterLockReason(props.restored))
);
const editor = useEditor({
  content: blocksToDoc(lockReason.value ? [] : starting),
  extensions: chapterExtensions().map((ext) =>
    VIEWS[ext.name]
      ? ext.extend({
          addNodeView() {
            return VueNodeViewRenderer(VIEWS[ext.name]);
          },
        })
      : ext
  ),
  // TipTap's delayed autofocus command holds a transaction while native
  // mobile focus can synchronously change selection. Focus first, then use
  // the current state so opening an editor cannot apply a stale transaction.
  autofocus: false,
  editable: !props.saving,
  onCreate: ({ editor }) => {
    if (props.saving || lockReason.value || editor.isDestroyed) return;
    editor.view.focus();
    const { state } = editor;
    const position = textPosition(state.doc, props.initialCaret);
    const selection =
      position !== null
        ? TextSelection.create(state.doc, position)
        : props.initialCaret?.start
          ? Selection.atStart(state.doc)
          : Selection.atEnd(state.doc);
    editor.view.dispatch(state.tr.setSelection(selection));
  },
  onUpdate: ({ editor: current }) => {
    // Text undo can return to the untouched block. Only report changes in
    // dirty state, and never use a preview or recovery copy as a save event.
    serializationError.value = "";
    const blocks = snapshot(current);
    const changed = !blocks || JSON.stringify(blocks) !== original;
    if (dirty.value !== changed) emit("dirty", changed);
    dirty.value = changed;
    emit("draft", { blocks, text: current.getText({ blockSeparator: "\n" }) });
  },
  onSelectionUpdate: () => (note.value = ""),
  editorProps: {
    // The text box has no visible label; name it for screen readers.
    attributes: {
      role: "textbox",
      "aria-multiline": "true",
      "aria-label": "Block text",
    },
    handleKeyDown: (_view, event) => {
      if (event.isComposing) return false;
      const shortcut = event.metaKey || event.ctrlKey;
      if (
        shortcut &&
        (event.key.toLowerCase() === "s" ||
          (event.key === "Enter" && props.nextBlock))
      ) {
        event.preventDefault();
        if (!event.repeat) {
          if (event.key === "Enter") next();
          else if (dirty.value) save();
        }
        return true;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openLink();
        return true;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        // The editor has used this key press. Left to bubble, it reaches
        // the page's dialogs after Vue has rendered, and closes the
        // "Discard your changes?" question it has just opened.
        event.stopPropagation();
        if (!props.saving) emit("cancel");
        return true;
      }
      return false;
    },
  },
});

watch(
  () => props.saving,
  (saving) => editor.value?.setEditable(!saving, false)
);

function snapshot(current) {
  try {
    const blocks = docToBlocks(current.getJSON());
    const references = (list) =>
      list
        .filter((b) => ["reference", "footnote"].includes(b.type))
        .map((b) => [b.type, b.number]);
    if (
      JSON.stringify(references(props.blocks)) !==
      JSON.stringify(references(blocks))
    ) {
      serializationError.value =
        "Reference numbers and entry structure cannot be changed here. Edit the words within the existing entry, or undo your last change.";
      return;
    }
    return blocks;
  } catch {
    serializationError.value =
      "This change cannot be safely saved. The chapter is unchanged. Undo your last change or cancel.";
  }
}

function save(advance = false) {
  if (!editor.value || props.saving || lockReason.value || linkForm.value)
    return;
  const blocks = snapshot(editor.value);
  if (blocks)
    emit(advance === true && props.nextBlock ? "save-next" : "save", blocks);
}

function next() {
  if (!props.nextBlock || props.saving || lockReason.value || linkForm.value)
    return;
  if (dirty.value) save(true);
  else emit("next");
}

function togglePreview() {
  if (previewing.value) {
    previewing.value = false;
    nextTick(() => editor.value?.view.focus());
    return;
  }
  const blocks = snapshot(editor.value);
  if (!blocks) return;
  preview.value = blocks;
  previewing.value = true;
  nextTick(() => previewRegion.value?.focus());
}
const run = (fn) => () => fn(editor.value?.chain().focus())?.run();
const tools = [
  {
    label: "B",
    title: "Bold (Cmd+B)",
    mark: "bold",
    cmd: run((c) => c.toggleBold()),
  },
  {
    label: "I",
    title: "Italic (Cmd+I)",
    mark: "italic",
    cmd: run((c) => c.toggleItalic()),
  },
  {
    label: "H3",
    title: "Heading",
    node: ["heading", { level: 3 }],
    cmd: run((c) => c.toggleHeading({ level: 3 })),
  },
  {
    label: "• List",
    title: "Bulleted list",
    node: ["bulletList"],
    cmd: run((c) => c.toggleBulletList()),
  },
  {
    label: "“ Quote",
    title: "Quote",
    node: ["blockquote"],
    cmd: run((c) => c.toggleBlockquote()),
  },
];
const isActive = (t) =>
  t.mark ? editor.value?.isActive(t.mark) : editor.value?.isActive(...t.node);

// What a toolbar button needs before it can act, said under the toolbar
// (it was a browser alert). Cleared when the selection changes.
const note = ref("");

// ---- link field (OPENBRAIN-71) ----
// { href, existing, error } while the field is open. The words to link stay
// selected in the editor's state while the field has the focus.
const linkForm = ref(null);
const linkInput = ref(null);
const linkId = useId();
function openLink() {
  const ed = editor.value;
  if (!ed) return;
  if (linkForm.value) return closeLink();
  const existing = ed.getAttributes("link")?.href || "";
  if (!existing && ed.state.selection.empty) {
    note.value = "Select the words that should become a link.";
    return;
  }
  note.value = "";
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

// A picture that appears when the reader hovers the selected words. The page
// picks the image; `apply` and `remove` act on the words selected now.
function hoverImage() {
  const ed = editor.value;
  if (!ed) return;
  const current = ed.getAttributes("span");
  const onHover = current?.class === "hoverImg";
  if (onHover) ed.chain().extendMarkRange("span").run();
  const { from, to } = ed.state.selection;
  if (from === to) {
    note.value = "Select the words that should show a picture on hover.";
    return;
  }
  note.value = "";
  const range = { from, to };
  emit("hover-image", {
    current: onHover
      ? { src: current.hoverSrc || "", text: current.hoverText || "" }
      : null,
    apply: (src, text) =>
      ed
        .chain()
        .focus()
        .setTextSelection(range)
        .setMark("span", {
          class: "hoverImg",
          id: null,
          hoverSrc: src,
          hoverText: text || null,
        })
        .run(),
    remove: () =>
      ed.chain().focus().setTextSelection(range).unsetMark("span").run(),
  });
}

onBeforeUnmount(() => editor.value?.destroy());
defineExpose({ save });
</script>

<template>
  <div class="pe" :class="{ 'pe--page': !!$slots.preview }" :aria-busy="saving">
    <p v-if="lockReason" class="pe-error" role="alert">{{ lockReason }}</p>
    <div
      v-else-if="!previewing"
      v-roving-toolbar
      class="pe-toolbar"
      role="toolbar"
      aria-label="Formatting"
      :inert="saving || undefined"
    >
      <button
        v-for="t in tools"
        :key="t.label"
        type="button"
        :title="t.title"
        :aria-label="t.title"
        :class="{ active: isActive(t) }"
        :aria-pressed="isActive(t) ? 'true' : 'false'"
        :disabled="!!t.node && editor?.isActive('richBlock')"
        @mousedown.prevent
        @click="t.cmd()"
      >
        {{ t.label }}
      </button>
      <button
        type="button"
        title="Link (Cmd+K)"
        :class="{ active: editor?.isActive('link') || !!linkForm }"
        :aria-expanded="linkForm ? 'true' : 'false'"
        :aria-controls="`${linkId}-form`"
        @mousedown.prevent
        @click="openLink"
      >
        Link
      </button>
      <button
        v-if="hoverImages"
        type="button"
        title="Show a picture when readers hover the selected words"
        :class="{ active: editor?.getAttributes('span')?.class === 'hoverImg' }"
        @mousedown.prevent
        @click="hoverImage"
      >
        Hover image
      </button>
      <span class="pe-spacer" />
      <button
        v-if="$slots.preview"
        class="pe-preview-btn"
        type="button"
        :disabled="!!linkForm"
        @mousedown.prevent
        @click="togglePreview"
      >
        Preview
      </button>
      <span v-else class="pe-hint">Ctrl / ⌘ S to save · Esc to cancel</span>
    </div>

    <form
      v-if="linkForm && !lockReason"
      :id="`${linkId}-form`"
      class="pe-link"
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
      <button type="submit" class="pe-btn pe-btn--solid">
        {{ linkForm.existing ? "Update link" : "Add link" }}
      </button>
      <button
        v-if="linkForm.existing"
        type="button"
        class="pe-btn"
        @click="removeLink"
      >
        Remove link
      </button>
      <button type="button" class="pe-btn" @click="closeLink">Cancel</button>
      <p
        v-if="linkForm.error"
        :id="`${linkId}-error`"
        class="pe-error pe-link-error"
        role="alert"
      >
        {{ linkForm.error }}
      </p>
    </form>
    <p v-if="note && !lockReason" class="pe-note" role="status">{{ note }}</p>

    <EditorContent
      v-if="!lockReason"
      v-show="!previewing"
      :editor="editor"
      :inert="saving || undefined"
      class="pe-content"
    />
    <section
      v-if="previewing"
      class="pe-preview"
      aria-label="Block preview"
      @keydown.esc.stop.prevent="togglePreview"
    >
      <div class="pe-preview-head">
        <strong>Block preview</strong>
        <button
          class="pe-btn"
          type="button"
          ref="previewRegion"
          @click="togglePreview"
          :disabled="saving"
        >
          Back to editing
        </button>
      </div>
      <div class="pe-render"><slot name="preview" :blocks="preview" /></div>
    </section>

    <div class="pe-footer">
      <p v-if="error || serializationError" class="pe-error" role="alert">
        {{ error || serializationError }}
      </p>
      <span v-else-if="$slots.preview" class="pe-state" role="status">{{
        dirty ? copyStatus || "Unsaved changes" : "No changes"
      }}</span>
      <slot name="actions" />
      <span class="pe-spacer" />
      <button
        type="button"
        class="pe-btn pe-cancel"
        :disabled="saving"
        @click="emit('cancel')"
      >
        Cancel
      </button>
      <button
        type="button"
        class="pe-btn pe-btn--solid"
        :disabled="
          saving || !dirty || !!lockReason || !!linkForm || !!serializationError
        "
        title="Save this block (Ctrl or ⌘ S)"
        aria-keyshortcuts="Control+S Meta+S"
        @click="save()"
      >
        {{ saving ? "Saving…" : "Save" }}
      </button>
      <button
        v-if="nextBlock && !lockReason"
        type="button"
        class="pe-btn pe-next"
        :disabled="saving || !!linkForm || !!serializationError"
        @click="next"
        aria-keyshortcuts="Control+Enter Meta+Enter"
        title="Continue to the next editable block (Ctrl or ⌘ Enter)"
      >
        {{ dirty ? "Save & next" : "Next block" }}
        <span aria-hidden="true">↓</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.pe {
  min-width: 0;
  border: 1px solid rgb(var(--color-accent) / 0.45);
  border-radius: var(--radius-control);
  background: rgb(var(--color-paper));
  box-shadow: 0 6px 24px rgb(0 0 0 / 0.06);
}
.pe-toolbar,
.pe-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding: 6px 8px;
}
.pe-toolbar {
  border-bottom: 1px solid rgb(var(--color-line));
}
.pe-footer {
  border-top: 1px solid rgb(var(--color-line));
  gap: 8px;
  padding: 8px 10px;
}
.pe-toolbar button {
  padding: 5px 9px;
  min-width: 36px;
  min-height: 36px;
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  background: transparent;
  color: rgb(var(--color-ink));
  font-family: var(--font-ui);
  font-size: var(--ui-size-13);
  cursor: pointer;
}
.pe-toolbar button:hover {
  background: rgb(var(--color-line) / 0.6);
}
.pe-toolbar button.active {
  border-color: rgb(var(--color-accent) / 0.5);
  background: rgb(var(--color-accent) / 0.1);
  color: rgb(var(--color-ink));
}
.pe-link {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-bottom: 1px solid rgb(var(--color-line));
  background: rgb(var(--color-bg));
}
.pe-link label {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgb(var(--color-ink));
}
.pe-link input {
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
.pe-link input[aria-invalid="true"] {
  border-color: rgb(var(--color-accent));
}
.pe-link input:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 1px;
}
.pe-link-error {
  flex-basis: 100%;
}
.pe-note {
  margin: 0;
  padding: 8px 10px;
  border-bottom: 1px solid rgb(var(--color-line));
  background: rgb(var(--color-bg));
  color: rgb(var(--color-ink));
  font-family: var(--font-ui);
  font-size: var(--ui-size-13);
}
.pe-spacer {
  flex: 1;
}
.pe-hint {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  color: rgb(var(--color-mute));
}
.pe-content :deep(.ProseMirror) {
  min-height: 3.5rem;
  padding: 14px 16px;
  outline: none;
  font-family: var(--font-body);
  font-size: 1.0625rem;
  line-height: 1.65;
  color: rgb(var(--color-ink));
  overflow-wrap: anywhere;
}
.pe-content :deep(.ProseMirror p) {
  margin: 0 0 0.75rem;
}
.pe-content :deep(.ProseMirror h3),
.pe-content :deep(.ProseMirror h4) {
  font-family: var(--font-ui);
  font-weight: 600;
  margin: 0.25rem 0 0.5rem;
}
.pe-content :deep(.ProseMirror blockquote) {
  margin: 0 0 0.75rem;
  padding-left: 1rem;
  border-left: 3px solid rgb(var(--color-line));
  font-style: italic;
}
/* A link is shown as one while editing, so the author sees what the link
   field did; the reader styles its own. */
.pe-content :deep(.ProseMirror a) {
  text-decoration: underline;
  text-decoration-color: rgb(var(--color-accent));
  text-underline-offset: 2px;
}
.pe-content :deep(.hoverImg) {
  border-bottom: 1px dotted rgb(var(--color-mute));
}
.pe-error {
  margin: 0;
  color: rgb(var(--color-ink));
  font-family: var(--font-ui);
  font-size: var(--ui-size-13);
}
.pe-btn {
  padding: 6px 14px;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: transparent;
  font: 500 var(--ui-size-14)/1.25 var(--font-ui);
  min-height: 38px;
  color: rgb(var(--color-ink));
  cursor: pointer;
}
.pe-btn--solid {
  background: rgb(var(--color-ink));
  border-color: rgb(var(--color-ink));
  color: rgb(var(--color-bg));
}
.pe-btn:disabled {
  opacity: 0.45;
  cursor: default;
}
.pe-btn:focus-visible,
.pe-toolbar button:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 2px;
}

.pe--page {
  --pe-label: color-mix(
    in srgb,
    rgb(var(--color-ink)) 73%,
    rgb(var(--color-paper))
  );
}
.pe--page .pe-toolbar,
.pe--page .pe-footer,
.pe-preview-head {
  position: sticky;
  background: rgb(var(--color-paper));
  z-index: 4;
}
.pe--page .pe-toolbar,
.pe-preview-head {
  top: var(--editor-bar-height, 0px);
  border-top: 3px solid rgb(var(--color-accent));
}
.pe--page .pe-footer {
  bottom: 0;
  box-shadow: 0 -5px 12px rgb(0 0 0 / 0.03);
}
.pe--page .pe-content :deep(.ProseMirror) {
  scroll-margin-block: calc(var(--editor-bar-height, 0px) + 80px) 84px;
}
.pe-state {
  color: var(--pe-label);
  font: 400 var(--ui-size-13)/1.3 var(--font-ui);
}
.pe-cancel {
  border-color: transparent;
}
.pe-preview-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font: 500 var(--ui-size-15)/1.35 var(--font-ui);
  padding: 8px 14px;
  border-bottom: 1px solid rgb(var(--color-line));
}
.pe-render {
  padding: 18px;
}
.pe-preview-btn,
.pe-next {
  background: rgb(var(--color-accent) / 0.09);
  border-color: rgb(var(--color-accent) / 0.4);
}
.pe-toolbar .pe-preview-btn {
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 4px;
}
.pe-btn:hover:not(:disabled, .pe-btn--solid) {
  border-color: rgb(var(--color-ink));
}
.pe--page .pe-footer .pe-error {
  flex: 1 0 100%;
}
@media (max-width: 620px) {
  .pe-toolbar {
    gap: 3px;
    padding: 6px;
  }
  .pe-toolbar button {
    min-height: 38px;
    padding-inline: 7px;
  }
  .pe--page .pe-footer {
    gap: 5px;
    padding: 7px;
  }
  .pe-state {
    flex: 0 0 100%;
    text-align: center;
  }
  .pe--page .pe-footer .pe-spacer {
    display: none;
  }
  .pe-btn {
    padding: 6px 9px;
  }
  .pe--page .pe-footer .pe-btn {
    flex: auto;
    min-height: 42px;
  }
}
@media (max-height: 540px) {
  .pe--page .pe-toolbar,
  .pe-preview-head,
  .pe--page .pe-footer {
    position: static;
  }
}
</style>
