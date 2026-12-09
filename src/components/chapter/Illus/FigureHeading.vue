<script setup>
// The record heading for figures whose artwork does not own a toolbar.
// Keep the label identical to the shell, rail and search; never number a
// placement or infer its number from an animation key.
import { computed } from "vue";
import { railFigureLabel } from "@/helper/railFigure";
const props = defineProps({
  record: { type: Object, required: true },
  ground: { type: String, default: "paper" },
});
const label = computed(() => railFigureLabel(props.record));
</script>

<template>
  <div v-if="label" class="figure-heading" :class="`figure-heading--${ground}`">
    <span class="figure-heading__label">{{ label }}</span>
    <span class="figure-heading__title">{{ record.title }}</span>
  </div>
</template>

<style scoped>
/* History's toolbar dimensions, with its leading icon's space reserved.
   The label is in the chapter's colour at the step that reads on the
   ground (index.css --figure-label-*, OPENBRAIN-82), and the label and the
   title are one size, the figure shell's. */
.figure-heading {
  --heading-ink: var(--color-ink);
  --heading-accent: var(--figure-label-paper);
  flex: none;
  display: grid;
  grid-template-columns: 3.125rem minmax(0, 1fr);
  gap: 0.5rem;
  align-items: start;
  width: 100%;
  padding: 1.875rem 0.875rem 1.875rem 2.25rem;
  font-family: var(--font-mono);
  line-height: 1.3;
  text-align: left;
  color: rgb(var(--heading-ink));
  background: rgb(var(--color-bg));
}
.figure-heading--dark,
.figure-pane--dark .figure-heading {
  --heading-ink: 255 255 255;
  --heading-accent: var(--figure-label-dark);
  background: rgb(var(--color-dark-surface));
}
/* In the pane the row is on the figures' ground (OPENBRAIN-86); in a widget
   band (`ground="dark"`) it stays on the band's dark surface. */
.figure-pane--dark .figure-heading {
  background: rgb(var(--color-figure-ground));
}
.figure-pane--paper .figure-heading {
  background: rgb(var(--color-bg));
  --heading-ink: var(--color-ink);
  --heading-accent: var(--figure-label-paper);
}
.figure-heading__label {
  color: var(--heading-accent);
  font-size: var(--figure-bar-size);
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.figure-heading__title {
  min-width: 0;
  font-size: var(--figure-bar-size);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
</style>
