import { ref } from "vue";
import { authedRequest as supabaseRest } from "@/services/api/client";
import { couldntLoad } from "@/composables/withAsyncState";

// Every write asks for the rows it changed. The database's row rules filter
// a write they don't allow down to no rows and still answer 200, as does a
// write to a row that has been deleted, so "no error" is not "saved"
// (OPENBRAIN-71, D6).
const ROWS_BACK = { Prefer: "return=representation" };
const changedARow = (rows) => Array.isArray(rows) && rows.length > 0;
const nothingSaved = (what) =>
  `Nothing was saved: this ${what} no longer exists, or your account isn't allowed to change it. Reload the page to see what is there.`;
const nothingDeleted = (what) =>
  `The ${what} wasn't deleted: it is already gone, or your account isn't allowed to delete it.`;

/**
 * Creator-dashboard "Quizzes" section: quiz list + per-quiz stats, the quiz
 * editor (with module/section binding and settings), and the nested question
 * editor (multiple-choice / other types).
 *
 * Extracted verbatim from DashboardView.vue (#10 — dashboard section
 * composables). Behavior unchanged; only relocated. Self-contained apart from
 * `profile` (passed in) for created_by on new quizzes.
 *
 * @param {import('vue').Ref} profile - the authenticated user's profile ref
 */
/**
 * Delete a quiz with its questions, its students' attempts and their answers
 * in one step (OPENBRAIN-72, D5): `delete_quiz` does it in one transaction
 * (20261204210000_delete_quiz.sql).
 *
 * Until that migration is pushed the function is not there and PostgREST
 * answers 404. Only then: delete the quizzes row alone, still one request,
 * which the foreign keys cascade to the rest or refuse whole. Any other
 * failure is a failure. DELETE this fallback once the migration is live.
 *
 * @returns {Promise<{ questions?: number, attempts?: number } | null>} what
 *   went with it; null when the quiz was already gone.
 */
export async function deleteQuizWhole(quizId, request = supabaseRest) {
  try {
    // null (or nothing) back: the quiz was already gone, so nothing was deleted.
    const done = await request("rpc/delete_quiz", {
      method: "POST",
      body: JSON.stringify({ p_quiz_id: quizId }),
    });
    return done && !(Array.isArray(done) && done.length === 0) ? done : null;
  } catch (err) {
    if (err?.status !== 404) throw err;
  }
  const rows = await request(`quizzes?id=eq.${quizId}`, {
    method: "DELETE",
    headers: ROWS_BACK,
  });
  return changedARow(rows) ? {} : null;
}

export function useDashboardQuizzes(profile) {
  // ---- state ----
  const quizzes = ref([]);
  const quizzesLoading = ref(false);
  const quizzesError = ref(null);
  // A save or delete that failed, in plain words (it used to be a browser
  // alert with the server's reply in it).
  const quizNotice = ref("");
  const showQuizEditor = ref(false);
  const editingQuiz = ref(null);
  const quizForm = ref({
    title: "",
    description: "",
    module_id: null,
    section_id: null,
    time_limit_minutes: 15,
    passing_score: 70,
    allow_multiple_attempts: true,
    show_correct_answers: true,
    is_published: false,
    questions: [],
  });
  const showQuestionEditor = ref(false);
  const editingQuestion = ref(null);
  const questionForm = ref({
    question_text: "",
    question_type: "multiple_choice",
    options: ["", "", "", ""],
    correct_answer: "",
    points: 1,
  });

  // ---- fetch ----
  async function fetchQuizzes() {
    quizzesLoading.value = true;
    quizzesError.value = null;

    try {
      const data = await supabaseRest(
        "quizzes?select=*,modules(title)&order=created_at.desc"
      );

      // Get stats for each quiz
      const quizzesWithStats = await Promise.all(
        data.map(async (quiz) => {
          const questions = await supabaseRest(
            `quiz_questions?quiz_id=eq.${quiz.id}&select=id`
          );
          const attempts = await supabaseRest(
            `quiz_attempts?quiz_id=eq.${quiz.id}&select=score,total_points,status`
          );

          const completedAttempts = attempts.filter(
            (a) => a.status === "completed"
          );
          const avgScore = completedAttempts.length
            ? Math.round(
                completedAttempts.reduce(
                  (sum, a) => sum + (a.score / a.total_points) * 100,
                  0
                ) / completedAttempts.length
              )
            : 0;
          const passRate = completedAttempts.length
            ? Math.round(
                (completedAttempts.filter(
                  (a) => (a.score / a.total_points) * 100 >= quiz.passing_score
                ).length /
                  completedAttempts.length) *
                  100
              )
            : 0;

          return {
            ...quiz,
            questionCount: questions.length,
            attemptCount: attempts.length,
            avgScore,
            passRate,
          };
        })
      );

      quizzes.value = quizzesWithStats;
    } catch (err) {
      console.error("Error fetching quizzes:", err);
      quizzesError.value = couldntLoad("the quizzes");
    } finally {
      quizzesLoading.value = false;
    }
  }

  // ---- quiz editor ----
  function openQuizEditor(quiz = null) {
    quizNotice.value = "";
    if (quiz) {
      editingQuiz.value = quiz;
      quizForm.value = {
        title: quiz.title,
        description: quiz.description || "",
        module_id: quiz.module_id,
        section_id: quiz.section_id,
        time_limit_minutes: quiz.time_limit_minutes || 15,
        passing_score: quiz.passing_score || 70,
        allow_multiple_attempts: quiz.allow_multiple_attempts ?? true,
        show_correct_answers: quiz.show_correct_answers ?? true,
        is_published: quiz.is_published ?? false,
        questions: [],
      };
      // Fetch questions
      fetchQuizQuestions(quiz.id);
    } else {
      editingQuiz.value = null;
      quizForm.value = {
        title: "",
        description: "",
        module_id: null,
        section_id: null,
        time_limit_minutes: 15,
        passing_score: 70,
        allow_multiple_attempts: true,
        show_correct_answers: true,
        is_published: false,
        questions: [],
      };
    }
    showQuizEditor.value = true;
  }

  async function fetchQuizQuestions(quizId) {
    try {
      const questions = await supabaseRest(
        `quiz_questions?quiz_id=eq.${quizId}&select=*&order=order_index.asc`
      );
      quizForm.value.questions = questions;
    } catch (err) {
      // An empty list here would read as "this quiz has no questions".
      console.error("Error fetching quiz questions:", err);
      quizNotice.value = couldntLoad("this quiz's questions");
    }
  }

  function closeQuizEditor() {
    showQuizEditor.value = false;
    editingQuiz.value = null;
  }

  async function saveQuiz() {
    quizNotice.value = "";
    try {
      const quizData = {
        title: quizForm.value.title,
        description: quizForm.value.description,
        module_id: quizForm.value.module_id,
        section_id: quizForm.value.section_id,
        time_limit_minutes: quizForm.value.time_limit_minutes,
        passing_score: quizForm.value.passing_score,
        allow_multiple_attempts: quizForm.value.allow_multiple_attempts,
        show_correct_answers: quizForm.value.show_correct_answers,
        // Students only see quizzes that are published and attached to a
        // chapter (useQuizzes filters on both) — OPENBRAIN-54.
        is_published: !!quizForm.value.is_published,
      };

      let rows;
      if (editingQuiz.value) {
        rows = await supabaseRest(`quizzes?id=eq.${editingQuiz.value.id}`, {
          method: "PATCH",
          headers: ROWS_BACK,
          body: JSON.stringify(quizData),
        });
      } else {
        quizData.created_by = profile.value?.id;
        rows = await supabaseRest("quizzes", {
          method: "POST",
          headers: ROWS_BACK,
          body: JSON.stringify(quizData),
        });
      }
      // The editor stays open with what was typed.
      if (!changedARow(rows)) {
        quizNotice.value = editingQuiz.value
          ? nothingSaved("quiz")
          : "The quiz wasn't created. Try again.";
        return;
      }

      closeQuizEditor();
      await fetchQuizzes();
    } catch (err) {
      console.error("Error saving quiz:", err);
      quizNotice.value = "The quiz didn't save. Try again.";
    }
  }

  // The section asks first (ConfirmDialog); this only deletes. One request,
  // so a quiz is deleted whole or not at all (D5): no more "quiz with no
  // questions" when a step in the middle failed.
  async function deleteQuiz(quizId) {
    quizNotice.value = "";
    try {
      // One request: delete_quiz, or while it isn't pushed, the quiz row
      // itself, whose questions, attempts and answers go with it through the
      // foreign keys' ON DELETE CASCADE. Nothing back means nothing was
      // deleted (gone already, or refused).
      const result = await deleteQuizWhole(quizId);
      if (!result) quizNotice.value = nothingDeleted("quiz");
      await fetchQuizzes();
    } catch (err) {
      console.error("Error deleting quiz:", err);
      quizNotice.value =
        err?.status === 403
          ? "You don't have permission to delete this quiz."
          : "The quiz wasn't deleted. Nothing was changed. Try again.";
      await fetchQuizzes().catch(() => {});
    }
  }

  // ---- question editor ----
  function openQuestionEditor(question = null) {
    if (question) {
      editingQuestion.value = question;
      questionForm.value = {
        question_text: question.question_text,
        question_type: question.question_type,
        options: question.options || ["", "", "", ""],
        correct_answer: question.correct_answer || "",
        points: question.points || 1,
      };
    } else {
      editingQuestion.value = null;
      questionForm.value = {
        question_text: "",
        question_type: "multiple_choice",
        options: ["", "", "", ""],
        correct_answer: "",
        points: 1,
      };
    }
    showQuestionEditor.value = true;
  }

  function closeQuestionEditor() {
    showQuestionEditor.value = false;
    editingQuestion.value = null;
  }

  async function saveQuestion() {
    if (!editingQuiz.value) return;
    quizNotice.value = "";

    try {
      const questionData = {
        quiz_id: editingQuiz.value.id,
        question_text: questionForm.value.question_text,
        question_type: questionForm.value.question_type,
        options:
          questionForm.value.question_type === "multiple_choice"
            ? questionForm.value.options
            : null,
        correct_answer: questionForm.value.correct_answer,
        points: questionForm.value.points,
        order_index: editingQuestion.value
          ? editingQuestion.value.order_index
          : quizForm.value.questions.length,
      };

      let rows;
      if (editingQuestion.value) {
        rows = await supabaseRest(
          `quiz_questions?id=eq.${editingQuestion.value.id}`,
          {
            method: "PATCH",
            headers: ROWS_BACK,
            body: JSON.stringify(questionData),
          }
        );
      } else {
        rows = await supabaseRest("quiz_questions", {
          method: "POST",
          headers: ROWS_BACK,
          body: JSON.stringify(questionData),
        });
      }
      // The question's form stays open with what was typed.
      if (!changedARow(rows)) {
        quizNotice.value = editingQuestion.value
          ? nothingSaved("question")
          : "The question wasn't added. Try again.";
        return;
      }

      closeQuestionEditor();
      await fetchQuizQuestions(editingQuiz.value.id);
    } catch (err) {
      console.error("Error saving question:", err);
      quizNotice.value = "The question didn't save. Try again.";
    }
  }

  async function deleteQuestion(questionId) {
    quizNotice.value = "";
    try {
      const rows = await supabaseRest(`quiz_questions?id=eq.${questionId}`, {
        method: "DELETE",
        headers: ROWS_BACK,
      });
      await fetchQuizQuestions(editingQuiz.value.id);
      // After the list is fresh, so a failed reload's message isn't lost
      // under this one and this one isn't lost under it.
      if (!changedARow(rows) && !quizNotice.value)
        quizNotice.value = nothingDeleted("question");
    } catch (err) {
      console.error("Error deleting question:", err);
      quizNotice.value = "The question wasn't deleted. Try again.";
    }
  }

  return {
    // state
    quizzes,
    quizzesLoading,
    quizzesError,
    quizNotice,
    showQuizEditor,
    editingQuiz,
    quizForm,
    showQuestionEditor,
    editingQuestion,
    questionForm,
    // quiz editor
    fetchQuizzes,
    openQuizEditor,
    fetchQuizQuestions,
    closeQuizEditor,
    saveQuiz,
    deleteQuiz,
    // question editor
    openQuestionEditor,
    closeQuestionEditor,
    saveQuestion,
    deleteQuestion,
  };
}
