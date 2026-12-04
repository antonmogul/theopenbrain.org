import { ref } from "vue";
import { authedRequest as supabaseRest } from "@/services/api/client";
import { couldntLoad } from "@/composables/withAsyncState";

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
    return await request("rpc/delete_quiz", {
      method: "POST",
      body: JSON.stringify({ p_quiz_id: quizId }),
    });
  } catch (err) {
    if (err?.status !== 404) throw err;
  }
  await request(`quizzes?id=eq.${quizId}`, { method: "DELETE" });
  return {};
}

/**
 * Change or delete rows and say whether any row was touched (OPENBRAIN-72).
 * PostgREST answers 2xx when the filter matches nothing, and row-level
 * security makes "not yours" look the same as "nothing matched", so a save
 * that changed no row used to look like a save. Asking for the rows back
 * (ids only) tells them apart: an empty list is a save that didn't happen.
 */
export async function writeRows(endpoint, options, request = supabaseRest) {
  const rows = await request(`${endpoint}&select=id`, {
    ...options,
    headers: { ...options.headers, Prefer: "return=representation" },
  });
  if (Array.isArray(rows) && rows.length === 0) {
    const err = new Error(`No row changed: ${options.method} ${endpoint}`);
    err.nothingChanged = true;
    throw err;
  }
  return rows;
}

/** Why a save or delete of `thing` didn't happen, in plain words. */
function whyNot(err, thing, verb) {
  if (err?.status === 403) {
    return `You don't have permission to change this ${thing}.`;
  }
  if (err?.nothingChanged) {
    return `The ${thing} wasn't ${verb}: it has been deleted, or you don't have permission to change it. Reload the page to check.`;
  }
  return verb === "deleted"
    ? `The ${thing} wasn't deleted. Try again.`
    : `The ${thing} didn't save. Try again.`;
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

      if (editingQuiz.value) {
        await writeRows(`quizzes?id=eq.${editingQuiz.value.id}`, {
          method: "PATCH",
          body: JSON.stringify(quizData),
        });
      } else {
        quizData.created_by = profile.value?.id;
        await supabaseRest("quizzes", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(quizData),
        });
      }

      closeQuizEditor();
      await fetchQuizzes();
    } catch (err) {
      console.error("Error saving quiz:", err);
      quizNotice.value = whyNot(err, "quiz", "saved");
    }
  }

  // The section asks first (ConfirmDialog); this only deletes. One request,
  // so a quiz is deleted whole or not at all (D5): no more "quiz with no
  // questions" when a step in the middle failed.
  async function deleteQuiz(quizId) {
    quizNotice.value = "";
    try {
      await deleteQuizWhole(quizId);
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

      if (editingQuestion.value) {
        await writeRows(`quiz_questions?id=eq.${editingQuestion.value.id}`, {
          method: "PATCH",
          body: JSON.stringify(questionData),
        });
      } else {
        await supabaseRest("quiz_questions", {
          method: "POST",
          body: JSON.stringify(questionData),
        });
      }

      closeQuestionEditor();
      await fetchQuizQuestions(editingQuiz.value.id);
    } catch (err) {
      console.error("Error saving question:", err);
      quizNotice.value = whyNot(err, "question", "saved");
    }
  }

  async function deleteQuestion(questionId) {
    quizNotice.value = "";
    try {
      await writeRows(`quiz_questions?id=eq.${questionId}`, {
        method: "DELETE",
      });
      await fetchQuizQuestions(editingQuiz.value.id);
    } catch (err) {
      console.error("Error deleting question:", err);
      quizNotice.value = whyNot(err, "question", "deleted");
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
