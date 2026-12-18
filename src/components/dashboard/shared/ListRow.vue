<script setup>
// label + hint on the left, action on the right; optional left media. Bottom
// hairline. Extracted from SettingsAccountSection .rows-card .row.
// `interactive` makes the row one control, a button for the keyboard and for
// screen readers (OPENBRAIN-67).
import { pressableAttrs, pressOnKey } from "./pressable.js";
const props = defineProps({
  label: { type: String, default: "" },
  hint: { type: String, default: "" },
  interactive: { type: Boolean, default: false },
  divider: { type: Boolean, default: true },
});
const emit = defineEmits(["click"]);
const onKeydown = (event) =>
  props.interactive && pressOnKey(event, (e) => emit("click", e));
</script>

<template>
  <div
    class="list-row"
    :class="{ interactive, divider }"
    v-bind="pressableAttrs(interactive)"
    @click="interactive && $emit('click', $event)"
    @keydown="onKeydown"
  >
    <div v-if="$slots.media" class="row-media"><slot name="media" /></div>
    <div class="row-text">
      <div class="row-label">
        <slot name="label">{{ label }}</slot>
      </div>
      <div v-if="hint || $slots.hint" class="row-hint">
        <slot name="hint">{{ hint }}</slot>
      </div>
    </div>
    <div v-if="$slots.default || $slots.action" class="row-action">
      <slot name="action"><slot /></slot>
    </div>
  </div>
</template>

<style scoped>
.list-row {
  display: flex;
  align-items: center;
  gap: clamp(8px, 1vw, 16px);
  padding: 14px 0;
}
.list-row.divider:not(:last-child) {
  border-bottom: 1px solid rgb(var(--color-line));
}
.list-row.interactive {
  cursor: pointer;
}
.list-row.interactive:hover {
  background: rgb(var(--color-ink) / 0.03);
}
.list-row.interactive:focus-visible {
  outline: 2px solid rgb(var(--color-ink));
  outline-offset: -2px;
}
.row-media {
  flex: none;
}
.row-text {
  flex: 1;
  min-width: 0;
}
.row-label {
  font-weight: 500;
  font-family: var(--font-body);
  font-size: var(--ui-size-15);
  color: rgb(var(--color-ink));
}
.row-hint {
  font-family: var(--font-body);
  font-size: var(--ui-size-13);
  color: rgb(var(--color-mute));
  margin-top: 2px;
  line-height: 1.45;
}
.row-action {
  flex: none;
  max-width: 45%;
}
</style>
