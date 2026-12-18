import { fn } from "storybook/test";
import QuizCard from "../QuizCard.vue";
import { quizFixture } from "@/stories/openBrainFixtures";

export default {
  title: "Student/Quiz/QuizCard",
  component: QuizCard,
  tags: ["autodocs"],
  argTypes: {
    quiz: {
      control: "object",
      description:
        "Quiz row with its `quiz_questions`; `passing_score` defaults to 70.",
    },
    showStartButton: { control: "boolean" },
    onStart: { description: "Emitted with the quiz id." },
  },
  args: {
    quiz: { ...quizFixture, bestScore: 86 },
    showStartButton: true,
    onStart: fn(),
  },
  render: (args) => ({
    components: { QuizCard },
    setup: () => ({ args }),
    template: `<div style="max-width:520px;"><QuizCard v-bind="args" /></div>`,
  }),
};

/** Best attempt (86%) clears the 70% pass mark. */
export const Default = {};

/** A best attempt below the pass mark remains visible. */
export const FailedBestScore = {
  args: { quiz: { ...quizFixture, bestScore: 52 } },
};

/** No completed attempts yet — the score chip is absent. */
export const NoAttempts = {
  args: { quiz: { ...quizFixture, bestScore: null } },
};

/** No time limit — the clock meta item disappears. */
export const Untimed = {
  args: { quiz: { ...quizFixture, time_limit_minutes: null } },
};

/** Embedded in a list that owns its own call to action. */
export const WithoutStartButton = { args: { showStartButton: false } };

export const SingleAttempt = {
  args: {
    quiz: { ...quizFixture, bestScore: 86, allow_multiple_attempts: false },
  },
};
