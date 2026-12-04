<script setup>
// Quiz "review" screen (#16 split). Presentational: lists answered questions
// with results. Wraps the already-extracted QuizQuestion component.
import QuizQuestion from "@/components/quiz/QuizQuestion.vue";

defineProps({
  questions: { type: Array, default: () => [] },
  answers: { type: Object, default: () => ({}) },
  // False for a quiz set not to reveal its answers: each question is then
  // only marked right or wrong (OPENBRAIN-70).
  answersShown: { type: Boolean, default: true },
  // False for a quiz that can be taken once: no "Try again" (OPENBRAIN-73).
  canRetry: { type: Boolean, default: true },
});

defineEmits(["exit", "retry"]);
</script>

<template>
  <div class="review-container">
    <div class="review-header">
      <button @click="$emit('exit')" class="btn-secondary">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polyline points="15 18 9 12 15 6"></polyline>
        </svg>
        Back to my dashboard
      </button>
      <h2>Review your answers</h2>
    </div>

    <p v-if="!answersShown" class="review-note" data-testid="answers-hidden">
      This quiz doesn't show the correct answers. Your own answers are marked
      right or wrong.
    </p>

    <div class="review-questions">
      <QuizQuestion
        v-for="(question, index) in questions"
        :key="question.id"
        :question="question"
        :selected-answer="answers[question.id]"
        :question-number="index + 1"
        :show-result="true"
      />
    </div>

    <div class="review-actions">
      <button v-if="canRetry" @click="$emit('retry')" class="btn-secondary">
        Try again
      </button>
      <button @click="$emit('exit')" class="btn-primary">
        Back to my dashboard
      </button>
    </div>
  </div>
</template>

<style scoped>
.review-container {
  max-width: 800px;
  margin: 0 auto;
}
.review-header {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  margin-bottom: 0.9375rem;
}
.review-header h2 {
  font-family: var(--font-body);
  font-size: var(--ui-size-20);
  font-weight: 500;
  color: rgb(var(--color-ink));
  margin: 0;
}
.review-note {
  font-family: var(--font-ui);
  font-size: var(--ui-size-14);
  color: rgb(var(--color-mute));
  margin: 0 0 0.9375rem 0;
}
.review-questions {
  display: flex;
  flex-direction: column;
  gap: 0.9375rem;
}
.review-actions {
  display: flex;
  justify-content: center;
  gap: 0.625rem;
  margin-top: 1.25rem;
  padding: 0.9375rem;
  background: white;
  border-radius: var(--radius-control);
}

/* Shared pill buttons (kept local so this screen is self-contained) */
.btn-primary,
.btn-secondary {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.3125rem;
  padding: 0.5rem 1rem;
  border-radius: var(--radius-control);
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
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
</style>
