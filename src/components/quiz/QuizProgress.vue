<script setup>
import { computed } from "vue";
import { hasQuizAnswer } from "@/utils/quizLabels";

const props = defineProps({
  current: {
    type: Number,
    required: true,
  },
  total: {
    type: Number,
    required: true,
  },
  timeRemaining: {
    type: Number,
    default: 0,
  },
  answeredCount: {
    type: Number,
    default: 0,
  },
  showQuestionNav: {
    type: Boolean,
    default: false,
  },
  answers: {
    type: Object,
    default: () => ({}),
  },
  questions: {
    type: Array,
    default: () => [],
  },
});

const emit = defineEmits(["go-to-question"]);

const progressPercentage = computed(() => {
  if (props.total === 0) return 0;
  return Math.round((props.answeredCount / props.total) * 100);
});

const formattedTime = computed(() => {
  if (!props.timeRemaining) return null;
  const mins = Math.floor(props.timeRemaining / 60);
  const secs = props.timeRemaining % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
});

const isTimeRunningLow = computed(
  () => props.timeRemaining > 0 && props.timeRemaining < 60
);

function isQuestionAnswered(questionId) {
  return hasQuizAnswer(props.answers[questionId]);
}

function goToQuestion(index) {
  emit("go-to-question", index);
}
</script>

<template>
  <div class="quiz-progress" data-testid="quiz-progress">
    <div class="progress-header">
      <div class="progress-info">
        <span class="question-count">
          Question <strong>{{ current }}</strong> of
          <strong>{{ total }}</strong>
        </span>
        <span class="answered-count" role="status">
          {{ answeredCount }} / {{ total }} answered
        </span>
      </div>

      <div
        v-if="formattedTime"
        class="timer"
        role="timer"
        aria-label="Time remaining"
        :class="{ 'time-low': isTimeRunningLow }"
        data-testid="quiz-timer"
      >
        <svg
          aria-hidden="true"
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
          <circle cx="12" cy="12" r="10"></circle>
          <polyline points="12 6 12 12 16 14"></polyline>
        </svg>
        <span class="time-value">{{ formattedTime }}</span>
      </div>
    </div>

    <!-- Progress bar -->
    <div
      class="progress-bar-container"
      role="progressbar"
      aria-label="Questions answered"
      :aria-valuenow="answeredCount"
      :aria-valuemax="total"
    >
      <div
        class="progress-bar"
        :style="{ width: progressPercentage + '%' }"
      ></div>
    </div>

    <!-- Question navigation dots (optional) -->
    <div v-if="showQuestionNav && questions.length > 0" class="question-nav">
      <button
        v-for="(question, index) in questions"
        :key="question.id"
        @click="goToQuestion(index)"
        class="nav-dot"
        type="button"
        :aria-current="index === current - 1 ? 'step' : undefined"
        :aria-label="`Question ${index + 1}, ${isQuestionAnswered(question.id) ? 'answered' : 'unanswered'}`"
        :class="{
          current: index === current - 1,
          answered: isQuestionAnswered(question.id),
        }"
        :title="`Question ${index + 1}`"
      >
        {{ index + 1 }}
      </button>
    </div>
  </div>
</template>

<style scoped>
/* Quiz progress — prototype QuizQuestion header: mono counters, magenta
   progress bar, numbered chips (ink current, teal answered). */
.quiz-progress {
  background: transparent;
  padding: 0;
}

.progress-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.46875rem;
}

.progress-info {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
}

.question-count {
  font-family: var(--font-mono);
  font-size: var(--ui-size-14);
  color: rgb(var(--color-ink));
}

.question-count strong {
  font-weight: 600;
}

.answered-count {
  font-family: var(--font-mono);
  font-size: var(--ui-size-12);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: rgb(var(--color-mute));
}

.timer {
  display: flex;
  align-items: center;
  gap: 0.234375rem;
  padding: 0.234375rem 0.5625rem;
  border: 1px solid rgb(var(--color-line));
  border-radius: var(--radius-control);
  color: rgb(var(--color-ink));
}

.timer.time-low {
  background: rgb(var(--color-warn) / 0.14);
  border-color: rgb(var(--color-warn));
  font-weight: 600;
}
.time-value {
  font-family: var(--font-mono);
  font-size: var(--ui-size-14);
  font-variant-numeric: tabular-nums;
}

.progress-bar-container {
  height: 4px;
  background: rgb(var(--color-ink) / 0.08);
  overflow: hidden;
}

.progress-bar {
  height: 100%;
  background: rgb(var(--color-complete));
  transition: width 0.3s ease;
}

.question-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3125rem;
  margin-top: 0.625rem;
}

.nav-dot {
  width: 2.375rem;
  height: 2.375rem;
  color: rgb(var(--color-ink));
  background: transparent;
  border: 1px solid rgb(var(--color-line));
  font: var(--ui-size-14)/1 var(--font-mono);
  display: grid;
  place-items: center;
  cursor: pointer;
  position: relative;
}
.nav-dot.current {
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
}
.nav-dot.answered:not(.current) {
  background: rgb(var(--color-complete) / 0.12);
}
.nav-dot.answered::after {
  content: "";
  position: absolute;
  bottom: 2px;
  inset-inline: 27%;
  height: 3px;
  background: rgb(var(--color-complete));
}
.nav-dot:hover {
  border-color: rgb(var(--color-ink));
}
.nav-dot:focus-visible {
  outline: 2px solid rgb(var(--color-ink));
  outline-offset: 2px;
}
</style>
