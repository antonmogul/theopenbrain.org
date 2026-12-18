<script setup>
// Numbered-eyebrow section header: "NN · Title" → h2 → subtitle. Optional
// right-aligned actions slot and preview marker. Extracted from SettingsView.
import PreviewTag from "./PreviewTag.vue";
defineProps({
  eyebrow: { type: String, default: "" },
  title: { type: String, required: true },
  subtitle: { type: String, default: "" },
  preview: { type: Boolean, default: false },
});
</script>

<template>
  <header class="section-header">
    <div class="header-row">
      <div class="header-text">
        <p v-if="eyebrow" class="eyebrow">
          {{ eyebrow }} <PreviewTag v-if="preview" />
        </p>
        <h2>{{ title }}</h2>
      </div>
      <div v-if="$slots.actions" class="header-actions">
        <slot name="actions" />
      </div>
    </div>
    <p v-if="subtitle || $slots.default" class="subtitle">
      <slot>{{ subtitle }}</slot>
    </p>
  </header>
</template>

<style scoped>
.section-header {
  margin-bottom: 0;
}
/* Actions drop under the title when both don't fit (two upload buttons ran
   off a phone's right edge, OPENBRAIN-67). */
.header-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.header-text {
  min-width: 0;
}
.header-actions {
  flex: none;
  max-width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding-top: 4px;
}
.eyebrow {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  text-transform: uppercase;
  letter-spacing: 0.12em;
  color: rgb(var(--color-mute));
  display: flex;
  gap: 0.65rem;
  align-items: center;
  margin: 0 0 0.625rem;
}
.eyebrow::before {
  content: "";
  width: 1.625rem;
  height: 3px;
  background: rgb(var(--color-accent));
}
h2 {
  font-family: var(--font-body);
  font-size: clamp(1.875rem, 3.2vw, 2.875rem);
  font-weight: 500;
  line-height: 1.1;
  letter-spacing: -0.035em;
  margin: 0;
}
.subtitle {
  font-family: var(--font-body);
  font-size: var(--ui-size-16);
  line-height: 1.5;
  color: rgb(var(--color-mute));
  margin: 8px 0 0;
  max-width: 40rem;
}
</style>
