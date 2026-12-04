<script setup>
import { computed } from "vue";
// Quiz "intro" screen (#16 split). Presentational: shows quiz metadata before
// the attempt starts. The parent QuizView owns quiz state and the timer.
//
// A quiz that can be taken once and has been (OPENBRAIN-73) shows the score
// that stands in place of Start: `taken` is that attempt
// ({ score, passed, completed_at }), or {} when only the fact is known.
const props = defineProps({
  quiz: { type: Object, required: true },
  taken: { type: Object, default: null },
});

defineEmits(["exit", "start"]);

const once = computed(() => props.quiz?.allow_multiple_attempts === false);
const takenOn = computed(() => {
  const at = props.taken?.completed_at;
  const date = at ? new Date(at) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "";
});
const hasScore = computed(() => typeof props.taken?.score === "number");
</script>

<template>
  <div class="intro-container">
    <div class="intro-card">
      <p class="quiz-eyebrow">Assessment</p>

      <h1 class="quiz-title">{{ quiz.title }}</h1>

      <p v-if="quiz.description" class="quiz-description">
        {{ quiz.description }}
      </p>

      <div class="quiz-meta">
        <div class="meta-item">
          <span class="meta-value">{{ quiz.quiz_questions?.length || 0 }}</span>
          <span class="meta-label">Questions</span>
        </div>
        <div v-if="quiz.time_limit_minutes" class="meta-item">
          <span class="meta-value">{{ quiz.time_limit_minutes }}</span>
          <span class="meta-label">Minutes</span>
        </div>
        <div class="meta-item">
          <span class="meta-value">{{ quiz.passing_score || 70 }}%</span>
          <span class="meta-label">to Pass</span>
        </div>
      </div>

      <div
        v-if="taken"
        class="quiz-taken"
        role="status"
        data-testid="quiz-taken"
      >
        <p class="taken-title">You have already taken this quiz</p>
        <p v-if="hasScore" class="taken-score">
          Your score: <strong>{{ taken.score }}%</strong>
          <span>
            · {{ taken.passed ? "passed" : "not passed"
            }}<template v-if="takenOn"> · {{ takenOn }}</template></span
          >
        </p>
        <p class="taken-note">It can be taken once, so this score stands.</p>
      </div>
      <p v-else-if="once" class="quiz-once" data-testid="quiz-once">
        You can take this quiz once.
      </p>

      <div class="intro-actions">
        <button
          v-if="taken"
          @click="$emit('exit')"
          class="btn-primary"
          data-testid="taken-back"
        >
          Back to my dashboard
        </button>
        <template v-else>
          <button @click="$emit('exit')" class="btn-secondary">Cancel</button>
          <button
            @click="$emit('start')"
            class="btn-primary"
            data-testid="start-quiz"
          >
            Start Quiz →
          </button>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.intro-container {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 80vh;
}
.intro-card {
  background: transparent;
  padding: 1.5625rem;
  max-width: 480px;
  width: 100%;
  text-align: center;
}
.quiz-eyebrow {
  font-family: var(--font-mono);
  font-size: var(--ui-size-11);
  text-transform: uppercase;
  letter-spacing: 0.12em;
  color: rgb(var(--color-accent));
  margin: 0 0 0.875rem;
}
.quiz-title {
  font-family: var(--font-body);
  font-size: var(--ui-size-32);
  font-weight: 500;
  line-height: 1.05;
  letter-spacing: -0.01em;
  color: rgb(var(--color-ink));
  margin: 0 0 0.875rem 0;
}
.quiz-description {
  font-family: var(--font-body);
  font-style: italic;
  font-size: var(--ui-size-15);
  color: rgb(var(--color-ink) / 0.7);
  line-height: 1.55;
  margin: 0 0 1.5rem 0;
}
.quiz-meta {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  border: 1px solid rgb(var(--color-line));
  margin-bottom: 1.5rem;
}
.meta-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 1rem 0.625rem;
  border-right: 1px solid rgb(var(--color-line));
}
.meta-item:last-child {
  border-right: none;
}
.meta-value {
  font-family: var(--font-body);
  font-size: 1.625rem;
  font-weight: 500;
  line-height: 1;
  color: rgb(var(--color-ink));
}
.meta-label {
  font-family: var(--font-mono);
  font-size: var(--ui-size-10);
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: rgb(var(--color-mute));
  margin-top: 6px;
}
.quiz-taken {
  border: 1px solid rgb(var(--color-line));
  background: rgb(var(--color-paper));
  padding: 1rem 1.125rem;
  margin-bottom: 1.5rem;
}
.taken-title {
  font-family: var(--font-ui);
  font-size: var(--ui-size-15);
  font-weight: 600;
  color: rgb(var(--color-ink));
  margin: 0 0 0.375rem;
}
.taken-score,
.taken-note,
.quiz-once {
  font-family: var(--font-ui);
  font-size: var(--ui-size-14);
  line-height: 1.5;
  color: rgb(var(--color-ink));
  margin: 0;
}
.taken-score strong {
  font-weight: 600;
}
.taken-note {
  margin-top: 0.25rem;
}
.quiz-once {
  margin-bottom: 1.5rem;
}
.intro-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.625rem;
  justify-content: center;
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
