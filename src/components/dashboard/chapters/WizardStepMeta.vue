<script setup>
/**
 * WizardStepMeta — Step 1: Title & Metadata
 *
 * Collects chapter title, description, subject (the chapter's colour ramp),
 * slug, and order_index.
 * Slug auto-generates from title but is editable.
 */
import { computed } from "vue";
import { toSlug } from "@/helper/general";
import { RAMPS, RAMP_NAMES } from "@/helper/chapterTheme";

const props = defineProps({
  modelValue: {
    type: Object,
    required: true,
  },
});

const emit = defineEmits(["update:modelValue"]);

const meta = computed(() => props.modelValue);

function updateField(field, value) {
  emit("update:modelValue", { ...props.modelValue, [field]: value });
}

// Auto-generate slug when title changes (unless manually edited)
let slugManuallyEdited = false;

// One update for the title and the slug it makes. As two, the second was
// built from the props as they were before the first (a prop only changes
// when the parent renders again), so it put the old title back: every key
// typed into Title was wiped and Continue never came on (OPENBRAIN-72).
function onTitleInput(e) {
  const title = e.target.value;
  emit("update:modelValue", {
    ...props.modelValue,
    title,
    ...(slugManuallyEdited ? {} : { slug: toSlug(title) }),
  });
}

function onSlugInput(e) {
  slugManuallyEdited = true;
  updateField("slug", toSlug(e.target.value));
}
</script>

<template>
  <div class="wizard-step-meta">
    <div class="step-header">
      <h2 class="step-title">Chapter details</h2>
      <p class="step-description">
        Set the title and basic information for your new chapter.
      </p>
    </div>

    <div class="form-fields">
      <div class="form-group">
        <label class="form-label" for="chapter-title">
          Title
          <span class="required">*</span>
        </label>
        <input
          id="chapter-title"
          type="text"
          class="form-input"
          placeholder="e.g. Foundations of Neuroscience"
          :value="meta.title"
          @input="onTitleInput"
          required
          autofocus
        />
      </div>

      <div class="form-group">
        <label class="form-label" for="chapter-description">
          Description
          <span class="optional">(optional)</span>
        </label>
        <textarea
          id="chapter-description"
          class="form-textarea"
          placeholder="Brief description of this chapter's content..."
          :value="meta.description"
          @input="updateField('description', $event.target.value)"
          rows="3"
        />
      </div>

      <!-- Subject sets the chapter's colour (opener title, TOC numbers,
           section badges). Without one it falls back to neutral. -->
      <fieldset class="form-group ramp-group">
        <legend class="form-label">Subject</legend>
        <div class="ramp-options">
          <label
            v-for="key in RAMPS"
            :key="key"
            class="ramp-option"
            :class="{ selected: meta.ramp === key }"
            :data-chapter="key"
          >
            <input
              type="radio"
              name="chapter-ramp"
              class="ramp-radio"
              :value="key"
              :checked="meta.ramp === key"
              @change="updateField('ramp', key)"
            />
            <span class="ramp-swatch" aria-hidden="true" />
            <span class="ramp-name">{{ RAMP_NAMES[key] }}</span>
          </label>
        </div>
      </fieldset>

      <div class="form-row">
        <div class="form-group">
          <label class="form-label" for="chapter-slug"> URL slug </label>
          <div class="slug-preview">
            <span class="slug-prefix">/chapter/{{ meta.order_index }}/</span>
            <input
              id="chapter-slug"
              required
              type="text"
              class="form-input slug-input"
              :value="meta.slug"
              @input="onSlugInput"
            />
          </div>
          <span
            v-if="meta.title.trim() && !meta.slug"
            class="help"
            role="status"
            >Enter a URL slug with letters or numbers.</span
          >
        </div>

        <div class="form-group form-group-narrow">
          <label class="form-label" for="chapter-order"> Order </label>
          <input
            id="chapter-order"
            type="number"
            class="form-input"
            :value="meta.order_index"
            @input="
              updateField(
                'order_index',
                $event.target.value === '' ? null : $event.target.valueAsNumber
              )
            "
            min="0"
            required
          />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ramp-group {
  border: 0;
  padding: 0;
  margin-inline: 0;
}
.ramp-options {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.ramp-option {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px 6px 8px;
  border: 1px solid rgb(var(--color-ink) / 0.18);
  border-radius: var(--radius-control);
  font-size: var(--ui-size-13);
  color: rgb(var(--color-ink));
  cursor: pointer;
}
.ramp-option.selected {
  border-color: rgb(var(--color-chapter));
  background: rgb(var(--color-chapter) / 0.1);
}
.ramp-option:focus-within {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 2px;
}
.ramp-radio {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
}
.ramp-swatch {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: rgb(var(--color-chapter));
}
.wizard-step-meta {
  max-width: 640px;
}

.step-header {
  margin-bottom: 2rem;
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

.form-fields {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  flex: 1;
  /* An input's own minimum width must not push the row past the column. */
  min-width: 0;
}

.form-group-narrow {
  max-width: 120px;
}

.form-row {
  display: flex;
  gap: 1.25rem;
  align-items: flex-start;
}
/* On a phone the slug and the order share no row: side by side they were
   60px wider than a 390px screen (OPENBRAIN-72). */
@media (max-width: 479px) {
  .form-row {
    flex-direction: column;
    align-items: stretch;
  }
}

.form-label {
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  font-weight: 500;
  color: rgb(var(--color-ink) / 0.7);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.required {
  color: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
}

.optional {
  color: rgb(var(--color-mute));
  font-weight: 400;
  text-transform: none;
}

.form-input {
  background: rgb(var(--color-bg));
  border: 1px solid rgb(var(--color-ink) / 0.18);
  border-radius: var(--radius-control);
  padding: 0.75rem 1rem;
  font-family: var(--font-body);
  font-size: var(--ui-size-15);
  color: rgb(var(--color-ink));
  transition: border-color 0.2s;
}

.form-input:focus {
  outline: none;
  border-color: rgb(var(--color-accent));
}

.form-input::placeholder {
  color: rgb(var(--color-mute));
}

.form-textarea {
  background: rgb(var(--color-bg));
  border: 1px solid rgb(var(--color-ink) / 0.18);
  border-radius: var(--radius-control);
  padding: 0.75rem 1rem;
  font-family: var(--font-body);
  font-size: var(--ui-size-15);
  color: rgb(var(--color-ink));
  resize: vertical;
  min-height: 80px;
  transition: border-color 0.2s;
}

.form-textarea:focus {
  outline: none;
  border-color: rgb(var(--color-accent));
}

.form-textarea::placeholder {
  color: rgb(var(--color-mute));
}

.slug-preview {
  display: flex;
  align-items: center;
  background: rgb(var(--color-bg));
  border: 1px solid rgb(var(--color-ink) / 0.18);
  border-radius: var(--radius-control);
  overflow: hidden;
}

.slug-prefix {
  padding: 0.75rem 0 0.75rem 1rem;
  font-family: var(--font-mono);
  font-size: var(--ui-size-13);
  color: rgb(var(--color-mute));
  white-space: nowrap;
}

.slug-input {
  flex: 1;
  min-width: 0;
  border: none;
  border-radius: 0;
  background: transparent;
  padding-left: 0;
}

.slug-input:focus {
  border-color: transparent;
}

.slug-preview:focus-within {
  border-color: rgb(var(--color-accent));
}
.help {
  font-size: var(--ui-size-13);
  color: rgb(var(--color-mute));
}
</style>
