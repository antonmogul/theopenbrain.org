<script setup>
// Quiz "review" screen (#16 split). Presentational: lists answered questions
// with results. Wraps the already-extracted QuizQuestion component.
import Button from "@/components/dashboard/shared/Button.vue";
import QuizQuestion from "@/components/quiz/QuizQuestion.vue";

defineProps({
  title: { type: String, default: "" },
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
      <div>
        <p v-if="title" class="quiz-label">{{ title }}</p>
        <h2 tabindex="-1">Review your answers</h2>
      </div>
      <Button variant="ghost" @click="$emit('exit')"
        >Back to my dashboard</Button
      >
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
      <Button v-if="canRetry" variant="outline" @click="$emit('retry')"
        >Try again</Button
      >
      <Button @click="$emit('exit')">Back to my dashboard</Button>
    </div>
  </div>
</template>

<style scoped>
.review-container {
  max-width: 48rem;
  margin: auto;
  container-type: inline-size;
  font-family: var(--font-body);
}
.review-header,
.review-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.75rem;
}
.review-header h2 {
  font: 500 clamp(1.625rem, 3.5vw, 2.25rem)/1.15 var(--font-body);
  letter-spacing: -0.02em;
  margin: 0;
  padding: 0;
  outline: none;
}
.quiz-label {
  margin: 0 0 0.375rem;
  color: rgb(var(--color-mute));
  font-size: var(--ui-size-14);
}
.review-note {
  line-height: 1.5;
  color: rgb(var(--color-mute));
}
.review-questions {
  display: grid;
  gap: 1rem;
  margin: 1.5rem 0;
}
.review-questions > * {
  padding: clamp(1rem, 3vw, 2rem);
  border: 1px solid rgb(var(--color-line));
  background: rgb(var(--color-paper));
}
.review-actions {
  justify-content: flex-end;
}
@container (max-width:35rem) {
  .review-actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .review-header {
    flex-direction: column-reverse;
    align-items: flex-start;
    gap: 0.5rem;
  }
  .review-header button {
    padding-left: 0;
  }
}
</style>
