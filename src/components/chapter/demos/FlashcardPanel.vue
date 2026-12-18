<script setup>
import { onMounted } from "vue";
import { useFlashcardStudy } from "@/composables/useFlashcardStudy";

import FlashcardCard from "@/components/flashcard/FlashcardCard.vue";
import FlashcardRating from "@/components/flashcard/FlashcardRating.vue";
import FlashcardStats from "@/components/flashcard/FlashcardStats.vue";
import FlashcardGuide from "@/components/flashcard/FlashcardGuide.vue";

const props = defineProps({
  moduleId: { type: String, required: true },
});

const emit = defineEmits(["close"]);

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
} = useFlashcardStudy(() => props.moduleId);
onMounted(() => {
  if (props.moduleId) openDeck();
});
</script>

<template>
  <div class="flashcard-panel">
    <!-- Loading -->
    <div v-if="viewState === 'loading' || loading" class="state-center">
      <div class="spinner"></div>
      <p>Loading flashcards...</p>
    </div>

    <!-- Error -->
    <div v-else-if="viewState === 'error' || error" class="state-center">
      <p class="error-text">{{ error || "Unable to load flashcards" }}</p>
      <button @click="emit('close')" class="btn-primary">Close</button>
    </div>

    <!-- Empty -->
    <div v-else-if="viewState === 'empty'" class="state-center">
      <p>This chapter doesn't have a flashcard deck yet.</p>
      <button @click="emit('close')" class="btn-primary">Close</button>
    </div>

    <!-- Studying -->
    <div v-else-if="viewState === 'studying'" class="studying">
      <div class="study-header">
        <span class="timer">{{ formattedDuration }}</span>
        <div class="stats">
          <span
            >{{ reviewed }} reviewed · {{ sessionStats.skipped }} skipped</span
          >
        </div>
      </div>

      <div class="progress-bar-wrap">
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
        <button
          type="button"
          class="btn-primary"
          :disabled="ending"
          @click="finish"
        >
          Retry saving summary
        </button>
      </div>
      <template v-else>
        <p v-if="saveFailed" role="alert">
          Your rating didn’t save. Check your connection and rate this card
          again.
        </p>

        <!-- How flashcards work, and a draft deck's notice (OPENBRAIN-102) -->
        <FlashcardGuide :draft="!!currentCard?.tags?.includes('draft')" />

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

        <Transition name="fade">
          <div v-if="isFlipped" class="rating-area">
            <FlashcardRating
              :disabled="reviewPending"
              @rate="respond"
              @skip="respond(null)"
            />
          </div>
        </Transition>

        <div class="kbd-hints">
          <span v-if="!isFlipped">Press <kbd>Space</kbd> to flip</span>
          <span v-else>Press <kbd>1</kbd>-<kbd>4</kbd> to rate</span>
        </div>
      </template>
    </div>

    <!-- Complete -->
    <div
      v-else-if="viewState === 'complete' && sessionSummary"
      class="complete"
    >
      <FlashcardStats
        :stats="sessionSummary"
        @study-again="openDeck"
        @continue="emit('close')"
      />
    </div>
  </div>
</template>

<style scoped>
.flashcard-panel {
  min-height: 400px;
  font-size: var(--ui-size-16);
}

.state-center {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 300px;
  gap: 16px;
  color: rgb(var(--color-mute));
  font-size: var(--ui-size-16);
}

.spinner {
  width: 32px;
  height: 32px;
  border: 3px solid rgb(var(--color-line));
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
  color: #dc2626;
  font-weight: 500;
}

/* Studying */
.studying {
  max-width: 560px;
  margin: 0 auto;
}

.study-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.625rem;
}

.timer {
  font-size: var(--ui-size-15);
  font-weight: 500;
  color: rgb(var(--color-mute));
  font-variant-numeric: tabular-nums;
}

.stats {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--ui-size-15);
  font-weight: 600;
}

.progress-bar-wrap {
  margin-bottom: 0.9375rem;
}

.progress-bar {
  height: 4px;
  background: rgb(var(--color-ink) / 0.12);
  border-radius: var(--radius-control);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  background: rgb(var(--color-complete));
  border-radius: var(--radius-control);
  transition: width 0.3s ease;
}

.card-area {
  margin-bottom: 0.9375rem;
}

.rating-area {
  margin-bottom: 0.9375rem;
}

.kbd-hints {
  text-align: center;
  font-size: var(--ui-size-13);
  color: rgb(var(--color-mute) / 0.6);
}

.kbd-hints kbd {
  display: inline-block;
  padding: 2px 6px;
  background: rgb(var(--color-bg));
  border: 1px solid rgb(var(--color-ink) / 0.18);
  border-radius: var(--radius-control);
  font-family: monospace;
  font-size: var(--ui-size-12);
}

/* Complete */
.complete {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 300px;
}

/* Buttons */
.btn-primary {
  padding: 10px 20px;
  border-radius: var(--radius-control);
  font-family: "IBM Plex Sans", sans-serif;
  font-size: var(--ui-size-15);
  font-weight: 500;
  cursor: pointer;
  background: rgb(var(--color-complete));
  color: white;
  border: none;
  transition: all 0.15s;
}

.btn-primary:hover {
  background: #7c3aed;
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
