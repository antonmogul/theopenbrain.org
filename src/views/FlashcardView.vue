<script setup>
import { ref, computed, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useFlashcardStudy } from "@/composables/useFlashcardStudy";
import { useAuth } from "@/composables/useAuth";

import FlashcardCard from "@/components/flashcard/FlashcardCard.vue";
import FlashcardRating from "@/components/flashcard/FlashcardRating.vue";
import FlashcardStats from "@/components/flashcard/FlashcardStats.vue";
import FlashcardGuide from "@/components/flashcard/FlashcardGuide.vue";
import CloseIcon from "@/icons/custom/CloseIcon.vue";
import ConfirmDialog from "@/components/dashboard/shared/ConfirmDialog.vue";
import Button from "@/components/dashboard/shared/Button.vue";
import { useChapterCatalog } from "@/composables/useChapterCatalog";

const route = useRoute();
const router = useRouter();
const { isAuthenticated } = useAuth();

const moduleId = computed(() => route.params.moduleId);
const { findById } = useChapterCatalog();
const title = computed(() => findById(moduleId.value)?.title || "Flashcards");
const showExitConfirm = ref(false);
const {
  currentCard,
  isFlipped,
  loading,
  error,
  sessionStats,
  progress,
  viewState,
  sessionSummary,
  reviewPending,
  saveFailed,
  ending,
  summaryFailed,
  reviewed,
  formattedDuration,
  openDeck,
  flipCard,
  finish,
  respond,
  endSession,
} = useFlashcardStudy(moduleId, showExitConfirm);

onMounted(() => {
  if (!isAuthenticated.value) router.push("/");
  else if (moduleId.value) openDeck();
});

// Exit to dashboard
function handleExit() {
  router.push("/student");
}

// Confirm exit during session
function confirmExit() {
  showExitConfirm.value = true;
}

async function doExit() {
  if (ending.value || reviewPending.value) return;
  ending.value = true;
  // Leaving must always work, saved or not.
  try {
    await endSession();
  } catch (e) {
    console.error("FlashcardView: Error ending session:", e);
  } finally {
    showExitConfirm.value = false;
    ending.value = false;
    handleExit();
  }
}
</script>

<template>
  <main class="flashcard-view">
    <!-- Loading State -->
    <div
      v-if="viewState === 'loading' || loading"
      class="loading-container"
      role="status"
    >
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
        <Button data-testid="flashcards-reload" @click="openDeck">
          Try again
        </Button>
        <Button variant="outline" @click="handleExit">
          Back to my dashboard
        </Button>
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
      <Button @click="handleExit">Go back</Button>
    </div>

    <!-- Studying State -->
    <div v-else-if="viewState === 'studying'" class="study-container">
      <div class="study-header">
        <div>
          <p class="study-label">Study session</p>
          <h1>{{ title }}</h1>
        </div>
        <button
          type="button"
          :disabled="reviewPending || ending"
          @click="confirmExit"
          class="exit-btn"
          title="End study session"
          aria-label="End study session"
        >
          <CloseIcon :width="20" :height="20" />
        </button>
      </div>
      <div class="session-info">
        <span
          >{{ reviewed }} reviewed · {{ sessionStats.skipped }} skipped</span
        >
        <span class="session-timer" role="timer" aria-label="Time studying">{{
          formattedDuration
        }}</span>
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

      <div v-if="summaryFailed" class="summary-failed">
        <p role="alert">
          We couldn’t save the session summary. You don’t need to rate the last
          card again.
        </p>
        <Button :loading="ending" @click="finish">Retry saving summary</Button>
      </div>
      <template v-else>
        <!-- How flashcards work, and a draft deck's notice (OPENBRAIN-102) -->
        <FlashcardGuide
          class="guide"
          :draft="!!currentCard?.tags?.includes('draft')"
        />

        <p v-if="saveFailed" class="save-notice" role="alert">
          Your rating didn’t save. Check your connection and rate this card
          again.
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
              @rate="respond"
              @skip="respond(null)"
            />
          </div>
        </Transition>

        <!-- Keyboard hints -->
        <div class="keyboard-hints">
          <span v-if="!isFlipped">Press <kbd>Space</kbd> to flip</span>
          <span v-else>Press <kbd>1</kbd>-<kbd>4</kbd> to rate</span>
        </div>
      </template>
    </div>

    <!-- Complete State -->
    <div
      v-else-if="viewState === 'complete' && sessionSummary"
      class="complete-container"
    >
      <FlashcardStats
        :stats="sessionSummary"
        @study-again="openDeck"
        @continue="handleExit"
      />
    </div>

    <ConfirmDialog
      v-model="showExitConfirm"
      title="End this study session?"
      :message="
        summaryFailed
          ? 'We’ll try to save the summary once more before leaving.'
          : 'You can start another session at any time.'
      "
      variant="info"
      confirm-label="End session"
      cancel-label="Keep studying"
      :loading="ending"
      @confirm="doExit"
    />
  </main>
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
  max-width: 40rem;
  margin: 0 auto;
  padding-block: clamp(0.75rem, 4vh, 3rem) 2rem;
}
.study-label {
  color: rgb(var(--color-mute));
  font: 500 var(--ui-size-12)/1.3 var(--font-mono);
  text-transform: uppercase;
  letter-spacing: 0.08em;
  margin: 0 0 0.375rem;
}
.study-header h1 {
  font: 500 clamp(1.5rem, 5vw, 2.125rem)/1.15 var(--font-body);
  letter-spacing: -0.025em;
  padding: 0;
  margin: 0;
  overflow-wrap: anywhere;
}
.summary-failed {
  display: grid;
  gap: 1rem;
}

.study-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.9375rem;
}

.exit-btn {
  flex: none;
  width: 44px;
  height: 44px;
  margin-left: 1rem;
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
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
  font: var(--ui-size-14)/1.4 var(--font-body);
  color: rgb(var(--color-mute));
}
.session-timer {
  font: var(--ui-size-14)/1.4 var(--font-mono);
  font-variant-numeric: tabular-nums;
}
.progress-container {
  margin-bottom: 1.25rem;
}

.progress-bar {
  height: 5px;
  background: rgb(var(--color-ink) / 0.1);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: rgb(var(--color-complete));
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
  font-size: var(--ui-size-13);
  color: rgb(var(--color-mute));
}

.keyboard-hints kbd {
  display: inline-block;
  padding: 0.078125rem 0.234375rem;
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  color: rgb(var(--color-ink));
}

/* Complete Container */
.complete-container {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 80vh;
  padding: clamp(0rem, 3vw, 1.25rem) 0;
}

@media (pointer: coarse) {
  .keyboard-hints {
    display: none;
  }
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
