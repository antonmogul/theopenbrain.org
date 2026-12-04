<script setup>
import { ref, computed, nextTick, onMounted, useId } from "vue";
import { useCodeLabs } from "@/composables/useCodeLabs";
import CodeEditor from "@/components/lab/CodeEditor.vue";
import CodeOutput from "@/components/lab/CodeOutput.vue";
import TestResults from "@/components/lab/TestResults.vue";

const props = defineProps({
  labId: { type: String, required: true },
});

const emit = defineEmits(["close"]);

const {
  currentLab,
  userCode,
  executionResult,
  loading,
  executing,
  error,
  hasTestCases,
  passedAllTests,
  bestScore,
  loadLab,
  executeCode,
  resetCode,
  showSolution,
} = useCodeLabs();

const showingSolution = ref(false);
const activeTab = ref("output");

onMounted(async () => {
  if (props.labId) {
    await loadLab(props.labId);
  }
});

async function handleRun() {
  await executeCode();
  if (hasTestCases.value && executionResult.value?.testResults?.length > 0) {
    activeTab.value = "tests";
  }
}

// Reset and Solution both replace what the student has written, so both ask
// first, in the lab page's words (LabView, OPENBRAIN-67). Reset was a browser
// confirm; Solution did not ask at all (OPENBRAIN-74).
//
// The question is a row inside the panel, not the app's ConfirmDialog: this
// panel lives in DemoModal, which sits above every other dialog and keeps
// Tab inside itself, so a dialog opened from here would be behind it and out
// of reach. `pending` is "reset" | "solution" | null.
const QUESTIONS = {
  reset: {
    title: "Start again?",
    message:
      "Your code goes back to the starter code. What you have written is lost.",
    confirmLabel: "Reset my code",
  },
  solution: {
    title: "Show the solution?",
    message: "The solution replaces what you have written.",
    confirmLabel: "Show solution",
  },
};
const pending = ref(null);
const question = computed(() => QUESTIONS[pending.value] || null);
const keepButton = ref(null);
const askId = useId();
let asker = null;

// Focus goes to "Keep my code", the safe answer, and back to the button
// that asked once the question is answered.
function ask(kind, event) {
  asker = event?.currentTarget || null;
  pending.value = kind;
  nextTick(() => keepButton.value?.focus());
}
function answered() {
  pending.value = null;
  const back = asker;
  asker = null;
  // "Solution" is disabled once the solution is showing: Reset is beside it.
  nextTick(() => (back?.disabled ? null : back?.focus?.()));
}

function confirmPending() {
  const kind = pending.value;
  if (kind === "reset") {
    resetCode();
    showingSolution.value = false;
  } else if (kind === "solution") {
    const solution = showSolution();
    if (solution) {
      showingSolution.value = true;
      userCode.value = solution;
    }
  }
  answered();
}

const failedTestCount = computed(() => {
  if (!executionResult.value?.testResults) return 0;
  return executionResult.value.testResults.filter((t) => !t.passed).length;
});
</script>

<template>
  <div class="lab-panel">
    <!-- Loading -->
    <div v-if="loading" class="state-center">
      <div class="spinner"></div>
      <p>Loading lab...</p>
    </div>

    <!-- Error -->
    <div v-else-if="error" class="state-center">
      <p class="error-text">{{ error }}</p>
      <button @click="emit('close')" class="action-btn">Close</button>
    </div>

    <!-- Lab content -->
    <div v-else class="lab-content">
      <!-- Toolbar -->
      <div class="lab-toolbar">
        <div class="toolbar-left">
          <h3 class="lab-title">{{ currentLab?.title || "Lab" }}</h3>
          <span v-if="currentLab?.difficulty" class="difficulty-badge">{{
            currentLab.difficulty
          }}</span>
        </div>
        <div class="toolbar-right">
          <span
            v-if="bestScore !== null"
            class="best-score"
            :class="bestScore >= 100 ? 'perfect' : ''"
          >
            Best: {{ bestScore }}%
          </span>
          <button
            type="button"
            :disabled="executing"
            class="action-btn secondary"
            @click="ask('reset', $event)"
          >
            Reset
          </button>
          <button
            v-if="currentLab?.show_solution"
            type="button"
            :disabled="executing || showingSolution"
            class="action-btn secondary"
            @click="ask('solution', $event)"
          >
            Solution
          </button>
          <button
            @click="handleRun"
            :disabled="executing || !userCode.trim()"
            class="action-btn run"
          >
            {{ executing ? "Running..." : "Run" }}
          </button>
        </div>
      </div>

      <!-- Reset and Solution ask first, here in the panel -->
      <div
        v-if="question"
        class="lab-confirm"
        role="alertdialog"
        :aria-labelledby="`${askId}-title`"
        :aria-describedby="`${askId}-text`"
        data-testid="lab-confirm"
        @keydown.esc.stop.prevent="answered"
      >
        <p class="lab-confirm-text">
          <strong :id="`${askId}-title`">{{ question.title }}</strong>
          <span :id="`${askId}-text`">{{ question.message }}</span>
        </p>
        <div class="lab-confirm-actions">
          <button
            ref="keepButton"
            type="button"
            class="action-btn secondary"
            @click="answered"
          >
            Keep my code
          </button>
          <button type="button" class="action-btn warn" @click="confirmPending">
            {{ question.confirmLabel }}
          </button>
        </div>
      </div>

      <!-- Instructions -->
      <div v-if="currentLab?.instructions" class="instructions">
        <p>{{ currentLab.instructions }}</p>
      </div>

      <!-- Solution warning -->
      <div v-if="showingSolution" class="solution-warning">
        Viewing solution code. Click "Reset" to return to your code.
      </div>

      <!-- Editor + Output -->
      <div class="lab-grid">
        <div class="editor-col">
          <CodeEditor
            v-model="userCode"
            language="python"
            min-height="320px"
            :readonly="executing"
          />
        </div>

        <div class="output-col">
          <div v-if="hasTestCases" class="output-tabs">
            <button
              @click="activeTab = 'output'"
              class="tab-btn"
              :class="{ active: activeTab === 'output' }"
            >
              Output
            </button>
            <button
              @click="activeTab = 'tests'"
              class="tab-btn"
              :class="{ active: activeTab === 'tests' }"
            >
              Tests
              <span
                v-if="executionResult?.testResults && failedTestCount > 0"
                class="badge fail"
                >{{ failedTestCount }}</span
              >
              <span
                v-else-if="executionResult?.testResults && passedAllTests"
                class="badge pass"
                >&#10003;</span
              >
            </button>
          </div>

          <CodeOutput
            v-if="activeTab === 'output' || !hasTestCases"
            :result="executionResult"
            :loading="executing"
          />

          <TestResults
            v-else-if="activeTab === 'tests' && executionResult?.testResults"
            :results="executionResult.testResults"
            :passed="passedAllTests"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.lab-panel {
  min-height: 400px;
  background: #111827;
  border-radius: var(--radius-control);
  color: #e5e7eb;
  margin: -32px;
  padding: 24px;
  font-size: var(--ui-size-16);
}

.state-center {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 300px;
  gap: 0.625rem;
  color: #9ca3af;
}

.spinner {
  width: 32px;
  height: 32px;
  border: 3px solid #374151;
  border-top-color: #8b5cf6;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.error-text {
  color: #f87171;
  font-weight: 500;
}

/* Toolbar */
.lab-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.46875rem;
  margin-bottom: 0.625rem;
}

.toolbar-left {
  display: flex;
  align-items: center;
  gap: 0.46875rem;
}

.lab-title {
  font-family: "IBM Plex Sans", sans-serif;
  font-size: var(--ui-size-18);
  font-weight: 600;
  color: white;
  margin: 0;
}

.difficulty-badge {
  font-size: 0.46875rem;
  padding: 0.078125rem 0.3125rem;
  background: #374151;
  color: #9ca3af;
  border-radius: var(--radius-control);
}

.toolbar-right {
  display: flex;
  align-items: center;
  gap: 0.3125rem;
}

.best-score {
  font-size: 0.5078125rem;
  font-weight: 500;
  padding: 0.15625rem 0.390625rem;
  border-radius: var(--radius-control);
  background: rgba(234, 179, 8, 0.15);
  color: #fbbf24;
}

.best-score.perfect {
  background: rgba(34, 197, 94, 0.15);
  color: #4ade80;
}

/* Buttons */
.action-btn {
  padding: 0.3125rem 0.625rem;
  border-radius: var(--radius-control);
  font-size: 0.5078125rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s;
  border: none;
}

.action-btn.secondary {
  background: #1f2937;
  color: #d1d5db;
}

.action-btn.secondary:hover:not(:disabled) {
  background: #374151;
}

.action-btn.run {
  background: #16a34a;
  color: white;
}

.action-btn.run:hover:not(:disabled) {
  background: #15803d;
}

.action-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Instructions */
.instructions {
  background: #1f2937;
  border: 1px solid #374151;
  border-radius: var(--radius-control);
  padding: 0.625rem;
  margin-bottom: 0.625rem;
}

.instructions p {
  margin: 0;
  font-size: 0.5859375rem;
  color: #d1d5db;
  white-space: pre-line;
  line-height: 1.5;
}

.solution-warning {
  background: rgba(234, 179, 8, 0.1);
  border: 1px solid rgba(234, 179, 8, 0.3);
  border-radius: var(--radius-control);
  padding: 0.46875rem 0.625rem;
  margin-bottom: 0.625rem;
  font-size: 0.546875rem;
  color: #fbbf24;
}

/* The question Reset and Solution ask (OPENBRAIN-74), in the panel's own
   amber. Its controls are full size: the rest of the panel's are not yet. */
.lab-confirm {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  background: rgba(234, 179, 8, 0.1);
  border: 1px solid rgba(234, 179, 8, 0.3);
  border-radius: var(--radius-control);
  padding: 10px 12px;
  margin-bottom: 0.625rem;
}

.lab-confirm-text {
  flex: 1 1 16rem;
  margin: 0;
  font-size: var(--ui-size-13);
  line-height: 1.45;
  color: #e5e7eb;
}

.lab-confirm-text strong {
  margin-right: 0.4em;
  color: white;
  font-weight: 600;
}

.lab-confirm-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.lab-confirm .action-btn {
  min-height: 32px;
  padding: 6px 12px;
  font-size: var(--ui-size-13);
}

.lab-confirm .action-btn.secondary {
  border: 1px solid #4b5563;
}

.action-btn.warn {
  background: #fbbf24;
  color: #111827;
}

.action-btn.warn:hover {
  background: #fcd34d;
}

.lab-confirm .action-btn:focus-visible {
  outline: 2px solid white;
  outline-offset: 2px;
}

/* Grid */
.lab-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.625rem;
}

@media (max-width: 768px) {
  .lab-grid {
    grid-template-columns: 1fr;
  }
}

/* Output tabs */
.output-tabs {
  display: flex;
  gap: 0.234375rem;
  margin-bottom: 0.46875rem;
}

.tab-btn {
  padding: 0.234375rem 0.46875rem;
  border-radius: var(--radius-control);
  font-size: 0.5078125rem;
  font-weight: 500;
  background: none;
  border: none;
  color: #9ca3af;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 0.234375rem;
  transition: all 0.15s;
}

.tab-btn:hover {
  color: white;
  background: rgba(255, 255, 255, 0.05);
}

.tab-btn.active {
  color: white;
  background: #1f2937;
}

.badge {
  font-size: 0.4296875rem;
  padding: 0.0390625rem 0.234375rem;
  border-radius: var(--radius-control);
  font-weight: 600;
}

.badge.fail {
  background: #dc2626;
  color: white;
}

.badge.pass {
  background: #16a34a;
  color: white;
}
</style>
