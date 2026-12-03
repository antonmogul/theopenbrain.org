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
 *                                    with right/wrong per question
 *
 * Merging deploys this file; the migration only reaches the database with
 * `supabase db push`, AFTER the deploy. In between the functions do not exist
 * and PostgREST answers 404 (PGRST202). Only then does each call here fall
 * back to what the page did before: reading the tables and grading in the
 * browser. Any other failure is a failure, never a reason to fall back: once
 * the migration is in, the old path can no longer read a question.
 *
 * DELETE the fallbacks (everything marked "before the push") once the
 * migration is live in production.
 */
import { authedRequest, get } from "./client";

/** A call to a database function that is not there (yet). */
export function isMissingFunction(error) {
  return error?.status === 404;
}

const uuidList = (ids) => encodeURIComponent(`{${ids.join(",")}}`);

/**
 * A quiz a reader may take, with its questions.
 * @returns {Promise<{ quiz: object|null, serverGraded: boolean }>} `quiz` is
 *   null when there is no such quiz or it is hidden. `serverGraded` says the
 *   questions came without their answers and the quiz is handed in with
 *   submitQuizAnswers.
 */
export async function loadQuizForReader(quizId, request = authedRequest) {
  try {
    const quiz = await request(`rpc/get_quiz?p_quiz_id=${quizId}`);
    return { quiz: quiz?.id ? quiz : null, serverGraded: true };
  } catch (error) {
    if (!isMissingFunction(error)) throw error;
  }
  // Before the push. Students only open quizzes made visible to them.
  const rows = await request(
    `quizzes?id=eq.${quizId}&is_published=eq.true&select=*,quiz_questions(*)`
  );
  return { quiz: rows?.[0] || null, serverGraded: false };
}

/**
 * How many questions each quiz has: { [quizId]: count }. A quiz the reader
 * may not see is left out.
 */
export async function fetchQuestionCounts(quizIds, request = get) {
  const ids = [...new Set((quizIds || []).filter(Boolean))];
  if (!ids.length) return {};
  try {
    const rows = await request(
      `rpc/quiz_question_counts?p_quiz_ids=${uuidList(ids)}`
    );
    return Object.fromEntries(
      (Array.isArray(rows) ? rows : []).map((row) => [
        row.quiz_id,
        Number(row.question_count) || 0,
      ])
    );
  } catch (error) {
    if (!isMissingFunction(error)) throw error;
  }
  // Before the push: count the rows through the table.
  const rows = await request(
    `quizzes?id=in.(${ids.join(",")})&select=id,quiz_questions(count)`
  );
  return Object.fromEntries(
    (Array.isArray(rows) ? rows : []).map((row) => [
      row.id,
      Number(row.quiz_questions?.[0]?.count) || 0,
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
 * @returns {Promise<object|null>} the result, or null when the database has
 *   no submit_quiz yet (before the push): the caller then grades as before.
 */
export async function submitQuizAnswers(
  quizId,
  answers,
  startedAt = null,
  request = authedRequest
) {
  try {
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
  } catch (error) {
    if (isMissingFunction(error)) return null;
    throw error;
  }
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
