<script setup>
const props = defineProps({
  modelValue: { type: String, required: true },
  options: { type: Array, required: true },
  ariaLabel: { type: String, default: "" },
});
const emit = defineEmits(["update:modelValue"]);
function onKey(event, index) {
  const length = props.options.length;
  const targets = {
    ArrowRight: (index + 1) % length,
    ArrowDown: (index + 1) % length,
    ArrowLeft: (index + length - 1) % length,
    ArrowUp: (index + length - 1) % length,
    Home: 0,
    End: length - 1,
  };
  const next = targets[event.key];
  if (typeof next !== "number") return;
  event.preventDefault();
  event.currentTarget.parentElement.children[next].focus();
  emit("update:modelValue", props.options[next].value);
}
</script>

<template>
  <div class="segmented" role="radiogroup" :aria-label="ariaLabel">
    <button
      v-for="(opt, index) in options"
      :key="opt.value"
      type="button"
      role="radio"
      :tabindex="
        modelValue === opt.value ||
        (!index && !options.some((o) => o.value === modelValue))
          ? 0
          : -1
      "
      @keydown="onKey($event, index)"
      :aria-checked="modelValue === opt.value"
      class="segment"
      :class="{ selected: modelValue === opt.value }"
      @click="$emit('update:modelValue', opt.value)"
    >
      {{ opt.label }}
    </button>
  </div>
</template>

<style scoped>
.segmented {
  display: inline-flex;
  flex-wrap: wrap;
  max-width: 100%;
  background: rgb(var(--color-bg));
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  padding: 0.1875rem;
  gap: 0.125rem;
}

.segment {
  padding: 0.375rem 0.75rem;
  min-height: 2.25rem;
  flex: auto;
  font-size: var(--ui-size-13);
  background: transparent;
  border: none;
  border-radius: var(--radius-control);
  color: rgb(var(--color-mute));
  cursor: pointer;
  transition:
    background 0.15s,
    color 0.15s;
}

.segment:hover {
  color: rgb(var(--color-ink));
}

.segment.selected {
  background: rgb(var(--color-paper));
  color: rgb(var(--color-ink));
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.08);
}

.segment:focus-visible {
  outline: 2px solid rgb(var(--color-accent));
  outline-offset: 2px;
}
</style>
