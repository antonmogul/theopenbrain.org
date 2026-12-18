<script setup>
import { computed, useId } from "vue";
import {
  BOOLEAN_OPTIONS,
  hasQuizAnswer,
  questionTypeLabel,
} from "@/utils/quizLabels";
const titleId = useId();

const props = defineProps({
  question: {
    type: Object,
    required: true,
  },
  selectedAnswer: {
    type: String,
    default: null,
  },
  showResult: {
    type: Boolean,
    default: false,
  },
  questionNumber: {
    type: Number,
    default: 1,
  },
});

const emit = defineEmits(["answer"]);

function selectAnswer(answer) {
  if (!props.showResult) {
    emit("answer", answer);
  }
}

// Get options based on question type
const options = computed(() => {
  if (props.question.question_type === "true_false") {
    return BOOLEAN_OPTIONS;
  }
  // Parse options if stored as JSON string
  if (typeof props.question.options === "string") {
    try {
      const parsed = JSON.parse(props.question.options);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }
  return Array.isArray(props.question.options) ? props.question.options : [];
});

// The right answer, when the result carries it. A quiz is graded by the
// database (OPENBRAIN-70): the question arrives without its answer, and the
// result adds `is_correct`, plus `correct_answer` if the quiz reveals it.
const correctAnswer = computed(() =>
  typeof props.question.correct_answer === "string"
    ? props.question.correct_answer
    : null
);

// Check if current answer is correct
const isAnswerCorrect = computed(() => {
  if (!props.showResult) return null;
  if (typeof props.question.is_correct === "boolean") {
    return props.question.is_correct;
  }
  if (!props.selectedAnswer || correctAnswer.value === null) return null;
  if (props.question.question_type === "short_answer") {
    return (
      props.selectedAnswer.toLowerCase().trim() ===
      correctAnswer.value.toLowerCase().trim()
    );
  }
  return props.selectedAnswer === correctAnswer.value;
});

// How a graded option reads: "correct" (the right answer, or the reader's
// pick when it was right), "wrong" (the reader's pick, and it was not) or
// null. Without the answer only the reader's own pick can be marked.
function optionResult(option) {
  if (!props.showResult) return null;
  if (correctAnswer.value !== null) {
    if (option === correctAnswer.value) return "correct";
    return props.selectedAnswer === option ? "wrong" : null;
  }
  if (props.selectedAnswer !== option || isAnswerCorrect.value == null)
    return null;
  return isAnswerCorrect.value ? "correct" : "wrong";
}

const verdict = computed(() => {
  if (!hasQuizAnswer(props.selectedAnswer)) return "Unanswered";
  if (isAnswerCorrect.value === null) return "Answered";
  return isAnswerCorrect.value ? "Correct" : "Incorrect";
});
</script>

<template>
  <article
    class="quiz-question"
    data-testid="quiz-question"
    :aria-labelledby="titleId"
  >
    <header>
      <span
        >Q{{ questionNumber }} ·
        {{ questionTypeLabel(question.question_type) }}</span
      >
      <strong v-if="showResult">{{ verdict }}</strong>
    </header>
    <h3 :id="titleId" class="question-text" tabindex="-1">
      {{ question.question_text }}
    </h3>
    <div
      v-if="question.question_type !== 'short_answer'"
      class="options-list"
      data-testid="question-options"
      role="group"
      :aria-labelledby="titleId"
    >
      <button
        v-for="(option, index) in options"
        :key="index"
        type="button"
        class="option"
        :data-result="optionResult(option)"
        @click="selectAnswer(option)"
        :disabled="showResult"
        :aria-pressed="selectedAnswer === option"
        :data-testid="`option-${index}`"
      >
        <span class="option-letter" aria-hidden="true">{{
          String.fromCharCode(65 + index)
        }}</span>
        <span class="option-text">
          {{ option }}
          <small v-if="showResult && selectedAnswer === option"
            >Your answer</small
          >
        </span>
        <span
          v-if="showResult && optionResult(option) === 'correct'"
          role="img"
          aria-label="Correct answer"
          data-testid="answer-correct"
          >✓</span
        >
        <span
          v-else-if="showResult && optionResult(option) === 'wrong'"
          role="img"
          aria-label="Incorrect answer"
          data-testid="answer-incorrect"
          >✕</span
        >
        <span
          v-else-if="!showResult && selectedAnswer === option"
          aria-hidden="true"
          >✓</span
        >
      </button>
    </div>
    <div v-else>
      <input
        type="text"
        :value="selectedAnswer"
        :aria-labelledby="titleId"
        @input="$emit('answer', $event.target.value)"
        :disabled="showResult"
        class="answer-input"
        :class="{
          correct: showResult && isAnswerCorrect,
          incorrect: showResult && isAnswerCorrect === false && selectedAnswer,
        }"
        :placeholder="showResult ? 'No answer' : 'Type your answer…'"
        data-testid="short-answer-input"
      />
      <p
        v-if="showResult && !isAnswerCorrect && correctAnswer !== null"
        class="correct-answer-hint"
      >
        Correct answer <strong>{{ correctAnswer }}</strong>
      </p>
    </div>
    <div v-if="showResult && question.explanation" class="explanation">
      <strong>Explanation</strong>
      <p>{{ question.explanation }}</p>
    </div>
  </article>
</template>

<style scoped>
.quiz-question {
  color: rgb(var(--color-ink));
  font-family: var(--font-body);
  overflow-wrap: anywhere;
}
header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  color: rgb(var(--color-mute));
  font: var(--ui-size-12)/1.4 var(--font-mono);
  text-transform: uppercase;
  letter-spacing: 0.045em;
}
header strong {
  color: rgb(var(--color-ink));
  font-weight: 500;
}
.question-text {
  font: 500 clamp(1.25rem, 2vw, 1.75rem)/1.25 var(--font-body);
  letter-spacing: -0.02em;
  padding: 0;
  margin: 0.875rem 0 1.375rem;
  scroll-margin-block: 1rem;
  outline: none;
}
.options-list {
  display: grid;
  gap: 0.625rem;
}
.option,
.answer-input {
  width: 100%;
  text-align: left;
  padding: 0.875rem 1rem;
  color: inherit;
  min-height: 3rem;
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-ink) / 0.23);
  font: var(--ui-size-16)/1.42 var(--font-body);
  transition:
    background 0.12s ease,
    border-color 0.12s ease;
}
.option {
  cursor: pointer;
  display: flex;
  gap: 0.875rem;
  align-items: center;
}
.option:disabled,
.answer-input:disabled {
  cursor: default;
  opacity: 1;
  -webkit-text-fill-color: currentColor;
}
.option:hover:not(:disabled),
.answer-input:focus {
  border-color: rgb(var(--color-ink));
}
.option:focus-visible,
.answer-input:focus-visible {
  outline: 2px solid rgb(var(--color-ink));
  outline-offset: 3px;
}
.option-letter {
  flex: none;
  width: 2rem;
  height: 2rem;
  display: grid;
  place-items: center;
  font: 500 var(--ui-size-14)/1 var(--font-mono);
  background: rgb(var(--color-bg));
  border: 1px solid rgb(var(--color-line));
}
.option-text {
  flex: 1;
  min-width: 0;
}
.option-text small {
  display: block;
  font-size: var(--ui-size-13);
  font-weight: 500;
}
.option[aria-pressed="true"]:not(:disabled) {
  background: rgb(var(--color-complete) / 0.1);
  border-color: rgb(var(--color-ink));
  box-shadow: inset 3px 0 rgb(var(--color-complete));
}
.option[aria-pressed="true"]:not(:disabled) .option-letter {
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
}
.option[data-result="correct"],
.answer-input.correct {
  --mark: var(--color-complete);
}
.option[data-result="wrong"],
.answer-input.incorrect {
  --mark: var(--color-accent);
}
.option[data-result],
.answer-input.correct,
.answer-input.incorrect {
  background: rgb(var(--mark) / 0.11);
  border-color: color-mix(in srgb, rgb(var(--mark)) 65%, rgb(var(--color-ink)));
}
.option[data-result] .option-letter {
  background: rgb(var(--mark) / 0.2);
}
.explanation,
.correct-answer-hint {
  padding: 1rem;
  margin: 1rem 0 0;
  background: rgb(var(--color-ink) / 0.04);
  font-size: var(--ui-size-15);
  line-height: 1.55;
}
.explanation p {
  margin: 0.25rem 0 0;
}
</style>
