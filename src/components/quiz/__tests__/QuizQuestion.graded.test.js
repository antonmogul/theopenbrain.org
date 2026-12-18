// OPENBRAIN-70: a question reaches the page without its answer. After the
// quiz is handed in it carries `is_correct`, and `correct_answer` only when
// the quiz reveals its answers.
import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import QuizQuestion from "@/components/quiz/QuizQuestion.vue";

const CHOICE = {
  id: "q1",
  question_text: "Rods or cones in the fovea?",
  question_type: "multiple_choice",
  options: ["Rods", "Cones"],
};
const SHORT = {
  id: "q2",
  question_text: "Name the rod pigment.",
  question_type: "short_answer",
};

const graded = (question, selectedAnswer) =>
  mount(QuizQuestion, {
    props: { question, selectedAnswer, showResult: true },
  });
const option = (wrapper, index) =>
  wrapper.get(`[data-testid="option-${index}"]`);

describe("QuizQuestion, graded by the database", () => {
  it("shows nothing as right or wrong while the quiz is being taken", () => {
    const wrapper = mount(QuizQuestion, {
      props: { question: CHOICE, selectedAnswer: "Rods" },
    });
    expect(option(wrapper, 0).attributes("aria-pressed")).toBe("true");
    expect(option(wrapper, 1).attributes("aria-pressed")).toBe("false");
    expect(wrapper.html()).not.toContain("answer-correct");
    expect(wrapper.html()).not.toContain("answer-incorrect");
  });

  it("marks a wrong pick and the revealed answer", () => {
    const wrapper = graded(
      { ...CHOICE, is_correct: false, correct_answer: "Cones" },
      "Rods"
    );
    expect(option(wrapper, 0).html()).toContain("answer-incorrect");
    expect(option(wrapper, 0).attributes("data-result")).toBe("wrong");
    expect(option(wrapper, 1).html()).toContain("answer-correct");
    expect(option(wrapper, 1).attributes("data-result")).toBe("correct");
  });

  it("marks only the reader's pick when the quiz keeps its answers", () => {
    const wrong = graded({ ...CHOICE, is_correct: false }, "Rods");
    expect(option(wrong, 0).html()).toContain("answer-incorrect");
    expect(wrong.html()).not.toContain("answer-correct");

    const right = graded({ ...CHOICE, is_correct: true }, "Cones");
    expect(option(right, 1).html()).toContain("answer-correct");
    expect(right.html()).not.toContain("answer-incorrect");
  });

  it("marks nothing on an unanswered question whose answer is kept", () => {
    const wrapper = graded({ ...CHOICE, is_correct: false }, null);
    expect(wrapper.html()).not.toContain("answer-correct");
    expect(wrapper.html()).not.toContain("answer-incorrect");
  });

  it("takes the database's word for a short answer", () => {
    // The database ignores case and outer spaces; the page doesn't re-grade.
    const right = graded(
      { ...SHORT, is_correct: true, correct_answer: "Rhodopsin" },
      " rhodopsin"
    );
    const input = right.get('[data-testid="short-answer-input"]');
    expect(input.classes()).toContain("correct");
    expect(right.find(".correct-answer-hint").exists()).toBe(false);

    const wrong = graded(
      { ...SHORT, is_correct: false, correct_answer: "Rhodopsin" },
      "Melanopsin"
    );
    expect(wrong.get('[data-testid="short-answer-input"]').classes()).toContain(
      "incorrect"
    );
    expect(wrong.get(".correct-answer-hint").text()).toContain("Rhodopsin");
  });

  it("shows no answer line, and does not throw, when a short answer is kept", () => {
    const wrapper = graded({ ...SHORT, is_correct: false }, "Melanopsin");
    expect(
      wrapper.get('[data-testid="short-answer-input"]').classes()
    ).toContain("incorrect");
    expect(wrapper.find(".correct-answer-hint").exists()).toBe(false);
    // Unanswered, nothing to compare with: still renders.
    expect(graded(SHORT, null).find(".correct-answer-hint").exists()).toBe(
      false
    );
  });

  // What a dashboard preview or a story hands it: the stored row, unmarked.
  it("grades a question that carries its answer and no mark", () => {
    const wrapper = graded({ ...CHOICE, correct_answer: "Cones" }, "Rods");
    expect(option(wrapper, 0).html()).toContain("answer-incorrect");
    expect(option(wrapper, 1).html()).toContain("answer-correct");
  });
});
