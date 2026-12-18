<script setup>
// Big-number stat: value + label, optional delta + icon.
// Replaces MetricCard. Delta tone maps to semantic tokens (not hardcoded green/red).
// A tile given a click handler is a control: it becomes a button for the
// keyboard and for screen readers, and `pressed` says whether the filter it
// sets is the one that is on (OPENBRAIN-67).
import { computed, useAttrs } from "vue";
import DashboardNavIcon from "./DashboardNavIcon.vue";
import PreviewTag from "./PreviewTag.vue";
import { pressableAttrs, pressOnKey } from "./pressable.js";
const attrs = useAttrs();
const clickable = computed(() => typeof attrs.onClick === "function");
const onKeydown = (event) =>
  clickable.value && pressOnKey(event, (e) => attrs.onClick(e));
const props = defineProps({
  icon: { type: String, default: "" },
  label: { type: String, required: true },
  value: { type: [String, Number], default: "" },
  prefix: { type: String, default: "" },
  suffix: { type: String, default: "" },
  delta: { type: Number, default: null },
  deltaLabel: { type: String, default: "" },
  tone: { type: String, default: "auto" }, // auto | accent | complete | warn | mute
  preview: { type: Boolean, default: false },
  pressed: { type: Boolean, default: undefined },
});
const display = computed(() => {
  if (props.preview) return "—";
  return typeof props.value === "number"
    ? props.value.toLocaleString()
    : props.value;
});
const deltaTone = computed(() => {
  if (props.tone !== "auto") return props.tone;
  if (props.delta == null) return "mute";
  return props.delta >= 0 ? "complete" : "warn";
});
</script>

<template>
  <div
    class="stat pad"
    :class="{ clickable }"
    v-bind="pressableAttrs(clickable)"
    :aria-pressed="clickable && pressed !== undefined ? pressed : undefined"
    @keydown="onKeydown"
  >
    <DashboardNavIcon v-if="icon" class="metric-icon" :name="icon" />
    <span class="stat-value"
      >{{ prefix }}{{ display }}{{ preview ? "" : suffix }}</span
    >
    <span class="stat-label">{{ label }} <PreviewTag v-if="preview" /></span>
    <span
      v-if="delta != null && !preview"
      class="stat-delta"
      :class="`t-${deltaTone}`"
    >
      {{ delta >= 0 ? "+" : "" }}{{ delta }}% {{ deltaLabel }}
    </span>
  </div>
</template>

<style scoped>
.stat.pad {
  padding: clamp(0.875rem, 1.55vw, 1.625rem);
  position: relative;
  min-width: 0;
  overflow-wrap: anywhere;
}
.metric-icon {
  margin-bottom: 0.875rem;
  color: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
}
.clickable:not([aria-pressed])::after {
  content: "↗";
  position: absolute;
  top: 0.65rem;
  right: 0.875rem;
  color: rgb(var(--color-mute));
}
.stat.clickable:hover,
.stat.clickable[aria-pressed="true"] {
  background: rgb(var(--color-accent) / 0.08);
}
.stat.clickable:not([aria-pressed]) {
  padding-right: 2rem;
}
.stat.clickable {
  cursor: pointer;
}
.stat.clickable:focus-visible {
  outline: 2px solid rgb(var(--color-ink));
  outline-offset: 2px;
}
.stat-value {
  display: block;
  font-family: var(--font-body);
  font-size: clamp(1.5rem, 2.3vw, 2rem);
  font-variant-numeric: tabular-nums;
  font-weight: 500;
  line-height: 1;
  letter-spacing: -0.01em;
  color: rgb(var(--color-ink));
}
.stat-label {
  display: block;
  font-family: var(--font-body);
  font-size: var(--ui-size-14);
  color: rgb(var(--color-mute));
  margin-top: 6px;
}
.stat-delta {
  display: block;
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  margin-top: 6px;
}
.t-complete {
  color: rgb(var(--color-complete));
}
.t-warn {
  color: rgb(var(--color-warn));
}
.t-accent {
  color: rgb(var(--color-accent));
}
.t-mute {
  color: rgb(var(--color-mute));
}
</style>
