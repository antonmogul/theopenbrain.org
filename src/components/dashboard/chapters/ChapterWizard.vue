<script setup>
import { computed, inject, onMounted, ref, watch } from "vue";
import {
  matchedRouteKey,
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
} from "vue-router";
import { askToConfirm } from "@/composables/useConfirm";
import { notify } from "@/composables/useNotice";
import { importChapter } from "@/services/api/chapterImport";
import { authedRequest } from "@/services/api/client";
import { Button } from "@/components/dashboard/shared";
// Wizard step components
import WizardStepMeta from "./WizardStepMeta.vue";
import WizardStepImport from "./WizardStepImport.vue";
import WizardStepStructure from "./WizardStepStructure.vue";
import WizardStepReview from "./WizardStepReview.vue";

const props = defineProps({ userId: { type: String, default: null } });
const emit = defineEmits(["back", "created"]);
const currentStep = ref(1);
const panel = ref(null);
watch(
  currentStep,
  () => {
    panel.value?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  },
  { flush: "post" }
);
const steps = [
  { number: 1, label: "Details" },
  { number: 2, label: "Import" },
  { number: 3, label: "Structure" },
  { number: 4, label: "Review" },
];

const meta = ref({
  title: "",
  description: "",
  ramp: null,
  slug: "",
  order_index: null,
});

const sections = ref([]);
const references = ref([]);
const creating = ref(false);
const createError = ref(null);
const createdChapter = ref(null);
const importStep = ref(null);
const orderError = ref(false);
const edited = ref(false);

async function loadNextOrder() {
  orderError.value = false;
  try {
    // Only the next number is needed here. Do not read every paragraph
    // again or replace an order the author entered during the request.
    const rows = await authedRequest(
      "modules?select=order_index&order=order_index.desc&limit=1"
    );
    if (meta.value.order_index == null)
      meta.value.order_index = (rows[0]?.order_index ?? 0) + 1;
  } catch {
    orderError.value = true;
  }
}

onMounted(loadNextOrder);

// A new wizard instance owns this draft. Keep it in memory until the
// author saves it, or explicitly agrees to leave the page.
const unsaved = computed(() => edited.value && !createdChapter.value);
function warnOnUnload(event) {
  event.preventDefault();
  event.returnValue = "";
}
watch(unsaved, (dirty, _, onCleanup) => {
  if (!dirty) return;
  window.addEventListener("beforeunload", warnOnUnload);
  onCleanup(() => window.removeEventListener("beforeunload", warnOnUnload));
});
function canLeave() {
  if (!unsaved.value || !props.userId) return true;
  if (creating.value) {
    notify("Please wait for your chapter to finish saving.");
    return false;
  }
  return askToConfirm({
    title: "Discard this chapter?",
    message:
      "Your chapter details, imported text and references haven’t been saved.",
    confirmLabel: "Discard chapter",
    cancelLabel: "Keep editing",
  });
}
// Component stories and isolated tests may render outside RouterView.
if (inject(matchedRouteKey, null)?.value) {
  onBeforeRouteLeave(canLeave);
  onBeforeRouteUpdate(
    (to) => to.query.section === "chapter-wizard" || canLeave()
  );
}

const canGoNext = computed(() => {
  switch (currentStep.value) {
    case 1:
      return (
        !!meta.value.title.trim() &&
        !!meta.value.slug &&
        Number.isInteger(meta.value.order_index) &&
        meta.value.order_index >= 0
      );
    case 2:
      return importStep.value?.ready === true;
    case 3:
      return sections.value.length > 0;
    case 4:
      return !creating.value;
    default:
      return false;
  }
});

function nextStep() {
  if (currentStep.value < 4 && canGoNext.value) {
    currentStep.value++;
  }
}

function previousStep() {
  if (currentStep.value > 1) {
    currentStep.value--;
  }
}

function goToStep(step) {
  if (step < currentStep.value) currentStep.value = step;
}

async function createChapter() {
  if (creating.value || createdChapter.value || !props.userId) return;
  creating.value = true;
  createError.value = null;

  try {
    // One all-or-nothing import (OPENBRAIN-78): bulk inserts, and a failure
    // removes whatever was created instead of leaving half a chapter.
    const chapter = await importChapter({
      meta: meta.value,
      sections: sections.value,
      references: references.value,
      userId: props.userId,
    });

    createdChapter.value = chapter;

    emit("created");
  } catch (err) {
    createError.value =
      err.userMessage || "We couldn’t create the chapter. Please try again.";
    console.error("Chapter creation error:", err);
  } finally {
    creating.value = false;
  }
}
</script>

<template>
  <section class="section">
    <div class="wizard-head-row">
      <Button
        variant="ghost"
        size="sm"
        :disabled="creating"
        @click="$emit('back')"
        >← Back to chapters</Button
      >
      <h2 class="wizard-title">New chapter</h2>
    </div>

    <!-- Stepper -->
    <div class="wizard-stepper" role="group" aria-label="New chapter steps">
      <button
        v-for="step in steps"
        :key="step.number"
        type="button"
        class="wizard-step"
        :aria-current="currentStep === step.number ? 'step' : undefined"
        :disabled="step.number > currentStep || creating || !!createdChapter"
        :class="{
          active: currentStep === step.number,
          completed: currentStep > step.number,
          clickable: step.number <= currentStep,
        }"
        @click="goToStep(step.number)"
      >
        <span class="wizard-step-num">
          <template v-if="currentStep > step.number">&#10003;</template>
          <template v-else>{{ step.number }}</template>
        </span>
        <span class="wizard-step-label">{{ step.label }}</span>
      </button>
    </div>

    <!-- Step content -->
    <div ref="panel" class="wizard-content" tabindex="-1">
      <WizardStepMeta
        v-show="currentStep === 1"
        v-model="meta"
        @update:model-value="edited = true"
      />
      <p
        v-if="currentStep === 1 && orderError && meta.order_index == null"
        role="alert"
      >
        We couldn’t load the next chapter number. Enter the order above or
        <Button variant="outline" size="sm" @click="loadNextOrder"
          >Try again</Button
        >
      </p>
      <KeepAlive>
        <WizardStepImport
          v-if="currentStep === 2"
          ref="importStep"
          v-model:sections="sections"
          v-model:references="references"
        />
      </KeepAlive>
      <WizardStepStructure
        v-if="currentStep === 3"
        :sections="sections"
        :references="references"
        @update:sections="sections = $event"
        @update:references="references = $event"
      />
      <WizardStepReview
        v-if="currentStep === 4"
        :meta="meta"
        :sections="sections"
        :references="references"
        :creating="creating"
        :create-error="createError"
        :created-chapter="createdChapter"
        @create="createChapter"
      />
    </div>

    <!-- Footer nav -->
    <div v-if="!createdChapter" class="wizard-footer">
      <Button
        v-if="currentStep > 1"
        :disabled="creating"
        variant="outline"
        size="sm"
        @click="previousStep"
        >Back</Button
      >
      <div class="wizard-footer-spacer" />
      <Button
        v-if="currentStep < 4"
        variant="solid"
        size="sm"
        :disabled="!canGoNext"
        @click="nextStep"
      >
        Continue
      </Button>
    </div>

    <div v-if="createdChapter" class="wizard-footer">
      <div class="wizard-footer-spacer" />
      <Button variant="solid" size="sm" @click="$emit('back')"
        >View chapters</Button
      >
    </div>
  </section>
</template>

<style scoped>
@import "@/styles/dashboard-layout.css";
/* ============ CHAPTER WIZARD ============ */
.wizard-head-row {
  flex-wrap: wrap;
  display: flex;
  align-items: center;
  gap: 16px;
}
.wizard-title {
  font-family: var(--font-body);
  font-size: 1.5rem;
  font-weight: 500;
  color: rgb(var(--color-ink));
  margin: 0;
}
.wizard-stepper {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr));
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-line));
  padding: 1rem;
  align-items: flex-start;
  gap: 12px;
}
.wizard-step {
  min-height: 44px;
  display: flex;
  align-items: center;
  gap: 10px;
  background: transparent;
  border: 0;
  padding: 0;
  cursor: default;
  font-family: var(--font-body);
}
.wizard-step.clickable {
  cursor: pointer;
}
.wizard-step-num {
  width: 30px;
  height: 30px;
  border-radius: 999px;
  display: grid;
  place-items: center;
  flex: none;
  border: 1px solid rgb(var(--color-line));
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  color: rgb(var(--color-mute));
  transition:
    background-color 0.12s ease,
    border-color 0.12s ease;
}
.wizard-step.active .wizard-step-num {
  border-color: rgb(var(--color-accent));
  /* The number is text: the hue deepened with ink, over 7 : 1. */
  color: color-mix(
    in srgb,
    rgb(var(--color-accent)) 55%,
    rgb(var(--color-ink))
  );
}
.wizard-step.completed .wizard-step-num {
  background: rgb(var(--color-ink));
  border-color: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
}
.wizard-step-label {
  font-size: 0.875rem;
  color: rgb(var(--color-mute));
}
.wizard-step.active .wizard-step-label,
.wizard-step.completed .wizard-step-label {
  color: rgb(var(--color-ink));
}
.wizard-content {
  background: rgb(var(--color-paper));
  padding: clamp(1.25rem, 3vw, 2.5rem);
  border: 1px solid rgb(var(--color-line));
}
.wizard-content:focus {
  outline: none;
}
.wizard-content :deep(.wizard-step-meta) {
  max-width: 46rem;
  margin-inline: auto;
}
.wizard-footer {
  flex-wrap: wrap;
  display: flex;
  align-items: center;
  gap: 12px;
  padding-top: 16px;
  border-top: 1px solid rgb(var(--color-line));
}
.wizard-footer-spacer {
  flex: 1;
}
</style>
