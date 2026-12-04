<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from "vue";
import { onBeforeRouteLeave, useRoute, useRouter } from "vue-router";
import { useQuizzes } from "@/composables/useQuizzes";
import { useAuth } from "@/composables/useAuth";
import {
  fetchEarlierResult,
  isAlreadyTaken,
  singleAttempt,
} from "@/services/api/quizzes";

import QuizProgress from "@/components/quiz/QuizProgress.vue";
import QuizQuestion from "@/components/quiz/QuizQuestion.vue";
import QuizResults from "@/components/quiz/QuizResults.vue";
import QuizIntro from "@/components/quiz/QuizIntro.vue";
import QuizReview from "@/components/quiz/QuizReview.vue";
import CloseIcon from "@/icons/custom/CloseIcon.vue";
import ConfirmDialog from "@/components/dashboard/shared/ConfirmDialog.vue";

const route = useRoute();
const router = useRouter();
const { isAuthenticated, user } = useAuth();

const {
  currentQuiz,
  questions,
  currentQuestion,
  currentQuestionIndex,
  answers,
  loading,
  timeRemaining,
  progress,
  isLastQuestion,
  isFirstQuestion,
  answeredCount,
  fetchQuiz,
  startQuiz,
  answerQuestion,
  nextQuestion,
  previousQuestion,
  goToQuestion,
  submitQuiz,
  resetQuiz,
  stopTimer,
} = useQuizzes();

// Quiz states
const quizState = ref("loading"); // loading, intro, taking, results, review
const results = ref(null);
const showConfirmSubmit = ref(false);
// A quiz that didn't start or didn't send stays where it is, answers and
// all, with a way to try again (OPENBRAIN-67). `loadFailure` is why the quiz
// could not be opened at all: "missing" | "network".
const loadFailure = ref(null);
const startFailed = ref(false);
const submitFailed = ref(false);
// A quiz set to one attempt that this reader has already taken
// (OPENBRAIN-73): the attempt that stands ({ score, passed, completed_at },
// or {} when the database said so and the score could not be read). The
// page shows it in place of Start. `refusedSecond` is true when answers
// were handed in and the database refused them for that reason.
const taken = ref(null);
const refusedSecond = ref(false);
const canRetry = computed(() => !singleAttempt(currentQuiz.value));
// Leaving a quiz with answers in it asks first.
const showConfirmLeave = ref(false);
let leaveConfirmed = false;

// Get quiz ID from route
const quizId = computed(() => route.params.quizId);

// Load quiz on mount
onMounted(async () => {
  if (!isAuthenticated.value) {
    router.push("/");
    return;
  }

  await loadQuiz();
});

async function loadQuiz() {
  if (!quizId.value) return;
  quizState.value = "loading";
  loadFailure.value = null;
  try {
    const quiz = await fetchQuiz(quizId.value);
    taken.value = await earlierResult(quiz);
    currentQuiz.value = quiz;
    quizState.value = "intro";
  } catch (e) {
    console.error("QuizView: Error loading quiz:", e);
    loadFailure.value = e?.message === "Quiz not found" ? "missing" : "network";
    quizState.value = "error";
  }
}

// The attempt that stands, for a quiz that can be taken once. A read that
// fails is not a reason to keep the reader out: the database refuses a
// second attempt itself once 20261204220200 is pushed.
async function earlierResult(quiz) {
  if (!singleAttempt(quiz)) return null;
  try {
    return await fetchEarlierResult(quiz.id, user.value?.id);
  } catch (e) {
    console.error("QuizView: Error reading the earlier attempt:", e);
    return null;
  }
}

// Cleanup on unmount
onUnmounted(() => {
  stopTimer();
  resetQuiz();
});

// Watch for time running out
watch(
  () => timeRemaining.value,
  (newTime) => {
    if (newTime === 0 && quizState.value === "taking") {
      handleSubmitQuiz();
    }
  }
);

// Start the quiz
async function handleStartQuiz() {
  startFailed.value = false;
  try {
    await startQuiz(quizId.value);
    quizState.value = "taking";
  } catch (e) {
    console.error("QuizView: Error starting quiz:", e);
    stopTimer();
    startFailed.value = true;
  }
}

// Handle answer selection
function handleAnswer(answer) {
  if (currentQuestion.value) {
    answerQuestion(currentQuestion.value.id, answer);
  }
}

// Handle next question
function handleNext() {
  if (isLastQuestion.value) {
    showConfirmSubmit.value = true;
  } else {
    nextQuestion();
  }
}

// Submit the quiz
async function handleSubmitQuiz() {
  showConfirmSubmit.value = false;
  submitFailed.value = false;
  try {
    results.value = await submitQuiz();
    quizState.value = "results";
  } catch (e) {
    console.error("QuizView: Error submitting quiz:", e);
    if (isAlreadyTaken(e)) {
      await showAlreadyTaken();
      return;
    }
    submitFailed.value = true;
  }
}

// The database refused these answers: the quiz can be taken once and this
// reader already has. Sending again cannot work, so the page goes back to
// the quiz's front with the score that stands.
async function showAlreadyTaken() {
  const quiz = currentQuiz.value;
  const earlier = await earlierResult({
    ...quiz,
    allow_multiple_attempts: false,
  });
  stopTimer();
  resetQuiz();
  currentQuiz.value = { ...quiz, allow_multiple_attempts: false };
  taken.value = earlier || {};
  refusedSecond.value = true;
  quizState.value = "intro";
}

// Review answers
function handleReview() {
  quizState.value = "review";
}

// Retry quiz
async function handleRetry() {
  if (!canRetry.value) return;
  const quiz = currentQuiz.value;
  resetQuiz();
  startFailed.value = false;
  try {
    await startQuiz(quizId.value);
    quizState.value = "taking";
  } catch (e) {
    console.error("QuizView: Error restarting quiz:", e);
    stopTimer();
    currentQuiz.value = quiz;
    startFailed.value = true;
    quizState.value = "intro";
  }
}

// Exit quiz
function handleExit() {
  router.push("/student");
}

// Answers given and not yet sent: leaving would lose them.
const hasUnsentAnswers = computed(
  () => quizState.value === "taking" && answeredCount.value > 0
);

function requestExit() {
  if (hasUnsentAnswers.value) showConfirmLeave.value = true;
  else handleExit();
}

function confirmLeave() {
  leaveConfirmed = true;
  showConfirmLeave.value = false;
  handleExit();
}

// The browser's Back button and any other link out of the quiz.
onBeforeRouteLeave(() => {
  if (!hasUnsentAnswers.value || leaveConfirmed) return true;
  showConfirmLeave.value = true;
  return false;
});

// Go back to intro
function handleBack() {
  showConfirmSubmit.value = false;
}

// Navigate to specific question in review mode
function handleGoToQuestion(index) {
  goToQuestion(index);
}
</script>

<template>
  <div class="quiz-view">
    <!-- Loading State -->
    <div v-if="quizState === 'loading' || loading" class="loading-container">
      <div class="loading-spinner"></div>
      <p>Loading quiz…</p>
    </div>

    <!-- Error State -->
    <div v-else-if="quizState === 'error'" class="error-container">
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
      <template v-if="loadFailure === 'missing'">
        <h2>This quiz isn't available</h2>
        <p>It may have been removed, or it isn't open to students yet.</p>
      </template>
      <template v-else>
        <h2>We couldn't load this quiz</h2>
        <p>Check your connection and try again.</p>
        <button class="btn-primary" data-testid="quiz-reload" @click="loadQuiz">
          Try again
        </button>
      </template>
      <button @click="handleExit" class="btn-secondary">
        Back to my dashboard
      </button>
    </div>

    <!-- Quiz Intro -->
    <template v-else-if="quizState === 'intro' && currentQuiz">
      <p v-if="startFailed" class="quiz-notice" role="alert">
        The quiz didn't start. Check your connection and try again.
      </p>
      <p
        v-if="refusedSecond"
        class="quiz-notice"
        role="alert"
        data-testid="quiz-refused"
      >
        Your answers weren't counted: this quiz can be taken once, and you have
        already taken it.
      </p>
      <QuizIntro
        :quiz="currentQuiz"
        :taken="taken"
        @exit="handleExit"
        @start="handleStartQuiz"
      />
    </template>

    <!-- Taking Quiz -->
    <div v-else-if="quizState === 'taking'" class="quiz-container">
      <div class="quiz-header">
        <button
          class="exit-btn"
          title="Leave quiz"
          aria-label="Leave quiz"
          data-testid="quiz-exit"
          @click="requestExit"
        >
          <CloseIcon :width="20" :height="20" />
        </button>
        <h2 class="header-title">{{ currentQuiz?.title }}</h2>
      </div>

      <div
        v-if="submitFailed"
        class="quiz-notice"
        role="alert"
        data-testid="submit-failed"
      >
        <span
          >Your answers weren't sent. They are still here: check your connection
          and send them again.</span
        >
        <button class="btn-primary" @click="handleSubmitQuiz">
          Send again
        </button>
      </div>

      <QuizProgress
        :current="progress.current"
        :total="progress.total"
        :time-remaining="timeRemaining"
        :answered-count="answeredCount"
        :show-question-nav="true"
        :questions="questions"
        :answers="answers"
        @go-to-question="handleGoToQuestion"
      />

      <div class="question-container">
        <QuizQuestion
          v-if="currentQuestion"
          :question="currentQuestion"
          :selected-answer="answers[currentQuestion.id]"
          :question-number="currentQuestionIndex + 1"
          :show-result="false"
          @answer="handleAnswer"
        />
      </div>

      <div class="quiz-navigation">
        <button
          @click="previousQuestion"
          :disabled="isFirstQuestion"
          class="nav-btn"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <polyline points="15 18 9 12 15 6"></polyline>
          </svg>
          Previous
        </button>

        <button
          @click="handleNext"
          class="nav-btn primary"
          data-testid="next-question"
        >
          {{ isLastQuestion ? "Submit quiz" : "Next" }}
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <polyline points="9 18 15 12 9 6"></polyline>
          </svg>
        </button>
      </div>
    </div>

    <!-- Results -->
    <div
      v-else-if="quizState === 'results' && results"
      class="results-container"
    >
      <QuizResults
        :score="results.score"
        :passed="results.passed"
        :correct-count="results.correctCount"
        :total="results.total"
        :passing-score="results.passingScore"
        :time-taken="results.timeTaken"
        :can-retry="canRetry"
        @retry="handleRetry"
        @review="handleReview"
        @close="handleExit"
      />
    </div>

    <!-- Review Mode -->
    <QuizReview
      v-else-if="quizState === 'review'"
      :questions="questions"
      :answers="answers"
      :answers-shown="results?.answersShown !== false"
      :can-retry="canRetry"
      @exit="handleExit"
      @retry="handleRetry"
    />

    <ConfirmDialog
      v-model="showConfirmLeave"
      title="Leave this quiz?"
      confirm-label="Leave quiz"
      cancel-label="Keep going"
      variant="warn"
      @confirm="confirmLeave"
    >
      Your {{ answeredCount === 1 ? "answer" : `${answeredCount} answers` }}
      won't be saved, and the quiz starts again next time.
    </ConfirmDialog>

    <!-- Confirm Submit Modal -->
    <Teleport to="body">
      <div
        v-if="showConfirmSubmit"
        class="modal-overlay"
        @click.self="handleBack"
      >
        <div class="confirm-modal">
          <h3>Submit the quiz?</h3>
          <p v-if="answeredCount < questions.length">
            You have answered {{ answeredCount }} of
            {{ questions.length }} questions. Unanswered questions will be
            marked as incorrect.
          </p>
          <p v-else>Are you ready to submit your answers?</p>
          <div class="modal-actions">
            <button @click="handleBack" class="btn-secondary">Go back</button>
            <button
              @click="handleSubmitQuiz"
              class="btn-primary"
              data-testid="confirm-submit"
            >
              Submit
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.quiz-view {
  min-height: 100vh;
  background: rgb(var(--color-bg));
  color: rgb(var(--color-ink));
  font-family: var(--font-body);
  padding: 0.9375rem;
}

/* Loading State */
.loading-container,
.error-container {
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

.error-container svg {
  color: rgb(var(--color-accent));
}

.error-container h2 {
  margin: 0;
  color: rgb(var(--color-ink));
}

/* A start or send that failed: says so and keeps the quiz as it was. */
.quiz-notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  max-width: 800px;
  margin: 0.75rem auto;
  padding: 0.75rem 1rem;
  border: 1px solid rgb(var(--color-warn));
  border-radius: var(--radius-control);
  background: rgb(var(--color-warn) / 0.12);
  color: rgb(var(--color-ink));
  font-family: var(--font-body);
  font-size: var(--ui-size-15);
  line-height: 1.4;
}

/* Quiz Container */
.quiz-container {
  max-width: 800px;
  margin: 0 auto;
}

.quiz-header {
  display: flex;
  align-items: center;
  gap: 0.625rem;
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

.header-title {
  font-family: var(--font-mono);
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: rgb(var(--color-ink));
  margin: 0;
}

.question-container {
  margin: 0.9375rem 0;
}

.quiz-navigation {
  display: flex;
  justify-content: space-between;
  gap: 0.625rem;
}

.nav-btn {
  display: flex;
  align-items: center;
  gap: 0.3125rem;
  padding: 0.5rem 1rem;
  background: transparent;
  color: rgb(var(--color-ink));
  border: 1px solid rgb(var(--color-ink) / 0.85);
  border-radius: var(--radius-control);
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  cursor: pointer;
  transition:
    background 0.12s ease,
    color 0.12s ease;
}

.nav-btn:hover:not(:disabled) {
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
}

.nav-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.nav-btn.primary {
  background: rgb(var(--color-ink));
  color: rgb(var(--color-paper));
  border-color: rgb(var(--color-ink));
}

.nav-btn.primary:hover {
  background: rgb(var(--color-ink) / 0.85);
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
  margin: 0 0 0.46875rem 0;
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

/* Results */
.results-container {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 80vh;
  padding: 1.25rem;
}

/* Review */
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
</style>
