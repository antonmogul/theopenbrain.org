<script setup>
/**
 * WizardStepStructure — Step 3: Preview & Adjust Structure
 *
 * Shows detected sections as a tree, allows renaming, reordering,
 * deleting sections, moving paragraphs, and previewing references.
 */
import { computed } from "vue";

const props = defineProps({
  sections: { type: Array, default: () => [] },
  references: { type: Array, default: () => [] },
});

const emit = defineEmits(["update:sections", "update:references"]);

// Stats
const sectionCount = computed(() => props.sections.length);

const paragraphCount = computed(() =>
  props.sections.reduce((sum, s) => sum + s.paragraphs.length, 0)
);

const wordCount = computed(() =>
  props.sections.reduce(
    (sum, s) =>
      sum +
      s.paragraphs.reduce((pSum, p) => {
        const text = p.content_text || "";
        return pSum + text.split(/\s+/).filter(Boolean).length;
      }, 0),
    0
  )
);

const readingTime = computed(() => Math.ceil(wordCount.value / 200));

// Section operations
function renameSection(index, newTitle) {
  const updated = [...props.sections];
  updated[index] = { ...updated[index], title: newTitle };
  emit("update:sections", updated);
}

function moveSection(index, direction) {
  const newIndex = index + direction;
  if (newIndex < 0 || newIndex >= props.sections.length) return;
  const updated = [...props.sections];
  const temp = updated[index];
  updated[index] = updated[newIndex];
  updated[newIndex] = temp;
  // Recalculate order_index
  updated.forEach((s, i) => {
    s.order_index = i;
  });
  emit("update:sections", updated);
}

function deleteSection(index) {
  const updated = props.sections.filter((_, i) => i !== index);
  updated.forEach((s, i) => {
    s.order_index = i;
  });
  emit("update:sections", updated);
}

function getBlockPreview(paragraph) {
  if (!paragraph.content || !paragraph.content.blocks) return "";
  return paragraph.content.blocks
    .map((block) => {
      if (block.type === "heading") return `[H${block.level}] ${block.content}`;
      if (block.type === "text") return block.content;
      if (block.type === "list")
        return `[List: ${block.items?.length || 0} items]`;
      if (block.type === "blockquote")
        return `[Quote] ${block.content?.substring(0, 60)}...`;
      if (block.type === "code") return `[Code block]`;
      if (block.type === "image") return `[Image: ${block.alt || "no alt"}]`;
      if (block.type === "citation_ref") return `[${block.number}]`;
      return block.content || "";
    })
    .join(" ")
    .substring(0, 120);
}
</script>

<template>
  <div class="wizard-step-structure">
    <div class="step-header">
      <h2 class="step-title">Preview structure</h2>
      <p class="step-description">
        Review and adjust your chapter's sections and content.
      </p>
    </div>

    <!-- Stats Bar -->
    <div class="stats-bar">
      <div class="stat">
        <span class="stat-value">{{ sectionCount }}</span>
        <span class="stat-label">Sections</span>
      </div>
      <div class="stat">
        <span class="stat-value">{{ paragraphCount }}</span>
        <span class="stat-label">Paragraphs</span>
      </div>
      <div class="stat">
        <span class="stat-value">{{ wordCount.toLocaleString() }}</span>
        <span class="stat-label">Words</span>
      </div>
      <div class="stat">
        <span class="stat-value">{{ readingTime }} min</span>
        <span class="stat-label">Reading time</span>
      </div>
      <div v-if="references.length > 0" class="stat">
        <span class="stat-value">{{ references.length }}</span>
        <span class="stat-label">References</span>
      </div>
    </div>

    <!-- Empty State -->
    <div v-if="sections.length === 0" class="empty-state">
      <p>No content imported yet. Go back to Step 2 to import content.</p>
    </div>

    <!-- Section Tree -->
    <div v-else class="section-tree">
      <div
        v-for="(section, sIndex) in sections"
        :key="sIndex"
        class="section-node"
      >
        <div class="section-header">
          <div class="section-title-group">
            <span class="section-number">{{ sIndex + 1 }}</span>
            <input
              class="section-title-input"
              :value="section.title"
              :aria-label="`Section ${sIndex + 1} title`"
              @change="renameSection(sIndex, $event.target.value)"
            />
          </div>
          <div class="section-actions">
            <span class="paragraph-count"
              >{{ section.paragraphs.length }}
              {{
                section.paragraphs.length === 1 ? "paragraph" : "paragraphs"
              }}</span
            >
            <button
              class="icon-btn"
              :disabled="sIndex === 0"
              title="Move up"
              :aria-label="`Move section ${sIndex + 1}, ${section.title}, up`"
              @click="moveSection(sIndex, -1)"
            >
              &#8593;
            </button>
            <button
              class="icon-btn"
              :disabled="sIndex === sections.length - 1"
              title="Move down"
              :aria-label="`Move section ${sIndex + 1}, ${section.title}, down`"
              @click="moveSection(sIndex, 1)"
            >
              &#8595;
            </button>
            <button
              class="icon-btn delete"
              title="Delete section"
              :aria-label="`Delete section ${sIndex + 1}, ${section.title}`"
              @click="deleteSection(sIndex)"
            >
              &#10005;
            </button>
          </div>
        </div>

        <!-- Paragraph previews -->
        <div class="paragraph-list">
          <div
            v-for="(para, pIndex) in section.paragraphs"
            :key="pIndex"
            class="paragraph-preview"
            :class="{ subsection: para.is_subsection_header }"
          >
            <span class="para-index">{{ pIndex + 1 }}</span>
            <span class="para-text">{{
              getBlockPreview(para) || "(empty)"
            }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- References Preview -->
    <div v-if="references.length > 0" class="references-section">
      <h3 class="references-title">References</h3>
      <ol class="references-list">
        <li v-for="ref in references" :key="ref.number" class="reference-item">
          <span class="ref-authors">{{ ref.authors }}</span>
          <span v-if="ref.year" class="ref-year">({{ ref.year }})</span>
          <span class="ref-title">{{ ref.title }}</span>
          <span v-if="ref.journal" class="ref-journal">{{ ref.journal }}</span>
          <span v-if="ref.doi" class="ref-doi"> DOI: {{ ref.doi }} </span>
        </li>
      </ol>
    </div>
  </div>
</template>

<style scoped>
.wizard-step-structure {
  max-width: 800px;
}

.step-header {
  margin-bottom: 1.5rem;
}

.step-title {
  font-family: var(--font-body);
  font-size: var(--ui-size-20);
  font-weight: 600;
  color: rgb(var(--color-ink));
  margin: 0 0 0.5rem;
}

.step-description {
  font-family: var(--font-body);
  font-size: var(--ui-size-14);
  color: rgb(var(--color-mute));
  margin: 0;
}

/* Stats */
.stats-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem 1.5rem;
  padding: 1rem 1.25rem;
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  margin-bottom: 1.5rem;
}

@media (max-width: 540px) {
  .stats-bar {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
    padding: 1rem;
  }
}

.stat {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
}

.stat-value {
  font-family: var(--font-mono);
  font-size: var(--ui-size-18);
  font-weight: 600;
  color: rgb(var(--color-ink));
}

.stat-label {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  color: rgb(var(--color-mute));
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

/* Empty State */
.empty-state {
  padding: 2.5rem;
  text-align: center;
  color: rgb(var(--color-mute));
  font-family: var(--font-body);
  font-size: var(--ui-size-14);
  border: 1px dashed rgb(var(--color-ink) / 0.18);
  border-radius: var(--radius-control);
}

/* Section Tree */
.section-tree {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.section-node {
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  overflow: hidden;
}

/* On a phone the title takes the first line and the count and buttons the
   second: on one line the Delete button was pushed out of the card
   (OPENBRAIN-72). */
.section-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.75rem 1rem;
  background: rgb(var(--color-bg));
  border-bottom: 1px solid rgb(var(--color-line));
}

.section-title-group {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex: 1 1 14rem;
  min-width: 0;
}

.section-number {
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  color: rgb(var(--color-ink));
  background: rgb(var(--color-accent) / 0.14);
  padding: 0.1875rem 0.5rem;
  border-radius: var(--radius-control);
}

.section-title-input {
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  padding: 0.25rem 0.5rem;
  font-family: var(--font-body);
  font-size: var(--ui-size-15);
  font-weight: 500;
  color: rgb(var(--color-ink));
  flex: 1;
  min-width: 0;
  transition: border-color 0.2s;
}

.section-title-input:hover,
.section-title-input:focus {
  border-color: rgb(var(--color-ink) / 0.18);
  outline: none;
}
/* The keyboard's place has to show: the hover border alone is 1.3 : 1. */
.section-title-input:focus-visible {
  border-color: rgb(var(--color-ink));
}

.section-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-left: auto;
}

.paragraph-count {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  color: rgb(var(--color-mute));
  margin-right: 0.5rem;
  white-space: nowrap;
}

.icon-btn {
  display: flex;
  flex: none; /* a long title squeezed these to 21px wide on a phone */
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  background: transparent;
  border: 1px solid rgb(var(--color-ink) / 0.18);
  border-radius: var(--radius-control);
  color: rgb(var(--color-mute));
  font-size: var(--ui-size-12);
  cursor: pointer;
  transition: all 0.2s;
}

.icon-btn:hover:not(:disabled) {
  border-color: rgb(var(--color-mute) / 0.6);
  color: rgb(var(--color-ink));
}

.icon-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}
@media (pointer: coarse) {
  .icon-btn {
    width: 44px;
    height: 44px;
  }
}

.icon-btn.delete:hover:not(:disabled) {
  border-color: rgba(239, 68, 68, 0.5);
  color: #ef4444;
}

/* Paragraph List */
.paragraph-list {
  max-height: 240px;
  overflow-y: auto;
}

.paragraph-preview {
  display: flex;
  align-items: flex-start;
  gap: 0.625rem;
  padding: 0.5rem 1rem;
  border-bottom: 1px solid rgb(var(--color-line));
}

.paragraph-preview.subsection {
  padding-left: 2rem;
}

.paragraph-preview:last-child {
  border-bottom: none;
}

.para-index {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  color: rgb(var(--color-mute));
  min-width: 24px;
}

.para-text {
  font-family: var(--font-body);
  font-size: var(--ui-size-13);
  color: rgb(var(--color-mute));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* References */
.references-section {
  margin-top: 2rem;
  padding-top: 1.5rem;
  border-top: 1px solid rgb(var(--color-line));
}

.references-title {
  font-family: var(--font-body);
  font-size: var(--ui-size-16);
  font-weight: 600;
  color: rgb(var(--color-ink));
  margin: 0 0 1rem;
}

.references-list {
  list-style: decimal;
  padding-left: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
}

.reference-item {
  font-family: var(--font-body);
  font-size: var(--ui-size-13);
  color: rgb(var(--color-ink) / 0.7);
  line-height: 1.6;
}

.ref-authors {
  font-weight: 500;
  color: rgb(var(--color-ink));
}

.ref-year {
  color: rgb(var(--color-mute));
  margin: 0 0.25rem;
}

.ref-title {
  font-style: italic;
}

.ref-journal {
  color: rgb(var(--color-mute));
}

.ref-journal::before {
  content: ". ";
}

.ref-doi {
  color: rgb(var(--color-mute));
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
}

.ref-doi::before {
  content: " — ";
}
</style>
