<script setup>
import { computed, ref, watch } from "vue";
import { BaseModal, Button, FormField } from "@/components/dashboard/shared";

const props = defineProps({
  position: { type: Object, default: null },
  busy: Boolean,
});
const emit = defineEmits(["close", "move"]);
const destination = ref(null);
watch(
  () => props.position,
  (p) => (destination.value = p?.index ?? null),
  { immediate: true }
);
const options = computed(() => props.position?.options || []);
const from = computed(() => props.position?.index);
const source = computed(() =>
  options.value.find((o) => o.index === from.value)
);
const target = computed(() =>
  options.value.find((o) => o.index === destination.value)
);
const valid = computed(
  () =>
    source.value &&
    target.value &&
    destination.value !== from.value &&
    !props.busy
);
function label(o) {
  const prefix =
    o.index === from.value
      ? "Current position"
      : o.index < from.value
        ? "Before"
        : "After";
  return `${o.index + 1}. ${prefix} · ${o.label}`;
}
function submit() {
  if (valid.value) emit("move", destination.value);
}
</script>

<template>
  <BaseModal
    :model-value="!!position"
    title="Move block"
    size="lg"
    @close="$emit('close')"
  >
    <form v-if="position" class="move-form" @submit.prevent="submit">
      <p class="move-context">{{ position.section }} · Block {{ from + 1 }}</p>
      <p class="move-source">{{ source?.label }}</p>
      <FormField
        label="New position"
        hint="Choose a position within this group of blocks."
      >
        <select v-model="destination" :disabled="busy">
          <option
            v-for="option of options"
            :key="option.index"
            :value="option.index"
          >
            {{ label(option) }}
          </option>
        </select>
      </FormField>
      <div v-if="options.length > 2" class="move-ends">
        <button
          type="button"
          @click="destination = options[0].index"
          :disabled="busy || destination === options[0].index"
        >
          ↑ Move to start
        </button>
        <button
          type="button"
          @click="destination = options.at(-1).index"
          :disabled="busy || destination === options.at(-1).index"
        >
          ↓ Move to end
        </button>
      </div>
      <p role="status" class="move-result">
        <template v-if="valid"
          >Place <strong>{{ destination < from ? "before" : "after" }}</strong>
          {{ target.label }}</template
        >
      </p>
    </form>
    <template #footer>
      <Button variant="ghost" size="sm" @click="$emit('close')">Cancel</Button>
      <Button size="sm" :disabled="!valid" @click="submit">Move block</Button>
    </template>
  </BaseModal>
</template>

<style scoped>
.move-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  overflow-wrap: anywhere;
  font: 1rem/1.5 var(--font-ui);
}
.move-form p {
  margin: 0;
}
.move-context {
  font: 500 0.75rem/1.4 var(--font-mono);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgb(var(--color-mute));
}
.move-source {
  border-left: 3px solid rgb(var(--color-accent));
  padding: 10px 14px;
  background: rgb(var(--color-bg));
}
.move-form select {
  min-width: 0;
  text-overflow: ellipsis;
}
.move-ends {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
}
.move-ends button {
  font: 500 0.875rem/1.4 var(--font-ui);
  padding: 7px 4px;
  color: inherit;
  background: none;
  cursor: pointer;
}
.move-ends button:hover:not(:disabled) {
  text-decoration: underline;
}
.move-ends button:disabled {
  opacity: 0.5;
  cursor: default;
}
.move-result {
  font-size: 0.9375rem;
}
.move-result:empty {
  display: none;
}
</style>
