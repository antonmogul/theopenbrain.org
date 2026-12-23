<script setup>
/*
 * Study → Flashcards (Study panel v3, Figma 3690:6194 front, 3690:6252 back):
 * the chapter's published flashcards inside the panel. The session, the
 * saves and the keyboard shortcuts are useFlashcardStudy's, the same ones
 * the reader's modal deck uses; only the markup is the panel's own.
 * Rating is optional: "Next question" moves on without one.
 */
import { onMounted, watch } from "vue";
import { useFlashcardStudy } from "@/composables/useFlashcardStudy";
import StudyPanelIcon from "./StudyPanelIcon.vue";
import "./studyPanel.css";

const props = defineProps({
  moduleId: { type: String, default: null },
});

const {
  currentCard,
  isFlipped,
  loading,
  error,
  progress,
  viewState,
  sessionSummary,
  reviewPending,
  saveFailed,
  summaryFailed,
  ending,
  reviewed,
  openDeck,
  flipCard,
  finish,
  respond,
} = useFlashcardStudy(() => props.moduleId);

const RATINGS = [
  { value: 1, label: "Again" },
  { value: 2, label: "Hard" },
  { value: 3, label: "Good" },
  { value: 4, label: "Easy" },
];

const textOf = (card, side) =>
  side === "front"
    ? card?.front_text || card?.front_content || card?.front
    : card?.back_text || card?.back_content || card?.back;

function nextQuestion() {
  // respond() only moves a flipped card on; skipping needs no answer seen.
  if (!isFlipped.value) flipCard();
  respond(null);
}

onMounted(() => {
  if (props.moduleId) openDeck();
  else viewState.value = "empty";
});
watch(
  () => props.moduleId,
  (id) => {
    if (id) openDeck();
  }
);
</script>

<template>
  <div class="study-cards" data-testid="study-flashcards">
    <p v-if="viewState === 'loading' || loading" class="state" role="status">
      Loading flashcards…
    </p>

    <div v-else-if="viewState === 'error' || error" class="state" role="alert">
      <p>{{ error || "The flashcards didn’t load." }}</p>
      <button type="button" class="primary" @click="openDeck">Try again</button>
    </div>

    <p v-else-if="viewState === 'empty'" class="state" data-testid="no-cards">
      This chapter has no flashcards yet.
    </p>

    <div v-else-if="viewState === 'complete' && sessionSummary" class="state">
      <p class="done">Deck finished</p>
      <p class="quiet">
        {{ reviewed }} {{ reviewed === 1 ? "card" : "cards" }} reviewed.
      </p>
      <button type="button" class="primary" @click="openDeck">
        Study again
      </button>
    </div>

    <template v-else-if="viewState === 'studying' && currentCard">
      <div class="deck-line">
        <span class="deck-title">Chapter flashcards</span>
        <span class="deck-count" aria-live="polite"
          >{{ progress.current }} / {{ progress.total }}</span
        >
      </div>

      <div v-if="summaryFailed" class="notice" role="alert">
        <p>We couldn’t save the session summary. Your ratings are kept.</p>
        <button
          type="button"
          class="primary"
          :disabled="ending"
          @click="finish"
        >
          Retry saving
        </button>
      </div>
      <p v-else-if="saveFailed" class="notice" role="alert">
        Your rating didn’t save. Check your connection and rate this card again.
      </p>

      <button
        :key="currentCard.id ?? progress.current"
        type="button"
        class="card"
        :class="{ 'is-back': isFlipped }"
        :aria-pressed="isFlipped"
        data-testid="flashcard-card"
        @click="flipCard"
      >
        <span class="card-label">{{ isFlipped ? "Back" : "Front" }}</span>
        <span class="card-text">{{
          textOf(currentCard, isFlipped ? "back" : "front")
        }}</span>
        <span v-if="!isFlipped" class="card-hint">Flip, space</span>
      </button>

      <div class="nav-row">
        <button
          type="button"
          class="primary"
          :disabled="reviewPending"
          @click="nextQuestion"
        >
          Next question
        </button>
      </div>

      <div class="rating" :class="{ 'is-locked': !isFlipped }">
        <p class="rating-caption">
          <span v-if="isFlipped">How well did you know it? Optional</span>
          <span v-else>Flip the card to rate it</span>
          <StudyPanelIcon name="help" :size="14" />
        </p>
        <div class="rating-buttons" role="group" aria-label="Rate this card">
          <button
            v-for="r in RATINGS"
            :key="r.value"
            type="button"
            class="rate"
            :data-testid="`rate-${r.value}`"
            :disabled="!isFlipped || reviewPending"
            @click="respond(r.value)"
          >
            {{ r.label }}
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

<script>
export default { name: "StudyFlashcards" };
</script>

<style scoped>
.study-cards {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 6px 18px 18px;
  height: 100%;
  overflow-y: auto;
  overscroll-behavior: contain;
  font-family: var(--font-body);
  color: rgb(var(--sp-ink));
}
button {
  font: inherit;
  color: inherit;
  cursor: pointer;
}
button:disabled {
  cursor: default;
}
button:focus-visible {
  outline: 2px solid rgb(var(--sp-ink));
  outline-offset: 2px;
}
.state {
  margin: 24px 0;
  font-size: var(--ui-size-15);
  line-height: 22px;
}
.state p {
  margin: 0 0 12px;
}
.done {
  font-size: var(--ui-size-20);
  line-height: 28px;
}
.quiet {
  color: rgb(var(--sp-meta));
}
.deck-line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding-bottom: 6px;
  border-bottom: 1px solid rgb(var(--sp-ink));
}
.deck-title {
  font-size: var(--ui-size-18);
  line-height: 24px;
}
.deck-count {
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  color: rgb(var(--sp-meta));
}
.card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  min-height: 190px;
  padding: 16px 18px;
  text-align: left;
  background: rgb(var(--sp-ground));
  border: 1px solid rgb(var(--sp-ink));
  border-radius: 0;
}
.card.is-back {
  background: rgb(var(--sp-card-back));
  color: rgb(var(--sp-card-back-ink));
}
.card-label,
.card-hint {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.06em; /* 0.66px at 11px */
  text-transform: uppercase;
  color: rgb(var(--sp-meta));
}
.card.is-back .card-label {
  color: rgb(var(--sp-card-back-label));
}
.card-text {
  font-size: var(--ui-size-20);
  line-height: 28px;
  overflow-wrap: anywhere;
}
.card-hint {
  align-self: flex-end;
}
.nav-row {
  display: flex;
  justify-content: flex-end;
}
.primary {
  min-height: 36px;
  padding: 0 16px;
  background: rgb(var(--sp-select));
  color: rgb(var(--sp-select-ink));
  border: 1px solid rgb(var(--sp-ink));
  border-radius: 0;
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  font-weight: 500;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.rating-caption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 0 0 6px;
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: rgb(var(--sp-meta));
}
.rating-buttons {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  height: 46px;
  border: 1px solid rgb(var(--sp-ink));
}
.rate {
  background: transparent;
  border: 0;
  border-radius: 0;
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  font-weight: 500;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.rate + .rate {
  border-left: 1px solid rgb(var(--sp-ink));
}
.rate:hover:not(:disabled),
.rate:focus-visible {
  background: rgb(var(--sp-select));
  color: rgb(var(--sp-select-ink));
}
.is-locked .rating-buttons {
  opacity: 0.4;
}
.notice {
  margin: 0;
  font-size: var(--ui-size-13);
}
@media (pointer: coarse) {
  .rate {
    min-height: 44px;
  }
}
</style>
