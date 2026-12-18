<script setup>
import { computed, ref } from "vue";
import { useContentParser } from "@/composables/useContentParser";
import { useBibParser } from "@/composables/useBibParser";
import { Button, SegmentedControl } from "@/components/dashboard/shared";

const props = defineProps({
  sections: { type: Array, default: () => [] },
  references: { type: Array, default: () => [] },
});
const emit = defineEmits(["update:sections", "update:references", "parsed"]);
const { parseMarkdown, parseDocx, autoParse } = useContentParser();
const { parseBibFile } = useBibParser();
const sources = [
  { value: "paste", label: "Paste text" },
  {
    value: "markdown",
    label: "Markdown",
    accept: ".md,.markdown,.txt",
    hint: "Choose a Markdown or plain text file.",
  },
  {
    value: "docx",
    label: "Word",
    accept: ".docx",
    hint: "Choose a Word document (.docx).",
  },
  {
    value: "bibliography",
    label: "Bibliography",
    accept: ".bib,.ris",
    hint: "Add a BibTeX (.bib) or RIS (.ris) file exported from your reference manager.",
  },
];
const active = ref("paste");
const source = computed(() =>
  sources.find((item) => item.value === active.value)
);
const text = ref("");
const lastParsed = ref("");
const busy = ref(false);
const error = ref("");
const message = ref("");
const hasContent = computed(() => props.sections.length > 0);
const changed = computed(
  () =>
    active.value === "paste" &&
    text.value.trim().length > 0 &&
    text.value !== lastParsed.value
);
const ready = computed(() => hasContent.value && !busy.value && !changed.value);
defineExpose({ hasContent, ready });

function changeSource(value) {
  if (busy.value) return;
  active.value = value;
  error.value = "";
  message.value = "";
}

// Keep a successful import intact when a second file fails. A bibliography
// is independent of the chapter body and never replaces it.
async function readContent(file) {
  if (busy.value || (active.value !== "paste" && !file)) return;
  const type = active.value;
  busy.value = true;
  error.value = "";
  message.value = "";
  try {
    if (type === "bibliography") {
      const references = await parseBibFile(file);
      if (!references.length)
        throw new Error("No references were found in this file.");
      emit("update:references", references);
      emit("parsed", { type, filename: file.name, references });
      message.value = "Bibliography imported.";
    } else {
      let result;
      if (type === "paste") result = await autoParse(text.value);
      else if (type === "markdown")
        result = await parseMarkdown(await file.text());
      else result = await parseDocx(file);
      if (!result.sections.length)
        throw new Error(
          "No sections found. Add a heading and some text, then try again."
        );
      emit("update:sections", result.sections);
      emit("parsed", { type, filename: file?.name, ...result });
      lastParsed.value = type === "paste" ? text.value : "";
      message.value = "Ready to review the chapter structure.";
    }
  } catch (err) {
    error.value =
      err.message ||
      "We couldn’t read this content. Check the format and try again.";
  } finally {
    busy.value = false;
  }
}
function selectFile(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (file) readContent(file);
}
</script>

<template>
  <div class="wizard-step-import">
    <div class="step-header">
      <h2>Import content</h2>
      <Button
        as="a"
        to="/templates/chapter-template.md"
        download="chapter-template.md"
        size="sm"
        variant="outline"
        >Download template ↓</Button
      >
    </div>
    <SegmentedControl
      :model-value="active"
      :options="sources"
      aria-label="Import method"
      @update:model-value="changeSource"
    />
    <template v-if="active === 'paste'">
      <label for="chapter-content">Chapter text</label>
      <p id="format-hint">
        Use ## before each section heading. Mark citations with [^1] or [1].
      </p>
      <textarea
        id="chapter-content"
        v-model="text"
        class="paste-textarea"
        aria-describedby="format-hint"
        :disabled="busy"
        placeholder="## Introduction&#10;Paste your opening paragraphs here…&#10;&#10;## Next section"
        rows="10"
        @input="
          message = '';
          error = '';
        "
      />
      <Button
        class="parse-btn"
        :disabled="!changed"
        :loading="busy"
        @click="readContent()"
      >
        {{ hasContent ? "Replace chapter text" : "Parse content" }}
      </Button>
    </template>
    <label v-else class="upload-zone" :key="source.value">
      <strong>{{ source.hint }}</strong>
      <span v-if="hasContent && active !== 'bibliography'"
        >Importing a file will replace your chapter text.</span
      >
      <input
        type="file"
        :accept="source.accept"
        :disabled="busy"
        @change="selectFile"
      />
    </label>
    <p v-if="error" role="alert">{{ error }}</p>
    <div role="status">
      <p v-if="busy">Reading content…</p>
      <p v-else-if="hasContent || references.length" class="import-summary">
        {{ sections.length }}
        {{ sections.length === 1 ? "section" : "sections" }} ·
        {{ references.length }}
        {{ references.length === 1 ? "reference" : "references" }}
        <span v-if="message">{{ message }}</span>
        <span v-else-if="changed">Parse your changes before continuing.</span>
      </p>
    </div>
  </div>
</template>

<style scoped>
.wizard-step-import {
  max-width: 48rem;
  margin: auto;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1rem;
  justify-items: start;
}
.step-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  width: 100%;
  gap: 0.75rem;
}
h2 {
  font: 500 var(--ui-size-20)/1.2 var(--font-body);
  margin: 0;
}
label {
  font-weight: 500;
}
p,
.upload-zone span {
  margin: 0;
  color: rgb(var(--color-mute));
  font-size: var(--ui-size-14);
}
#format-hint {
  margin-top: -0.75rem;
}
textarea,
.upload-zone {
  width: 100%;
  background: rgb(var(--color-bg));
  color: rgb(var(--color-ink));
  padding: 1rem;
  border: 1px solid rgb(var(--color-ink) / 0.3);
}
textarea {
  resize: vertical;
  font: var(--ui-size-16)/1.6 var(--font-mono);
}
textarea:focus-visible,
input:focus-visible {
  outline: 2px solid rgb(var(--color-ink));
  outline-offset: 2px;
}
textarea::placeholder {
  color: rgb(var(--color-mute));
}
.upload-zone {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.75rem;
  padding: clamp(1rem, 4vw, 2rem);
  border-style: dashed;
}
.upload-zone input {
  min-width: 0;
  max-width: 100%;
  font-size: var(--ui-size-14);
}
input::file-selector-button {
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
  margin-right: 0.75rem;
  padding: 0.75rem 1rem;
  cursor: pointer;
  border: 0;
}
.import-summary {
  color: rgb(var(--color-ink));
  border-left: 3px solid rgb(var(--color-accent));
  padding-left: 0.75rem;
}
.import-summary span {
  display: block;
}
[role="alert"] {
  color: color-mix(in srgb, #dc2626 45%, rgb(var(--color-ink)));
}
@media (max-width: 540px) {
  .wizard-step-import .segmented {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    width: 100%;
  }
}
</style>
