<script setup>
// Remote searches debounce by default. Local filters can opt into immediate results.
import { onBeforeUnmount, ref, watch } from "vue";
const props = defineProps({
  modelValue: { type: String, default: "" },
  placeholder: { type: String, default: "Search…" },
  debounce: { type: Number, default: 300 },
  /** The field's accessible name; the placeholder when none is given. */
  ariaLabel: { type: String, default: "" },
});
const emit = defineEmits(["update:modelValue", "search"]);
const localValue = ref(props.modelValue);
let debounceTimer = null;
onBeforeUnmount(() => clearTimeout(debounceTimer));
watch(
  () => props.modelValue,
  (v) => {
    clearTimeout(debounceTimer);
    localValue.value = v;
  }
);
function publish() {
  emit("update:modelValue", localValue.value);
  emit("search", localValue.value);
}
function handleInput(e) {
  localValue.value = e.target.value;
  clearTimeout(debounceTimer);
  if (props.debounce <= 0) publish();
  else debounceTimer = setTimeout(publish, props.debounce);
}
function clear() {
  clearTimeout(debounceTimer);
  localValue.value = "";
  publish();
}
</script>

<template>
  <div class="search">
    <svg
      class="search-icon"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
    <input
      type="text"
      :value="localValue"
      :placeholder="placeholder"
      :aria-label="ariaLabel || placeholder"
      class="search-input"
      @keydown.esc.stop="clear"
      @input="handleInput"
    />
    <button
      v-if="localValue"
      type="button"
      class="search-clear"
      aria-label="Clear"
      @click="clear"
    >
      ✕
    </button>
  </div>
</template>

<style scoped>
.search {
  position: relative;
  display: flex;
  align-items: center;
}
.search-icon {
  position: absolute;
  left: 12px;
  color: rgb(var(--color-mute));
  pointer-events: none;
}
.search-input {
  width: 100%;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: rgb(var(--color-paper));
  padding: 9px 42px 9px 36px;
  min-height: 44px;
  min-width: 0;
  font-family: var(--font-body);
  font-size: var(--ui-size-16);
  color: rgb(var(--color-ink));
  outline: none;
  transition: border-color 0.12s ease;
}
.search-input::placeholder {
  color: rgb(var(--color-mute));
}
.search-input:focus {
  border-color: rgb(var(--color-ink));
  outline: 1px solid rgb(var(--color-ink));
}
.search-clear {
  position: absolute;
  right: 1px;
  width: 2.5rem;
  height: calc(100% - 2px);
  border: 0;
  background: rgb(var(--color-paper));
  color: rgb(var(--color-mute));
  cursor: pointer;
  font-size: var(--ui-size-13);
  line-height: 1;
}
.search-clear:hover {
  color: rgb(var(--color-ink));
}
</style>
