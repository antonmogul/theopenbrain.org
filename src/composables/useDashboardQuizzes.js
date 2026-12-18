import { ref, watch } from "vue";
import { readDashboardRows } from "./dashboardReadRows";
import {
  booleanAnswer,
  scorePercentage,
  passedAttempt,
} from "@/utils/quizLabels";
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

// Every visible option must have a distinct answer value. Ignore unused
// slots, and validate the selected text again after the author edits it.
function questionIssue(form, options, answer) {
  if (!form.question_text?.trim()) return "Enter a question.";
  if (form.question_type === "multiple_choice") {
    if (options.length < 2) return "Enter at least two options.";
    if (new Set(options).size !== options.length)
      return "Give each option different text.";
    if (!options.includes(answer)) return "Choose the correct option.";
  } else if (form.question_type === "true_false") {
    if (!answer) return "Choose True or False.";
  } else if (!answer) return "Enter the expected answer.";
  if (!Number.isInteger(form.points) || form.points < 1)
    return "Enter a whole number of points, at least 1.";
  return "";
}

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
  const quizSaving = ref(false);
  const questionSaving = ref(false);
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
  // A validation message describes the last draft. Editing it clears only
  // this message, leaving a failed request visible until the next save.
  let validationMessage = "";
  watch(
    questionForm,
    () => {
      if (validationMessage && quizNotice.value === validationMessage)
        quizNotice.value = "";
      validationMessage = "";
    },
    { deep: true, flush: "sync" }
  );

  // Aggregate with two paged reads. Question counts are embedded without
  // downloading questions. An unfinished attempt has no grade or pass mark.
  let requestId = 0;
  async function fetchQuizzes() {
    const current = ++requestId;
    const isCurrent = () => requestId === current;
    quizzesLoading.value = true;
    quizzesError.value = null;
    try {
      const data = await readDashboardRows(
        "quizzes?select=*,modules(title),quiz_questions(count)&order=created_at.desc,id.desc",
        isCurrent
      );
      if (!isCurrent()) return;
      const byQuiz = new Map(data.map((quiz) => [quiz.id, []]));
      if (data.length) {
        const rows = await readDashboardRows(
          "quiz_attempts?select=id,quiz_id,score,total_points,status,passed&order=id.asc",
          isCurrent
        );
        if (!isCurrent()) return;
        for (const row of rows) byQuiz.get(row.quiz_id)?.push(row);
      }

      quizzes.value = data.map(({ quiz_questions, ...quiz }) => {
        const attempts = byQuiz.get(quiz.id);
        const completed = attempts.filter((a) => a.status === "completed");
        const scores = completed.map(scorePercentage).filter((v) => v != null);
        const outcomes = completed
          .map((a) => passedAttempt(a, quiz.passing_score))
          .filter((v) => v != null);
        return {
          ...quiz,
          questionCount: quiz_questions?.[0]?.count ?? 0,
          attemptCount: attempts.length,
          avgScore: scores.length
            ? Math.round(
                scores.reduce((sum, score) => sum + score, 0) / scores.length
              )
            : null,
          passRate: outcomes.length
            ? Math.round(
                (outcomes.filter(Boolean).length / outcomes.length) * 100
              )
            : null,
        };
      });
    } catch (err) {
      if (!isCurrent()) return;
      console.error("Error fetching quizzes:", err);
      quizzesError.value = couldntLoad("the quizzes");
    } finally {
      if (isCurrent()) quizzesLoading.value = false;
    }
  }

  function openQuizEditor(quiz = null) {
    closeQuestionEditor();
    quizNotice.value = "";
    if (quiz) {
      editingQuiz.value = quiz;
      quizForm.value = {
        title: quiz.title,
        description: quiz.description || "",
        module_id: quiz.module_id,
        section_id: quiz.section_id,
        time_limit_minutes: quiz.time_limit_minutes ?? null,
        passing_score: quiz.passing_score ?? 70,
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

  let questionRequest = 0;
  async function fetchQuizQuestions(quizId) {
    const current = ++questionRequest;
    const isCurrent = () =>
      current === questionRequest && editingQuiz.value?.id === quizId;
    try {
      const questions = await supabaseRest(
        `quiz_questions?quiz_id=eq.${quizId}&select=*&order=order_index.asc`
      );
      if (!isCurrent()) return;
      quizForm.value.questions = questions;
      const listed = quizzes.value.find((quiz) => quiz.id === quizId);
      if (listed) listed.questionCount = questions.length;
    } catch (err) {
      if (!isCurrent()) return;
      // An empty list here would read as "this quiz has no questions".
      console.error("Error fetching quiz questions:", err);
      quizNotice.value = couldntLoad("this quiz's questions");
    }
  }

  function closeQuizEditor() {
    closeQuestionEditor();
    showQuizEditor.value = false;
    editingQuiz.value = null;
  }

  async function saveQuiz() {
    if (quizSaving.value) return;
    quizSaving.value = true;
    const creating = !editingQuiz.value;
    const form = quizForm.value;
    quizNotice.value = "";
    try {
      const quizData = {
        title: quizForm.value.title,
        description: quizForm.value.description,
        module_id: quizForm.value.module_id,
        section_id: quizForm.value.section_id,
        time_limit_minutes: quizForm.value.time_limit_minutes || null,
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

      if (showQuizEditor.value && form === quizForm.value) {
        if (creating && rows[0].id) {
          // Let authors add the first question without finding and reopening
          // their quiz. The new row already exists if they cancel this step.
          editingQuiz.value = rows[0];
          openQuestionEditor();
        } else {
          closeQuizEditor();
        }
      }
      await fetchQuizzes();
    } catch (err) {
      console.error("Error saving quiz:", err);
      quizNotice.value = "The quiz didn't save. Try again.";
    } finally {
      quizSaving.value = false;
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
    quizNotice.value = "";
    if (question) {
      editingQuestion.value = question;
      questionForm.value = {
        question_text: question.question_text,
        question_type: question.question_type,
        options: Array.isArray(question.options)
          ? [...question.options]
          : ["", "", "", ""],
        correct_answer:
          question.question_type === "true_false"
            ? booleanAnswer(question.correct_answer)
            : question.correct_answer || "",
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
    if (showQuestionEditor.value) quizNotice.value = "";
    showQuestionEditor.value = false;
    editingQuestion.value = null;
  }

  async function saveQuestion() {
    if (!editingQuiz.value || questionSaving.value) return;
    const quizId = editingQuiz.value.id;
    const form = questionForm.value;
    const options =
      form.question_type === "multiple_choice"
        ? form.options.map((text) => text.trim()).filter(Boolean)
        : null;
    const answer =
      form.question_type === "true_false"
        ? booleanAnswer(form.correct_answer)
        : form.correct_answer.trim();
    validationMessage = questionIssue(form, options, answer);
    quizNotice.value = validationMessage;
    if (quizNotice.value) return;
    questionSaving.value = true;
    try {
      const questionData = {
        quiz_id: quizId,
        question_text: form.question_text.trim(),
        question_type: form.question_type,
        options,
        correct_answer: answer,
        points: form.points,
        // Deleting an earlier question leaves a gap in the stored order.
        order_index:
          editingQuestion.value?.order_index ??
          quizForm.value.questions.reduce(
            (next, q) => Math.max(next, (q.order_index ?? -1) + 1),
            0
          ),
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
      if (editingQuiz.value?.id !== quizId || questionForm.value !== form)
        return;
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
      if (questionForm.value === form)
        quizNotice.value = "The question didn't save. Try again.";
    } finally {
      questionSaving.value = false;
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
    quizSaving,
    questionSaving,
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
