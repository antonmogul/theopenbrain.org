import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import QuizReview from "@/components/quiz/QuizReview.vue";

describe("QuizReview (render smoke)", () => {
  const questions = [
    {
      id: "q1",
      question_text: "Q1?",
      question_type: "multiple_choice",
      options: ["a", "b"],
      correct_answer: "a",
    },
    {
      id: "q2",
      question_text: "Q2?",
      question_type: "true_false",
      correct_answer: "true",
    },
  ];
  const answers = { q1: "a", q2: "false" };

  it("renders a question per item and the header", () => {
    const w = mount(QuizReview, { props: { questions, answers } });
    expect(w.text()).toContain("Review your answers");
    expect(w.findAllComponents({ name: "QuizQuestion" })).toHaveLength(2);
  });

  it("says so when the quiz does not show its answers", () => {
    const shown = mount(QuizReview, { props: { questions, answers } });
    expect(shown.find('[data-testid="answers-hidden"]').exists()).toBe(false);
    const hidden = mount(QuizReview, {
      props: { questions, answers, answersShown: false },
    });
    expect(hidden.get('[data-testid="answers-hidden"]').text()).toContain(
      "doesn't show the correct answers"
    );
  });

  it("emits retry and exit from the action buttons", async () => {
    const w = mount(QuizReview, { props: { questions, answers } });
    const retry = w.findAll("button").find((b) => b.text() === "Try again");
    await retry.trigger("click");
    expect(w.emitted("retry")).toBeTruthy();

    const cont = w
      .findAll("button")
      .find((b) => b.text() === "Back to my dashboard");
    await cont.trigger("click");
    expect(w.emitted("exit")).toBeTruthy();
  });
});
