<script setup>
import { ref, computed, onMounted, onUnmounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useFlashcards } from "@/composables/useFlashcards";
import { useAuth } from "@/composables/useAuth";

import FlashcardCard from "@/components/flashcard/FlashcardCard.vue";
import FlashcardRating from "@/components/flashcard/FlashcardRating.vue";
import FlashcardStats from "@/components/flashcard/FlashcardStats.vue";
import FlashcardGuide from "@/components/flashcard/FlashcardGuide.vue";
import CloseIcon from "@/icons/custom/CloseIcon.vue";

const route = useRoute();
const router = useRouter();
const { isAuthenticated } = useAuth();

const {
  currentCard,
  isFlipped,
  loading,
  error,
  sessionStats,
  progress,
  isLastCard,
  hasCards,
  sessionDuration,
  startSession,
  flipCard,
  rateCard,
  skipCard,
  endSession,
  resetSession,
} = useFlashcards();

// View states
const viewState = ref("loading"); // loading, empty, studying, complete
const sessionSummary = ref(null);
const reviewPending = ref(false);
const showExitConfirm = ref(false);
// A rating or the end of the session that didn't save (OPENBRAIN-67).
const saveFailed = ref(false);

// Get module ID from route
const moduleId = computed(() => route.params.moduleId);

// Keyboard shortcuts
function handleKeydown(e) {
  if (viewState.value !== "studying") return;

  switch (e.key) {
    case " ": // Spacebar to flip
      e.preventDefault();
      flipCard();
      break;
    case "1":
      if (isFlipped.value) rateAndMoveNext(1);
      break;
    case "2":
      if (isFlipped.value) rateAndMoveNext(2);
      break;
    case "3":
      if (isFlipped.value) rateAndMoveNext(3);
      break;
    case "4":
      if (isFlipped.value) rateAndMoveNext(4);
      break;
    case "s":
    case "S":
      if (isFlipped.value) handleSkip();
      break;
  }
}

// Load and start session on mount
onMounted(async () => {
  if (!isAuthenticated.value) {
    router.push("/");
    return;
  }

  if (moduleId.value) await openDeck();

  // Add keyboard listener
  window.addEventListener("keydown", handleKeydown);
});

// Cleanup on unmount
onUnmounted(() => {
  window.removeEventListener("keydown", handleKeydown);
  resetSession();
});

// Rate card and move to next
async function rateAndMoveNext(rating) {
  if (reviewPending.value || !isFlipped.value) return;
  reviewPending.value = true;
  // rateCard advances the index; remember which card was actually answered.
  const wasLastCard = isLastCard.value;
  saveFailed.value = false;
  try {
    await rateCard(rating);

    // Check if we've reviewed all cards
    if (wasLastCard) {
      await handleEndSession();
    }
  } catch (e) {
    console.error("FlashcardView: Error rating card:", e);
    saveFailed.value = true;
  } finally {
    reviewPending.value = false;
  }
}

// Handle skip
async function handleSkip() {
  if (reviewPending.value || !isFlipped.value) return;
  reviewPending.value = true;
  const wasLastCard = isLastCard.value;
  try {
    skipCard();
    if (wasLastCard) await handleEndSession();
  } finally {
    reviewPending.value = false;
  }
}

// End session
async function handleEndSession() {
  try {
    const summary = await endSession();
    sessionSummary.value = summary;
    viewState.value = "complete";
  } catch (e) {
    console.error("FlashcardView: Error ending session:", e);
    saveFailed.value = true;
  }
}

// Open the deck: on arriving, from "Study again", and from "Try again" after
// a load that failed (OPENBRAIN-73).
async function openDeck() {
  sessionSummary.value = null;
  viewState.value = "loading";

  try {
    await startSession(moduleId.value);
    viewState.value = hasCards.value ? "studying" : "empty";
  } catch (e) {
    console.error("FlashcardView: Error starting session:", e);
    viewState.value = "error";
  }
}
const handleStudyAgain = openDeck;

// Exit to dashboard
function handleExit() {
  router.push("/student");
}

// Confirm exit during session
function confirmExit() {
  showExitConfirm.value = true;
}

function cancelExit() {
  showExitConfirm.value = false;
}

async function doExit() {
  // Leaving must always work, saved or not.
  try {
    await endSession();
  } catch (e) {
    console.error("FlashcardView: Error ending session:", e);
  } finally {
    handleExit();
  }
}

// Format duration for display
const formattedDuration = computed(() => {
  const secs = sessionDuration.value;
  const mins = Math.floor(secs / 60);
  const remainingSecs = secs % 60;
  return `${mins}:${remainingSecs.toString().padStart(2, "0")}`;
});
</script>

<template>
  <div class="flashcard-view">
    <!-- Loading State -->
    <div v-if="viewState === 'loading' || loading" class="loading-container">
      <div class="loading-spinner"></div>
      <p>Loading flashcards…</p>
    </div>

    <!-- Error State -->
    <div
      v-else-if="viewState === 'error' || error"
      class="error-container"
      data-testid="flashcards-load-error"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="48"
        height="48"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="12" y1="8" x2="12" y2="12"></line>
        <line x1="12" y1="16" x2="12.01" y2="16"></line>
      </svg>
      <!-- Plain words; the server's reply is in the console (OPENBRAIN-73). -->
      <div role="alert">
        <h2>We couldn't load the flashcards</h2>
        <p>Check your connection and try again.</p>
      </div>
      <div class="error-actions">
        <button
          type="button"
          class="btn-primary"
          data-testid="flashcards-reload"
          @click="openDeck"
        >
          Try again
        </button>
        <button type="button" class="btn-secondary" @click="handleExit">
          Back to my dashboard
        </button>
      </div>
    </div>

    <!-- Empty State -->
    <div v-else-if="viewState === 'empty'" class="empty-container">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="48"
        height="48"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <rect x="2" y="4" width="20" height="16" rx="2"></rect>
        <path d="M7 8h10"></path>
        <path d="M7 12h4"></path>
      </svg>
      <h2>No flashcards yet</h2>
      <p>This chapter doesn't have a flashcard deck yet.</p>
      <button @click="handleExit" class="btn-primary">Go back</button>
    </div>

    <!-- Studying State -->
    <div v-else-if="viewState === 'studying'" class="study-container">
      <div class="study-header">
        <button
          @click="confirmExit"
          class="exit-btn"
          title="End study session"
          aria-label="End study session"
        >
          <CloseIcon :width="20" :height="20" />
        </button>

        <div class="session-info">
          <span class="session-timer">{{ formattedDuration }}</span>
          <div class="session-stats">
            <span class="stat correct">{{ sessionStats.correct }}</span>
            <span class="stat-separator">/</span>
            <span class="stat incorrect">{{ sessionStats.incorrect }}</span>
          </div>
        </div>
      </div>

      <!-- Progress bar -->
      <div class="progress-container">
        <div class="progress-bar">
          <div
            class="progress-fill"
            :style="{ width: progress.percentage + '%' }"
          ></div>
        </div>
      </div>

      <!-- How flashcards work, and a draft deck's notice (OPENBRAIN-102) -->
      <FlashcardGuide
        class="guide"
        :draft="!!currentCard?.tags?.includes('draft')"
      />

      <p v-if="saveFailed" class="save-notice" role="alert">
        That didn't save. Check your connection and try again, or close the
        session with the X.
      </p>

      <!-- Card -->
      <div class="card-area">
        <FlashcardCard
          v-if="currentCard"
          :card="currentCard"
          :is-flipped="isFlipped"
          :card-number="progress.current"
          :total-cards="progress.total"
          @flip="flipCard"
        />
      </div>

      <!-- Rating (only show when flipped) -->
      <Transition name="fade">
        <div v-if="isFlipped" class="rating-area">
          <FlashcardRating
            :disabled="reviewPending"
            @rate="rateAndMoveNext"
            @skip="handleSkip"
          />
        </div>
      </Transition>

      <!-- Keyboard hints -->
      <div class="keyboard-hints">
        <span v-if="!isFlipped">Press <kbd>Space</kbd> to flip</span>
        <span v-else>Press <kbd>1</kbd>-<kbd>4</kbd> to rate</span>
      </div>
    </div>

    <!-- Complete State -->
    <div
      v-else-if="viewState === 'complete' && sessionSummary"
      class="complete-container"
    >
      <FlashcardStats
        :stats="sessionSummary"
        @study-again="handleStudyAgain"
        @continue="handleExit"
      />
    </div>

    <!-- Exit Confirmation Modal -->
    <Teleport to="body">
      <div
        v-if="showExitConfirm"
        class="modal-overlay"
        @click.self="cancelExit"
      >
        <div class="confirm-modal">
          <h3>End this study session?</h3>
          <p>Your progress will be saved.</p>
          <div class="modal-actions">
            <button @click="cancelExit" class="btn-secondary">
              Keep studying
            </button>
            <button @click="doExit" class="btn-primary">End session</button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.save-notice {
  max-width: 600px;
  margin: 0 auto 0.75rem;
  padding: 0.625rem 0.875rem;
  border: 1px solid rgb(var(--color-warn));
  border-radius: var(--radius-control);
  background: rgb(var(--color-warn) / 0.12);
  color: rgb(var(--color-ink));
  font-family: var(--font-body);
  font-size: var(--ui-size-14);
  line-height: 1.4;
}

.flashcard-view {
  min-height: 100vh;
  background: rgb(var(--color-bg));
  color: rgb(var(--color-ink));
  font-family: var(--font-body);
  padding: 0.9375rem;
}

/* Loading State */
.loading-container,
.error-container,
.empty-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 80vh;
  gap: 0.625rem;
  color: rgb(var(--color-mute));
}

.loading-spinner {
  width: 40px;
  height: 40px;
  border: 3px solid rgb(var(--color-line));
  border-top-color: rgb(var(--color-accent));
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.error-container svg,
.empty-container svg {
  color: rgb(var(--color-accent));
}

.error-container h2,
.empty-container h2 {
  margin: 0;
  color: rgb(var(--color-ink));
}

.error-container [role="alert"] {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.625rem;
  text-align: center;
}

.error-container p {
  margin: 0;
}

.error-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.625rem;
  margin-top: 0.3125rem;
}

/* Study Container */
.study-container {
  max-width: 600px;
  margin: 0 auto;
}

.study-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.9375rem;
}

.exit-btn {
  width: 40px;
  height: 40px;
  border: 1px solid rgb(var(--color-line));
  background: transparent;
  border-radius: var(--radius-control);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgb(var(--color-mute));
  transition:
    border-color 0.12s ease,
    color 0.12s ease;
}

.exit-btn:hover {
  border-color: rgb(var(--color-ink));
  color: rgb(var(--color-ink));
}

.session-info {
  display: flex;
  align-items: center;
  gap: 0.9375rem;
}

.session-timer {
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  color: rgb(var(--color-mute));
  font-variant-numeric: tabular-nums;
}

.session-stats {
  display: flex;
  align-items: center;
  gap: 0.15625rem;
  font-family: var(--font-mono);
  font-size: 0.6875rem;
}

.stat.correct {
  color: rgb(var(--color-complete));
}

.stat.incorrect {
  color: rgb(var(--color-accent));
}

.stat-separator {
  color: rgb(var(--color-mute));
}

.progress-container {
  margin-bottom: 1.25rem;
}

.progress-bar {
  height: 4px;
  background: rgb(var(--color-ink) / 0.08);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: rgb(var(--color-accent));
  transition: width 0.3s ease;
}

.guide {
  margin-bottom: 1.25rem;
}

.card-area {
  margin-bottom: 1.25rem;
}

.rating-area {
  margin-bottom: 1.25rem;
}

.keyboard-hints {
  text-align: center;
  font-size: 0.546875rem;
  color: rgb(var(--color-mute));
}

.keyboard-hints kbd {
  display: inline-block;
  padding: 0.078125rem 0.234375rem;
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  font-family: var(--font-mono);
  font-size: 0.625rem;
  color: rgb(var(--color-ink));
}

/* Complete Container */
.complete-container {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 80vh;
  padding: 1.25rem;
}

/* Modal */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 0.625rem;
}

.confirm-modal {
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  padding: 0.9375rem;
  max-width: 400px;
  width: 100%;
  text-align: center;
}

.confirm-modal h3 {
  margin: 0 0 0.3125rem 0;
  font-family: var(--font-body);
  font-weight: 500;
  color: rgb(var(--color-ink));
}

.confirm-modal p {
  color: rgb(var(--color-mute));
  margin: 0 0 0.9375rem 0;
}

.modal-actions {
  display: flex;
  gap: 0.46875rem;
  justify-content: center;
}

/* Buttons */
.btn-primary,
.btn-secondary {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.3125rem;
  padding: 0.5rem 1rem;
  border-radius: var(--radius-control);
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  cursor: pointer;
  transition:
    background 0.12s ease,
    color 0.12s ease,
    border-color 0.12s ease;
}

.btn-primary {
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-ink));
}

.btn-primary:hover {
  background: rgb(var(--color-ink) / 0.85);
}

.btn-secondary {
  background: transparent;
  color: rgb(var(--color-ink));
  border: 1px solid rgb(var(--color-ink) / 0.85);
}

.btn-secondary:hover {
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
}

/* Transitions */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
