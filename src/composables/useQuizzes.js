import { ref, computed } from "vue";
import { bestPercentage, hasQuizAnswer } from "@/utils/quizLabels";
import { useAuth } from "./useAuth";
import { authedRequest as supabaseRest } from "@/services/api/client";
import {
  isAlreadyTaken,
  loadQuizForReader,
  questionsWithFeedback,
  submitQuizAnswers,
  withQuestionCounts,
} from "@/services/api/quizzes";
import { couldntLoad } from "./withAsyncState";

/**
 * What `error` says after a failed quiz request (OPENBRAIN-73): a sentence
 * for the reader. The reader's sidebar panel prints it as it is; the server's
 * reply ("API Error 500: {…}") goes to the console, and callers still get the
 * thrown error itself.
 */
export function quizErrorMessage(err, doing = "load") {
  if (isAlreadyTaken(err))
    return "This quiz can be taken once, and you have already taken it.";
  if (err?.message === "Quiz not found")
    return "This quiz isn't available. It may have been removed, or it isn't open to students yet.";
  if (doing === "submit")
    return "Your answers weren't handed in. Check your connection and try again.";
  return couldntLoad(doing === "list" ? "the quizzes" : "this quiz");
}

export function useQuizzes() {
  const quizzes = ref([]);
  const availableQuizzes = ref([]);
  const recentAttempts = ref([]);
  const attemptsError = ref(false);
  const currentQuiz = ref(null);
  const questions = ref([]);
  const currentQuestionIndex = ref(0);
  const answers = ref({});
  const loading = ref(false);
  const error = ref(null);
  const attemptId = ref(null);
  const timeRemaining = ref(0);
  const quizStartTime = ref(null);
  const timerInterval = ref(null);

  const { user } = useAuth();

  // Fisher-Yates shuffle algorithm
  function shuffleArray(array) {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }

  // Fetch available quizzes for a module
  async function fetchQuizzes(moduleId) {
    loading.value = true;
    error.value = null;

    try {
      let query = `quizzes?is_published=eq.true&select=*&order=created_at.desc`;

      if (moduleId) {
        query += `&module_id=eq.${moduleId}`;
      }

      const data = await supabaseRest(query);
      quizzes.value = await withQuestionCounts(data, supabaseRest);
    } catch (e) {
      console.error("useQuizzes: Error fetching quizzes:", e);
      error.value = quizErrorMessage(e, "list");
      quizzes.value = [];
    } finally {
      loading.value = false;
    }
  }

  // Scope the embedded attempts to the current student, even for a reader
  // who can also see other people's results. The left join keeps new quizzes.
  let quizRequest = 0;
  async function fetchAvailableQuizzes(moduleIds) {
    const requestId = ++quizRequest;
    const student = user.value?.id;
    const current = () =>
      requestId === quizRequest && student === user.value?.id;
    loading.value = true;
    error.value = null;
    availableQuizzes.value = [];
    try {
      if (!student || !moduleIds?.length) return;
      const data = await supabaseRest(
        `quizzes?is_published=eq.true&module_id=in.(${moduleIds.join(",")})` +
          "&select=*,module:modules(id,title),attempts:quiz_attempts(score,total_points)" +
          `&attempts.student_id=eq.${student}&attempts.completed_at=not.is.null&order=created_at.desc`
      );
      if (!current()) return;

      // Readers can request counts but cannot read the question table.
      const counted = await withQuestionCounts(data, supabaseRest);
      if (!current()) return;
      availableQuizzes.value = counted.map(({ attempts, ...quiz }) => ({
        ...quiz,
        module_title: quiz.module?.title,
        bestScore: bestPercentage(attempts),
      }));
    } catch (e) {
      if (!current()) return;
      console.error("useQuizzes: Error fetching available quizzes:", e);
      error.value = quizErrorMessage(e, "list");
    } finally {
      if (requestId === quizRequest) loading.value = false;
    }
  }

  let attemptsRequest = 0;
  async function fetchRecentAttempts(limit = 5) {
    const requestId = ++attemptsRequest;
    const student = user.value?.id;
    const current = () =>
      requestId === attemptsRequest && student === user.value?.id;
    recentAttempts.value = [];
    attemptsError.value = false;
    if (!student) return [];
    try {
      const data = await supabaseRest(
        `quiz_attempts?student_id=eq.${student}&completed_at=not.is.null` +
          "&select=id,quiz_id,score,total_points,passed,completed_at,quiz:quizzes(title)" +
          `&order=completed_at.desc,id.desc&limit=${limit}`
      );
      if (current()) recentAttempts.value = data || [];
      return recentAttempts.value;
    } catch (e) {
      if (current()) {
        console.error("useQuizzes: Error fetching recent attempts:", e);
        attemptsError.value = true;
      }
      return [];
    }
  }

  // Fetch a single quiz by ID with its questions. They arrive without their
  // answers: only a visible quiz is handed out, and it is graded on hand-in.
  async function fetchQuiz(quizId) {
    loading.value = true;
    error.value = null;

    try {
      const quiz = await loadQuizForReader(quizId, supabaseRest);
      if (!quiz) throw new Error("Quiz not found");
      return quiz;
    } catch (e) {
      console.error("useQuizzes: Error fetching quiz:", e);
      error.value = quizErrorMessage(e);
      throw e;
    } finally {
      loading.value = false;
    }
  }

  // Start a quiz attempt
  async function startQuiz(quizId) {
    if (!user.value) {
      throw new Error("User not authenticated");
    }

    loading.value = true;
    error.value = null;

    try {
      // Fetch quiz with questions
      const quiz = await fetchQuiz(quizId);

      currentQuiz.value = quiz;
      questions.value = shuffleArray(quiz.quiz_questions || []);
      currentQuestionIndex.value = 0;
      answers.value = {};
      quizStartTime.value = new Date();

      // Set up timer if quiz has time limit
      if (quiz.time_limit_minutes) {
        timeRemaining.value = quiz.time_limit_minutes * 60;
        startTimer();
      } else {
        timeRemaining.value = 0;
      }

      // Nothing is written yet: the database records the attempt when the
      // quiz is handed in (submitQuiz), so attemptId is null until then.
      attemptId.value = null;

      return {
        quiz: currentQuiz.value,
        questions: questions.value,
        attemptId: attemptId.value,
      };
    } catch (e) {
      console.error("useQuizzes: Error starting quiz:", e);
      error.value = quizErrorMessage(e);
      throw e;
    } finally {
      loading.value = false;
    }
  }

  // Start countdown timer
  function startTimer() {
    if (timerInterval.value) {
      clearInterval(timerInterval.value);
    }

    timerInterval.value = setInterval(() => {
      if (timeRemaining.value > 0) {
        timeRemaining.value--;
      } else {
        // Time's up - auto submit
        clearInterval(timerInterval.value);
        timerInterval.value = null;
      }
    }, 1000);
  }

  // Stop timer
  function stopTimer() {
    if (timerInterval.value) {
      clearInterval(timerInterval.value);
      timerInterval.value = null;
    }
  }

  // Submit answer for a question
  function answerQuestion(questionId, answer) {
    answers.value = { ...answers.value, [questionId]: answer };
  }

  // Go to next question
  function nextQuestion() {
    if (currentQuestionIndex.value < questions.value.length - 1) {
      currentQuestionIndex.value++;
    }
  }

  // Go to previous question
  function previousQuestion() {
    if (currentQuestionIndex.value > 0) {
      currentQuestionIndex.value--;
    }
  }

  // Jump to a specific question
  function goToQuestion(index) {
    if (index >= 0 && index < questions.value.length) {
      currentQuestionIndex.value = index;
    }
  }

  // Submit the quiz. The database grades it and records the attempt
  // (submit_quiz); the answers come back with the result, if the quiz shows
  // them (OPENBRAIN-70). Nothing is graded or stored from here.
  async function submitQuiz() {
    if (!user.value || !currentQuiz.value) {
      throw new Error("Invalid quiz state");
    }

    loading.value = true;
    stopTimer();

    try {
      const timeTaken = Math.floor((new Date() - quizStartTime.value) / 1000);

      const graded = await submitQuizAnswers(
        currentQuiz.value.id,
        answers.value,
        quizStartTime.value,
        supabaseRest
      );

      attemptId.value = graded.attempt_id || null;
      questions.value = questionsWithFeedback(questions.value, graded.feedback);
      return {
        score: graded.score,
        passed: graded.passed === true,
        correctCount: graded.correct_count ?? 0,
        total: graded.total ?? questions.value.length,
        passingScore:
          graded.passing_score ?? currentQuiz.value.passing_score ?? 70,
        timeTaken: graded.time_taken_seconds ?? timeTaken,
        answersShown: graded.answers_shown !== false,
      };
    } catch (e) {
      console.error("useQuizzes: Error submitting quiz:", e);
      error.value = quizErrorMessage(e, "submit");
      throw e;
    } finally {
      loading.value = false;
    }
  }

  // Fetch user's quiz history
  async function fetchQuizHistory(quizId = null, limit = 10) {
    if (!user.value) return [];

    try {
      let query = `quiz_attempts?student_id=eq.${user.value.id}&select=*,quiz:quizzes(id,title,passing_score)&order=started_at.desc&limit=${limit}`;

      if (quizId) {
        query += `&quiz_id=eq.${quizId}`;
      }

      const data = await supabaseRest(query);
      return data || [];
    } catch (e) {
      console.error("useQuizzes: Error fetching quiz history:", e);
      return [];
    }
  }

  // Reset quiz state
  function resetQuiz() {
    stopTimer();
    currentQuiz.value = null;
    questions.value = [];
    currentQuestionIndex.value = 0;
    answers.value = {};
    attemptId.value = null;
    timeRemaining.value = 0;
    quizStartTime.value = null;
    error.value = null;
  }

  // Computed properties
  const currentQuestion = computed(
    () => questions.value[currentQuestionIndex.value] || null
  );

  const progress = computed(() => ({
    current: currentQuestionIndex.value + 1,
    total: questions.value.length,
    percentage:
      questions.value.length > 0
        ? Math.round(
            ((currentQuestionIndex.value + 1) / questions.value.length) * 100
          )
        : 0,
  }));

  const isLastQuestion = computed(
    () => currentQuestionIndex.value === questions.value.length - 1
  );

  const isFirstQuestion = computed(() => currentQuestionIndex.value === 0);

  const answeredCount = computed(
    () => Object.values(answers.value).filter(hasQuizAnswer).length
  );

  const isQuizComplete = computed(
    () => answeredCount.value === questions.value.length
  );

  // Format time remaining as MM:SS
  const formattedTimeRemaining = computed(() => {
    const mins = Math.floor(timeRemaining.value / 60);
    const secs = timeRemaining.value % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  });

  const isTimeRunningLow = computed(() => timeRemaining.value < 60);

  return {
    // State
    quizzes,
    availableQuizzes,
    recentAttempts,
    attemptsError,
    currentQuiz,
    questions,
    currentQuestion,
    currentQuestionIndex,
    answers,
    loading,
    error,
    timeRemaining,
    formattedTimeRemaining,
    isTimeRunningLow,
    attemptId,

    // Computed
    progress,
    isLastQuestion,
    isFirstQuestion,
    answeredCount,
    isQuizComplete,

    // Methods
    fetchQuizzes,
    fetchAvailableQuizzes,
    fetchRecentAttempts,
    fetchQuiz,
    startQuiz,
    answerQuestion,
    nextQuestion,
    previousQuestion,
    goToQuestion,
    submitQuiz,
    fetchQuizHistory,
    resetQuiz,
    stopTimer,
  };
}
