<script setup>
import { ref, computed, nextTick, onMounted, onUnmounted, watch } from "vue";
import { onBeforeRouteLeave, useRoute, useRouter } from "vue-router";
import { useQuizzes } from "@/composables/useQuizzes";
import { useAuth } from "@/composables/useAuth";
import { useChapterCatalog } from "@/composables/useChapterCatalog";
import { publicAsset } from "@/helper/publicAsset.mjs";
import { coverForModule } from "@/helper/chapterCover";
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
import BaseModal from "@/components/dashboard/shared/BaseModal.vue";
import Button from "@/components/dashboard/shared/Button.vue";
import { useDialogFocus } from "@/composables/useDialogFocus";
import { hasQuizAnswer } from "@/utils/quizLabels";

const route = useRoute();
const router = useRouter();
const { isAuthenticated, user } = useAuth();
const { findById } = useChapterCatalog();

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
const submitting = ref(false);
const quizRoot = ref(null);
const cancelSubmit = ref(null);
useDialogFocus(
  () => showConfirmSubmit.value,
  () => cancelSubmit.value?.$el
);
const firstMissing = computed(() =>
  questions.value.findIndex(
    (question) => !hasQuizAnswer(answers.value[question.id])
  )
);

// A keyboard user should arrive at the new question or outcome, not stay
// on Next after its label changes to Submit.
function focusStep() {
  const target = quizRoot.value?.querySelector(
    '[role="alert"], .quiz-container .question-text, .result-title, .review-header h2'
  );
  target?.focus({ preventScroll: true });
  if (
    target &&
    (target.getBoundingClientRect().top < 0 ||
      target.getBoundingClientRect().bottom > window.innerHeight * 0.65)
  ) {
    target.scrollIntoView?.({ block: "center", behavior: "instant" });
  }
}
watch([quizState, currentQuestionIndex], focusStep, { flush: "post" });

async function visitMissing() {
  showConfirmSubmit.value = false;
  const index = firstMissing.value;
  if (index === currentQuestionIndex.value) {
    await nextTick();
    focusStep();
  } else if (index >= 0) goToQuestion(index);
}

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
const quizCover = computed(() => {
  const chapter = findById(currentQuiz.value?.module_id);
  return chapter ? publicAsset(coverForModule(chapter)) : undefined;
});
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
    await nextTick(focusStep);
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
  if (submitting.value || quizState.value !== "taking") return;
  submitting.value = true;
  showConfirmSubmit.value = false;
  showConfirmLeave.value = false;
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
  } finally {
    submitting.value = false;
    if (submitFailed.value) await nextTick(focusStep);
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
  if (submitting.value) return false;
  if (showConfirmSubmit.value) {
    showConfirmSubmit.value = false;
    return false;
  }
  if (!hasUnsentAnswers.value || leaveConfirmed) return true;
  showConfirmLeave.value = true;
  return false;
});

// Reloading or closing the tab bypasses the router.
watch(hasUnsentAnswers, (dirty, _, onCleanup) => {
  if (!dirty) return;
  const warn = (event) => {
    event.preventDefault();
    event.returnValue = "";
  };
  window.addEventListener("beforeunload", warn);
  onCleanup(() => window.removeEventListener("beforeunload", warn));
});
</script>

<template>
  <main ref="quizRoot" class="quiz-view">
    <!-- Loading State -->
    <div v-if="quizState === 'loading' || loading" class="loading-container">
      <div class="loading-spinner"></div>
      <p role="status">
        {{ submitting ? "Sending answers…" : "Loading quiz…" }}
      </p>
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
        <Button data-testid="quiz-reload" @click="loadQuiz">Try again</Button>
      </template>
      <Button @click="handleExit" variant="outline"
        >Back to my dashboard</Button
      >
    </div>

    <!-- Quiz Intro -->
    <template v-else-if="quizState === 'intro' && currentQuiz">
      <p v-if="startFailed" class="quiz-notice" tabindex="-1" role="alert">
        The quiz didn't start. Check your connection and try again.
      </p>
      <p
        v-if="refusedSecond"
        class="quiz-notice"
        tabindex="-1"
        role="alert"
        data-testid="quiz-refused"
      >
        Your answers weren't counted: this quiz can be taken once, and you have
        already taken it.
      </p>
      <QuizIntro
        :quiz="currentQuiz"
        :cover="quizCover"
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
        <h1 class="header-title">{{ currentQuiz?.title }}</h1>
      </div>

      <div
        v-if="submitFailed"
        class="quiz-notice"
        tabindex="-1"
        role="alert"
        data-testid="submit-failed"
      >
        <span
          >Your answers weren't sent. They are still here: check your connection
          and send them again.</span
        >
        <Button @click="handleSubmitQuiz">Send again</Button>
      </div>

      <QuizProgress
        :current="progress.current"
        :total="progress.total"
        :time-remaining="timeRemaining"
        :answered-count="answeredCount"
        :show-question-nav="true"
        :questions="questions"
        :answers="answers"
        @go-to-question="goToQuestion"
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
        <Button
          variant="outline"
          @click="previousQuestion"
          :disabled="isFirstQuestion"
          >Previous</Button
        >
        <Button @click="handleNext" data-testid="next-question">{{
          isLastQuestion ? "Submit quiz" : "Next →"
        }}</Button>
      </div>
    </div>

    <!-- Results -->
    <div
      v-else-if="quizState === 'results' && results"
      class="results-container"
    >
      <QuizResults
        :title="currentQuiz?.title"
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
      :title="currentQuiz?.title"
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

    <BaseModal v-model="showConfirmSubmit" title="Submit the quiz?" size="sm">
      <p v-if="firstMissing >= 0" class="submit-copy">
        You have answered {{ answeredCount }} of
        {{ questions.length }} questions. Unanswered questions count as
        incorrect.
        <button type="button" class="check-missing" @click="visitMissing">
          Go to question {{ firstMissing + 1 }} →
        </button>
      </p>
      <p v-else class="submit-copy">
        All questions answered. Ready to send your answers?
      </p>
      <template #footer>
        <Button
          ref="cancelSubmit"
          variant="ghost"
          @click="showConfirmSubmit = false"
          >Go back</Button
        >
        <Button @click="handleSubmitQuiz" data-testid="confirm-submit"
          >Submit</Button
        >
      </template>
    </BaseModal>
  </main>
</template>

<style scoped>
.quiz-view {
  min-height: 100vh;
  overflow-wrap: anywhere;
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

.quiz-container {
  width: min(100%, 48rem);
  margin: clamp(0rem, 3vh, 2.5rem) auto;
  padding: clamp(1rem, 3vw, 2rem);
  background: rgb(var(--color-paper));
  border: 1px solid rgb(var(--color-line));
}
.quiz-header {
  display: flex;
  align-items: center;
  gap: 1rem;
  margin-bottom: 1.25rem;
}
.exit-btn {
  width: 2.75rem;
  height: 2.75rem;
  flex: none;
  border: 1px solid rgb(var(--color-line));
  background: transparent;
  cursor: pointer;
  display: grid;
  place-items: center;
  color: inherit;
}
.exit-btn:hover {
  border-color: currentColor;
}
.header-title {
  font: 500 var(--ui-size-18)/1.35 var(--font-body);
  padding: 0;
  margin: 0;
  letter-spacing: -0.01em;
}
.question-container {
  margin: 1.5rem 0;
  border-top: 1px solid rgb(var(--color-line));
  padding-top: 1.5rem;
}
.quiz-navigation {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.quiz-navigation button {
  padding-inline: clamp(0.625rem, 3vw, 1.25rem);
}
.submit-copy {
  hyphens: none;
  margin: 0;
  font: var(--ui-size-16)/1.5 var(--font-body);
}
.check-missing {
  display: block;
  color: inherit;
  text-underline-offset: 0.25rem;
  text-decoration: underline;
  min-height: 2.75rem;
  cursor: pointer;
}
.results-container {
  display: grid;
  min-height: 88vh;
  place-items: center;
  grid-template-columns: minmax(0, 1fr);
}
.quiz-view :deep(button:focus-visible) {
  outline: 2px solid rgb(var(--color-ink));
  outline-offset: 3px;
}
@media (max-width: 550px) {
  .quiz-container {
    margin: 0 auto;
  }
}
@media (max-width: 360px) {
  .quiz-navigation {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .quiz-navigation button:last-child {
    grid-row: 1;
  }
}
</style>
