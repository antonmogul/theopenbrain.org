/**
 * Quiz statistics shared by the creator and student dashboards.
 */

// submit_quiz matches choices by exact text. Share the transmitted values
// with the editor, including the capitalisation of true/false answers.
export const BOOLEAN_OPTIONS = ["True", "False"];
export function booleanAnswer(value) {
  return (
    BOOLEAN_OPTIONS.find(
      (option) => option.toLowerCase() === String(value).trim().toLowerCase()
    ) ?? ""
  );
}

export function hasQuizAnswer(value) {
  return typeof value === "string" && value.trim().length > 0;
}

const QUESTION_TYPE_LABELS = {
  multiple_choice: "Multiple choice",
  true_false: "True / false",
  short_answer: "Short answer",
};

/** "multiple_choice" → "Multiple choice"; unknown types are de-snaked. */
export function questionTypeLabel(type) {
  if (!type) return "Question";
  const key = String(type).toLowerCase();
  if (QUESTION_TYPE_LABELS[key]) return QUESTION_TYPE_LABELS[key];
  const words = key.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * A percentage only means something once someone has taken the quiz: with no
 * attempts, "0%" reads as a failing quiz, so show a dash instead.
 */
export function attemptPercent(value, attempts) {
  if (!attempts || value == null) return "—";
  return `${Math.round(Number(value) || 0)}%`;
}

/** Current attempts are out of 100. Older quizzes used different point totals.
 * Keep the unrounded percentage for comparisons against the pass mark. */
export function scorePercentage({ score, total_points: total = 100 }) {
  if (score == null || !(total > 0)) return null;
  const value = (score / total) * 100;
  return Number.isFinite(value) ? value : null;
}

export function bestPercentage(attempts = []) {
  return attempts.reduce((best, attempt) => {
    const score = scorePercentage(attempt);
    return score != null && (best == null || score > best) ? score : best;
  }, null);
}

/** Preserve the recorded outcome if an author changes the pass mark later. */
export function passedAttempt(attempt, passMark) {
  if (typeof attempt.passed === "boolean") return attempt.passed;
  const score = scorePercentage(attempt);
  return score == null ? null : score >= (passMark ?? 70);
}
