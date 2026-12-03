/*
 * Student/Quiz/QuizReview — every question of an attempt, graded.
 *
 * Presentational wrapper around QuizQuestion in its `showResult` state;
 * `answers` is keyed by question id, so a missing key renders as unanswered.
 * The questions are as they come back from a handed-in quiz: marked
 * `is_correct` by the database, with `correct_answer` unless the quiz keeps
 * its answers (`answersShown: false`).
 */
import { fn } from "storybook/test";
import QuizReview from "../QuizReview.vue";
import { quizQuestions } from "@/stories/openBrainFixtures";

const ANSWERS = { "question-1": "Rods and cones", "question-2": "False" };
// eslint-disable-next-line no-unused-vars
const withoutAnswer = ({ correct_answer, explanation, ...question }) =>
  question;

export default {
  title: "Student/Quiz/QuizReview",
  component: QuizReview,
  tags: ["autodocs"],
  argTypes: {
    questions: { control: "object" },
    answers: { control: "object", description: "Keyed by question id." },
    answersShown: {
      control: "boolean",
      description:
        "False for a quiz that doesn't reveal its answers: a note says so.",
    },
    onExit: { description: "Back to the dashboard." },
    onRetry: { description: "Start another attempt." },
  },
  args: {
    questions: quizQuestions,
    answers: ANSWERS,
    onExit: fn(),
    onRetry: fn(),
  },
  render: (args) => ({
    components: { QuizReview },
    setup: () => ({ args }),
    template: `<div style="max-width:800px;"><QuizReview v-bind="args" /></div>`,
  }),
};

/** One right, one wrong. */
export const Default = {};

export const AllCorrect = {
  args: { answers: { "question-1": "Rods and cones", "question-2": "True" } },
};

/** Timed out before answering: correct options shown, nothing marked wrong. */
export const Unanswered = { args: { answers: {} } };

/**
 * A quiz set not to show its answers: the questions carry no
 * `correct_answer`, so only the reader's own picks are marked.
 */
export const AnswersHidden = {
  args: {
    answersShown: false,
    questions: [
      { ...withoutAnswer(quizQuestions[0]), is_correct: true },
      { ...withoutAnswer(quizQuestions[1]), is_correct: false },
    ],
  },
};
