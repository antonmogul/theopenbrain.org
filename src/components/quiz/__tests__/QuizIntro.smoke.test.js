import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import QuizIntro from "@/components/quiz/QuizIntro.vue";

describe("QuizIntro (render smoke)", () => {
  const quiz = {
    title: "Chapter 1 Quiz",
    description: "Test your knowledge",
    quiz_questions: [{}, {}, {}],
    time_limit_minutes: 15,
    passing_score: 80,
  };

  it("keeps an empty quiz out of the attempt flow", () => {
    const wrapper = mount(QuizIntro, {
      props: { quiz: { ...quiz, quiz_questions: [] } },
    });
    expect(wrapper.text()).toContain("No questions are available yet");
    expect(wrapper.find('[data-testid="start-quiz"]').exists()).toBe(false);
    expect(wrapper.get("button").text()).toBe("Back to my dashboard");
  });
  it("renders title, description and meta", () => {
    const w = mount(QuizIntro, { props: { quiz } });
    expect(w.text()).toContain("Chapter 1 Quiz");
    expect(w.text()).toContain("Test your knowledge");
    expect(w.text()).toContain("3"); // question count
    expect(w.text()).toContain("80%");
  });

  it("emits start when Start quiz is clicked", async () => {
    const w = mount(QuizIntro, { props: { quiz } });
    await w.find('[data-testid="start-quiz"]').trigger("click");
    expect(w.emitted("start")).toBeTruthy();
  });

  it("emits exit when Cancel is clicked", async () => {
    const w = mount(QuizIntro, { props: { quiz } });
    const cancel = w.findAll("button").find((b) => b.text() === "Cancel");
    await cancel.trigger("click");
    expect(w.emitted("exit")).toBeTruthy();
  });

  // OPENBRAIN-73: a quiz that can be taken once.
  describe("a quiz that can be taken once", () => {
    const once = { ...quiz, allow_multiple_attempts: false };

    it("says so before the student starts", () => {
      const w = mount(QuizIntro, { props: { quiz: once } });
      expect(w.get('[data-testid="quiz-once"]').text()).toBe(
        "You can take this quiz once."
      );
      expect(w.find('[data-testid="start-quiz"]').exists()).toBe(true);
    });

    it("says nothing of the kind for an ordinary quiz", () => {
      const w = mount(QuizIntro, { props: { quiz } });
      expect(w.find('[data-testid="quiz-once"]').exists()).toBe(false);
      expect(w.find('[data-testid="quiz-taken"]').exists()).toBe(false);
    });

    it("shows the score that stands in place of Start once it has been taken", async () => {
      const w = mount(QuizIntro, {
        props: {
          quiz: once,
          taken: {
            score: 80,
            passed: true,
            completed_at: "2026-12-03T10:00:00Z",
          },
        },
      });
      const box = w.get('[data-testid="quiz-taken"]');
      expect(box.attributes("role")).toBe("status");
      expect(box.text()).toContain("You have already taken this quiz");
      expect(box.text()).toContain("Your score: 80%");
      expect(box.text()).toContain("passed");
      expect(box.text()).toContain("3 December 2026");
      expect(box.text()).toContain("It can be taken once");
      expect(w.find('[data-testid="start-quiz"]').exists()).toBe(false);
      await w.get('[data-testid="taken-back"]').trigger("click");
      expect(w.emitted("exit")).toBeTruthy();
    });

    it("says not passed, and copes with a score it could not read", () => {
      const failed = mount(QuizIntro, {
        props: { quiz: once, taken: { score: 40, passed: false } },
      });
      expect(failed.text()).toContain("Your score: 40%");
      expect(failed.text()).toContain("not passed");

      const unknown = mount(QuizIntro, { props: { quiz: once, taken: {} } });
      expect(unknown.text()).toContain("You have already taken this quiz");
      expect(unknown.text()).not.toContain("Your score");
      expect(unknown.find('[data-testid="start-quiz"]').exists()).toBe(false);
    });
  });
});
