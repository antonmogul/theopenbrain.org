/*
 * Quizzes as a reader takes them (OPENBRAIN-70).
 *
 * The answers stay on the server. 20261203700000_quiz_answers_server_side.sql
 * closes the quiz_questions table to readers and adds three functions:
 *
 *   get_quiz(p_quiz_id)              a visible quiz and its questions, with no
 *                                    correct_answer in them (GET)
 *   quiz_question_counts(p_quiz_ids) the "8 questions" on a quiz card (GET)
 *   submit_quiz(p_quiz_id, p_answers, p_started_at)
 *                                    grades, stores the attempt for the
 *                                    signed-in reader and returns the score
 *                                    with right/wrong per question. A quiz
 *                                    set to one attempt refuses a second
 *                                    with `quiz_already_taken`
 *                                    (20261204220200, OPENBRAIN-73)
 *
 * Readers have no other way in: the table is closed to them, so a failed
 * call is a failure, never a reason to read the table instead. The creator
 * and professor dashboards read and write the tables directly, under their
 * own policies.
 */
import { authedRequest, get } from "./client";
import { scorePercentage } from "@/utils/quizLabels";

const uuidList = (ids) => encodeURIComponent(`{${ids.join(",")}}`);

/**
 * A quiz a reader may take, with its questions and without their answers.
 * @returns {Promise<object|null>} null when there is no such quiz or it is
 *   hidden.
 */
export async function loadQuizForReader(quizId, request = authedRequest) {
  const quiz = await request(`rpc/get_quiz?p_quiz_id=${quizId}`);
  return quiz?.id ? quiz : null;
}

/**
 * How many questions each quiz has: { [quizId]: count }. A quiz the reader
 * may not see is left out.
 */
export async function fetchQuestionCounts(quizIds, request = get) {
  const ids = [...new Set((quizIds || []).filter(Boolean))];
  if (!ids.length) return {};
  const rows = await request(
    `rpc/quiz_question_counts?p_quiz_ids=${uuidList(ids)}`
  );
  return Object.fromEntries(
    (Array.isArray(rows) ? rows : []).map((row) => [
      row.quiz_id,
      Number(row.question_count) || 0,
    ])
  );
}

/**
 * Quiz rows with their question count, in the shape the cards already read:
 * `quiz_questions: [{ count }]` and `question_count`. A count that could not
 * be fetched is 0 rather than a lost list.
 */
export async function withQuestionCounts(quizRows, request = get) {
  const rows = Array.isArray(quizRows) ? quizRows : [];
  const counts = await fetchQuestionCounts(
    rows.map((row) => row.id),
    request
  ).catch(() => ({}));
  return rows.map((row) => ({
    ...row,
    quiz_questions: [{ count: counts[row.id] || 0 }],
    question_count: counts[row.id] || 0,
  }));
}

/**
 * Hand a quiz in to be graded on the server.
 * @param {string} quizId
 * @param {Record<string, string>} answers question id → the reader's answer
 * @param {Date|null} startedAt when the reader started, for the time taken
 * @returns {Promise<object>} the result: score, passed, and right or wrong
 *   per question in `feedback`
 */
export async function submitQuizAnswers(
  quizId,
  answers,
  startedAt = null,
  request = authedRequest
) {
  const result = await request("rpc/submit_quiz", {
    method: "POST",
    body: JSON.stringify({
      p_quiz_id: quizId,
      p_answers: answers || {},
      p_started_at: startedAt ? new Date(startedAt).toISOString() : null,
    }),
  });
  if (!result || typeof result.score !== "number") {
    throw new Error("The quiz result came back empty");
  }
  return result;
}

/** Can this quiz be taken once only? Null and true mean "as often as you like". */
export const singleAttempt = (quiz) => quiz?.allow_multiple_attempts === false;

/** Did submit_quiz refuse because the reader has already taken the quiz? */
export function isAlreadyTaken(err) {
  return /quiz_already_taken/.test(
    `${err?.response ?? ""} ${err?.message ?? ""}`
  );
}

/**
 * The reader's latest completed attempt at a quiz, or null. A reader may
 * read their own attempts (never anyone else's), so this is one GET.
 * @returns {Promise<{score: number|null, passed: boolean, completed_at: string|null}|null>}
 */
export async function fetchEarlierResult(
  quizId,
  userId,
  request = authedRequest
) {
  if (!quizId || !userId) return null;
  const rows = await request(
    `quiz_attempts?quiz_id=eq.${quizId}&student_id=eq.${userId}&status=eq.completed&select=score,total_points,passed,completed_at&order=completed_at.desc&limit=1`
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  return row
    ? {
        score: scorePercentage(row),
        passed: row.passed === true,
        completed_at: row.completed_at || null,
      }
    : null;
}

/**
 * The questions as the review screen shows them: each with `is_correct`, and
 * `correct_answer` when the quiz reveals its answers.
 */
export function questionsWithFeedback(questions, feedback) {
  const byId = new Map(
    (Array.isArray(feedback) ? feedback : []).map((f) => [f.question_id, f])
  );
  return (questions || []).map((question) => {
    const f = byId.get(question.id);
    if (!f) return question;
    const marked = { ...question, is_correct: f.is_correct === true };
    if (typeof f.correct_answer === "string")
      marked.correct_answer = f.correct_answer;
    return marked;
  });
}
