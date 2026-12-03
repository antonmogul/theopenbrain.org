/*
 * The quiz functions of OPENBRAIN-70 for the Storybook API double.
 *
 * The app no longer reads quiz_questions: it asks get_quiz for a quiz without
 * its answers, quiz_question_counts for the "8 questions" on a card, and
 * hands the answers to submit_quiz, which grades them. A story spreads
 * `quizFunctions(quiz)` into `parameters.api`, with the quiz written as the
 * database holds it (each question with its `correct_answer`); this file
 * behaves as the migration does, so the answers only reach a story's page in
 * the result.
 */
const idsIn = (endpoint, name) =>
  new URLSearchParams(endpoint.split("?")[1] || "").get(name) || "";

const sameAnswer = (question, given) =>
  typeof given === "string" &&
  (question.question_type === "short_answer"
    ? given.trim().toLowerCase() ===
      String(question.correct_answer).trim().toLowerCase()
    : given === question.correct_answer);

/** @param {...object} quizzes quizzes with their answers, as stored */
export function quizFunctions(...quizzes) {
  const byId = new Map(quizzes.map((quiz) => [quiz.id, quiz]));
  return {
    "rpc/get_quiz": (endpoint) => {
      const quiz = byId.get(idsIn(endpoint, "p_quiz_id"));
      if (!quiz) return null;
      return {
        ...quiz,
        quiz_questions: (quiz.quiz_questions || []).map(
          // eslint-disable-next-line no-unused-vars
          ({ correct_answer, answer_keywords, ...question }) => question
        ),
      };
    },
    "rpc/quiz_question_counts": (endpoint) => {
      const asked = idsIn(endpoint, "p_quiz_ids")
        .replace(/[{}]/g, "")
        .split(",");
      return quizzes
        .filter((quiz) => asked.includes(quiz.id))
        .map((quiz) => ({
          quiz_id: quiz.id,
          question_count:
            quiz.question_count ?? (quiz.quiz_questions || []).length,
        }));
    },
    "rpc/submit_quiz": (_endpoint, options) => {
      const sent = JSON.parse(options?.body || "{}");
      const quiz = byId.get(sent.p_quiz_id);
      if (!quiz) throw new Error("quiz_not_available");
      const questions = quiz.quiz_questions || [];
      const shown = quiz.show_correct_answers !== false;
      const feedback = questions.map((question) => {
        const is_correct = sameAnswer(question, sent.p_answers?.[question.id]);
        return shown
          ? {
              question_id: question.id,
              is_correct,
              correct_answer: question.correct_answer,
            }
          : { question_id: question.id, is_correct };
      });
      const correct = feedback.filter((f) => f.is_correct).length;
      const score = questions.length
        ? Math.round((correct * 100) / questions.length)
        : 0;
      const passing = quiz.passing_score || 70;
      return {
        attempt_id: "storybook-attempt",
        score,
        passed: score >= passing,
        correct_count: correct,
        total: questions.length,
        passing_score: passing,
        time_taken_seconds: 95,
        answers_shown: shown,
        feedback,
      };
    },
  };
}
