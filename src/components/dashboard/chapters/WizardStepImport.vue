<script setup>
/**
 * WizardStepImport — Step 2: Import Content
 *
 * Four import methods: paste text, upload markdown, upload DOCX, upload bibliography.
 * Also provides a "Download Template" link.
 */
import { ref, computed } from "vue";
import { useContentParser } from "@/composables/useContentParser";
import { useBibParser } from "@/composables/useBibParser";

const props = defineProps({
  sections: { type: Array, default: () => [] },
  references: { type: Array, default: () => [] },
});

const emit = defineEmits(["update:sections", "update:references", "parsed"]);

const activeTab = ref("paste");
const pasteContent = ref("");
const importStatus = ref(null); // null | 'parsing' | 'success' | 'error'
const importMessage = ref("");

const { parseMarkdown, parseDocx, autoParse } = useContentParser();
const { parseBibFile } = useBibParser();

// File input refs
const mdFileInput = ref(null);
const docxFileInput = ref(null);
const bibFileInput = ref(null);

const tabs = [
  { id: "paste", label: "Paste Text", icon: "clipboard" },
  { id: "markdown", label: "Upload .md", icon: "file-text" },
  { id: "docx", label: "Upload .docx", icon: "file" },
  { id: "bibliography", label: "Bibliography", icon: "book-open" },
];

async function handlePaste() {
  if (!pasteContent.value.trim()) return;
  importStatus.value = "parsing";
  try {
    const result = await autoParse(pasteContent.value);
    emit("update:sections", result.sections);
    emit("parsed", { type: "paste", ...result });
    importStatus.value = "success";
    importMessage.value = `Detected ${result.sections.length} section(s)`;
  } catch (err) {
    importStatus.value = "error";
    importMessage.value = err.message;
  }
}

async function handleMarkdownUpload(event) {
  const file = event.target.files[0];
  if (!file) return;
  importStatus.value = "parsing";
  try {
    const content = await file.text();
    const result = await parseMarkdown(content);
    emit("update:sections", result.sections);
    emit("parsed", { type: "markdown", filename: file.name, ...result });
    importStatus.value = "success";
    importMessage.value = `Parsed "${file.name}" — ${result.sections.length} section(s)`;
  } catch (err) {
    importStatus.value = "error";
    importMessage.value = err.message;
  }
}

async function handleDocxUpload(event) {
  const file = event.target.files[0];
  if (!file) return;
  importStatus.value = "parsing";
  try {
    const result = await parseDocx(file);
    emit("update:sections", result.sections);
    emit("parsed", { type: "docx", filename: file.name, ...result });
    importStatus.value = "success";
    importMessage.value = `Converted "${file.name}" — ${result.sections.length} section(s)`;
  } catch (err) {
    importStatus.value = "error";
    importMessage.value = err.message;
  }
}

async function handleBibUpload(event) {
  const file = event.target.files[0];
  if (!file) return;
  importStatus.value = "parsing";
  try {
    const refs = await parseBibFile(file);
    emit("update:references", refs);
    emit("parsed", {
      type: "bibliography",
      filename: file.name,
      references: refs,
    });
    importStatus.value = "success";
    importMessage.value = `Parsed ${refs.length} reference(s) from "${file.name}"`;
  } catch (err) {
    importStatus.value = "error";
    importMessage.value = err.message;
  }
}

function downloadTemplate() {
  const link = document.createElement("a");
  link.href = "/templates/chapter-template.md";
  link.download = "chapter-template.md";
  link.click();
}

const hasContent = computed(() => props.sections.length > 0);

defineExpose({ hasContent });
</script>

<template>
  <div class="wizard-step-import">
    <div class="step-header">
      <div class="step-header-row">
        <div>
          <h2 class="step-title">Import Content</h2>
          <p class="step-description">
            Paste text, upload a file, or import a bibliography.
          </p>
        </div>
        <button class="template-btn" @click="downloadTemplate">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          Download Template
        </button>
      </div>
    </div>

    <!-- Tab Navigation -->
    <div class="import-tabs">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        class="import-tab"
        :class="{ active: activeTab === tab.id }"
        @click="activeTab = tab.id"
      >
        {{ tab.label }}
      </button>
    </div>

    <!-- Tab Content -->
    <div class="tab-content">
      <!-- Paste Text -->
      <div v-if="activeTab === 'paste'" class="paste-tab">
        <textarea
          v-model="pasteContent"
          class="paste-textarea"
          placeholder="Paste your chapter content here...

Use ## headings to define sections:

## Introduction
Your introduction text here...

## Main Content
More paragraphs here...

Citations use [^1] or [1] notation."
          rows="16"
        />
        <button
          class="parse-btn"
          :disabled="!pasteContent.trim() || importStatus === 'parsing'"
          @click="handlePaste"
        >
          {{ importStatus === "parsing" ? "Parsing..." : "Parse Content" }}
        </button>
      </div>

      <!-- Upload Markdown -->
      <div v-if="activeTab === 'markdown'" class="upload-tab">
        <div class="upload-zone" @click="mdFileInput?.click()">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
          >
            <path
              d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
            />
            <polyline points="14 2 14 8 20 8" />
            <line x1="12" y1="18" x2="12" y2="12" />
            <line x1="9" y1="15" x2="15" y2="15" />
          </svg>
          <p class="upload-text">Click to upload a Markdown file</p>
          <p class="upload-hint">.md files accepted</p>
        </div>
        <input
          ref="mdFileInput"
          type="file"
          accept=".md,.markdown,.txt"
          style="display: none"
          @change="handleMarkdownUpload"
        />
      </div>

      <!-- Upload DOCX -->
      <div v-if="activeTab === 'docx'" class="upload-tab">
        <div class="upload-zone" @click="docxFileInput?.click()">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
          >
            <path
              d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
            />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
            <polyline points="10 9 9 9 8 9" />
          </svg>
          <p class="upload-text">Click to upload a Word document</p>
          <p class="upload-hint">.docx files accepted</p>
        </div>
        <input
          ref="docxFileInput"
          type="file"
          accept=".docx"
          style="display: none"
          @change="handleDocxUpload"
        />
      </div>

      <!-- Upload Bibliography -->
      <div v-if="activeTab === 'bibliography'" class="upload-tab">
        <div class="upload-zone" @click="bibFileInput?.click()">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
          >
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
            <path
              d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"
            />
          </svg>
          <p class="upload-text">Click to upload a bibliography file</p>
          <p class="upload-hint">
            .bib (BibTeX) or .ris (RIS) files — exported from Zotero, Mendeley,
            etc.
          </p>
        </div>
        <input
          ref="bibFileInput"
          type="file"
          accept=".bib,.ris"
          style="display: none"
          @change="handleBibUpload"
        />
      </div>
    </div>

    <!-- Import Status -->
    <div v-if="importStatus" class="import-status" :class="importStatus">
      <span v-if="importStatus === 'parsing'" class="status-icon spinning"
        >&#8987;</span
      >
      <span v-else-if="importStatus === 'success'" class="status-icon"
        >&#10003;</span
      >
      <span v-else class="status-icon">&#10007;</span>
      {{ importMessage }}
    </div>
  </div>
</template>

<style scoped>
.wizard-step-import {
  max-width: 760px;
}

.step-header {
  margin-bottom: 1.5rem;
}

.step-header-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1.25rem;
}

.step-title {
  font-family: "IBM Plex Sans", sans-serif;
  font-size: var(--ui-size-20);
  font-weight: 600;
  color: rgb(var(--color-ink));
  margin: 0 0 0.5rem;
}

.step-description {
  font-family: "IBM Plex Sans", sans-serif;
  font-size: var(--ui-size-14);
  color: rgb(var(--color-mute));
  margin: 0;
}

.template-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.5rem 1rem;
  background: transparent;
  border: 1px solid rgb(var(--color-ink) / 0.18);
  border-radius: var(--radius-control);
  color: rgb(var(--color-ink) / 0.7);
  font-family: "IBM Plex Mono", monospace;
  font-size: var(--ui-size-12);
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
}

.template-btn:hover {
  border-color: rgb(151, 71, 255);
  color: rgb(var(--color-ink));
}

/* Tabs */
.import-tabs {
  display: flex;
  /* Four tabs are 30px wider than a 390px screen: they wrap (OPENBRAIN-72). */
  flex-wrap: wrap;
  gap: 0;
  border-bottom: 1px solid rgb(var(--color-line));
  margin-bottom: 1.5rem;
}

.import-tab {
  padding: 0.75rem 1.25rem;
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  color: rgb(var(--color-mute));
  font-family: "IBM Plex Mono", monospace;
  font-size: var(--ui-size-13);
  cursor: pointer;
  transition: all 0.2s;
}

.import-tab:hover {
  color: rgb(var(--color-ink));
}

/* The current tab's words are ink: violet on the page was 4.13 : 1. The
   violet stays as the line under it. */
.import-tab.active {
  color: rgb(var(--color-ink));
  border-bottom-color: rgb(151, 71, 255);
}

/* Paste Tab */
.paste-textarea {
  width: 100%;
  background: rgb(var(--color-bg));
  border: 1px solid rgb(var(--color-ink) / 0.18);
  border-radius: var(--radius-control);
  padding: 1rem;
  font-family: "IBM Plex Mono", monospace;
  font-size: var(--ui-size-13);
  line-height: 1.8;
  color: rgb(var(--color-ink));
  resize: vertical;
  min-height: 300px;
}

.paste-textarea:focus {
  outline: none;
  border-color: rgb(151, 71, 255);
}

.paste-textarea::placeholder {
  color: rgb(var(--color-mute));
}

.parse-btn {
  margin-top: 1rem;
  padding: 0.75rem 2rem;
  background: rgb(151, 71, 255);
  border: none;
  border-radius: var(--radius-control);
  color: white;
  font-family: "IBM Plex Mono", monospace;
  font-size: var(--ui-size-14);
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
}

.parse-btn:hover:not(:disabled) {
  background: rgb(var(--color-dark-surface));
  color: white;
}

.parse-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

/* Upload Zone */
.upload-zone {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  padding: 3rem 1.5rem;
  border: 2px dashed rgb(var(--color-ink) / 0.18);
  border-radius: var(--radius-control);
  cursor: pointer;
  transition: all 0.2s;
  color: rgb(var(--color-mute));
}

.upload-zone:hover {
  border-color: rgb(151, 71, 255);
  background: rgba(151, 71, 255, 0.03);
  color: rgb(var(--color-ink) / 0.7);
}

.upload-text {
  font-family: "IBM Plex Sans", sans-serif;
  font-size: var(--ui-size-15);
  color: rgb(var(--color-ink) / 0.7);
  margin: 0;
}

.upload-hint {
  font-family: "IBM Plex Mono", monospace;
  font-size: var(--ui-size-12);
  color: rgb(var(--color-mute));
  margin: 0;
}

/* Status */
.import-status {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 1.25rem;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-control);
  font-family: "IBM Plex Mono", monospace;
  font-size: var(--ui-size-13);
}

/* The words are the hue deepened with ink: on its own pale ground the green
   was 2.8 : 1 and the violet 3.7 : 1 (OPENBRAIN-72). */
.import-status.success {
  background: rgba(34, 197, 94, 0.08);
  color: color-mix(in srgb, #16a34a 50%, rgb(var(--color-ink)));
  border: 1px solid rgba(34, 197, 94, 0.2);
}

.import-status.error {
  background: rgba(239, 68, 68, 0.08);
  color: color-mix(in srgb, #dc2626 60%, rgb(var(--color-ink)));
  border: 1px solid rgba(239, 68, 68, 0.2);
}

.import-status.parsing {
  background: rgba(151, 71, 255, 0.08);
  color: color-mix(in srgb, rgb(151, 71, 255) 55%, rgb(var(--color-ink)));
  border: 1px solid rgba(151, 71, 255, 0.2);
}

.status-icon {
  font-size: var(--ui-size-14);
}

.status-icon.spinning {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
</style>
