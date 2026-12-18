<script setup>
// Labeled field wrapper: mono uppercase label + control slot + hint/error.
// Slotted inputs get the .input chrome via :deep so callers pass bare elements.
defineProps({
  label: { type: String, default: "" },
  hint: { type: String, default: "" },
  error: { type: String, default: "" },
  required: { type: Boolean, default: false },
});
</script>

<template>
  <label class="field">
    <span v-if="label" class="field-label">
      {{ label }}<span v-if="required" class="req" aria-hidden="true"> *</span>
    </span>
    <slot />
    <span v-if="error" class="field-error">{{ error }}</span>
    <span v-else-if="hint" class="field-hint">{{ hint }}</span>
  </label>
</template>

<style scoped>
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.field-label {
  font: 500 var(--ui-size-14)/1.4 var(--font-body);
  color: rgb(var(--color-ink));
}
/* Magenta as text is under 4.5 : 1 here; deepened with ink it is over 7 : 1,
   as the filter chips and badges are (OPENBRAIN-72). */
.req {
  color: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
}
.field-hint {
  font-family: var(--font-body);
  font-size: var(--ui-size-13);
  color: rgb(var(--color-mute));
  margin-top: 4px;
  line-height: 1.45;
}
.field-error {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  color: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
  margin-top: 4px;
}

/* Style slotted native controls consistently (boxed token input). */
.field :deep(input),
.field :deep(select),
.field :deep(textarea) {
  width: 100%;
  border: 1px solid rgb(var(--color-ink) / 0.3);
  border-radius: var(--radius-control);
  background: rgb(var(--color-paper));
  padding: 10px 12px;
  font-family: var(--font-body);
  font-size: var(--ui-size-16);
  min-height: 44px;
  color: rgb(var(--color-ink));
  outline: none;
  transition: border-color 0.12s ease;
}
.field :deep(input:focus),
.field :deep(select:focus),
.field :deep(textarea:focus) {
  border-color: rgb(var(--color-ink));
  outline: 1px solid rgb(var(--color-ink));
}
.field :deep(textarea) {
  line-height: 1.5;
  resize: vertical;
}
/* Read-only values (settings' email) read as not editable. */
.field :deep(input[readonly]),
.field :deep(textarea[readonly]) {
  color: rgb(var(--color-mute));
}
</style>
