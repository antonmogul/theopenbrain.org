<script setup>
// Bordered token surface card (SettingsView .bordered-card / .rows-card).
// `interactive` makes the whole card one control: a button for the keyboard
// and for screen readers, unless `as` already is one (OPENBRAIN-67). Keep
// other controls out of an interactive card.
import { computed } from "vue";
import { pressableAttrs, pressOnKey } from "./pressable.js";
const props = defineProps({
  padding: { type: String, default: "md" }, // none | sm | md | lg
  interactive: { type: Boolean, default: false },
  as: { type: String, default: "div" },
});
const emit = defineEmits(["click"]);
const tag = computed(() => props.as);
const asButton = computed(
  () => props.interactive && !["a", "button"].includes(props.as)
);
const onKeydown = (event) =>
  asButton.value && pressOnKey(event, (e) => emit("click", e));
</script>

<template>
  <component
    :is="tag"
    class="base-card"
    :class="[`p-${padding}`, { interactive }]"
    v-bind="pressableAttrs(asButton)"
    @click="interactive && $emit('click', $event)"
    @keydown="onKeydown"
  >
    <div v-if="$slots.header" class="card-header"><slot name="header" /></div>
    <slot />
    <div v-if="$slots.footer" class="card-footer"><slot name="footer" /></div>
  </component>
</template>

<style scoped>
.base-card {
  min-width: 0;
  overflow-wrap: anywhere;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  background: rgb(var(--color-paper));
  color: rgb(var(--color-ink));
  text-align: left;
  transition: border-color 0.12s ease;
}
.p-none {
  padding: 0;
}
.p-sm {
  padding: 12px;
}
.p-md {
  padding: 20px;
}
.p-lg {
  padding: 28px;
}
.interactive {
  cursor: pointer;
}
.interactive:hover {
  border-color: rgb(var(--color-ink) / 0.35);
}
.interactive:focus-visible {
  outline: 2px solid rgb(var(--color-ink));
  outline-offset: 2px;
}
.card-header {
  border-bottom: 1px solid rgb(var(--color-line));
  margin: -20px -20px 16px;
  padding: 16px 20px;
}
.card-footer {
  border-top: 1px solid rgb(var(--color-line));
  margin: 16px -20px -20px;
  padding: 16px 20px;
}
</style>
