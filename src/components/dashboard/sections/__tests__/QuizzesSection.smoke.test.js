import { describe, it, expect } from "vitest";
import { flushPromises } from "@vue/test-utils";
import { mountSection } from "@/test/mountSection";
import QuizzesSection from "@/components/dashboard/sections/QuizzesSection.vue";

const emptyQuizForm = {
  title: "",
  description: "",
  time_limit_minutes: 15,
  passing_score: 70,
  allow_multiple_attempts: true,
  show_correct_answers: true,
  questions: [],
};
const emptyQuestionForm = {
  question_text: "",
  question_type: "multiple_choice",
  options: ["", "", "", ""],
  correct_answer: "",
  points: 1,
};

describe("QuizzesSection (render smoke)", () => {
  const base = {
    quizzes: [],
    quizzesLoading: false,
    quizzesError: null,
    editingQuiz: null,
    editingQuestion: null,
    showQuizEditor: false,
    quizForm: emptyQuizForm,
    showQuestionEditor: false,
    questionForm: emptyQuestionForm,
  };

  it("flags an older lowercase true/false answer only in the creator's editor", () => {
    const question = {
      id: "legacy",
      question_type: "true_false",
      question_text: "Visible?",
      correct_answer: "false",
      points: 1,
    };
    const editor = (answer) =>
      mountSection(QuizzesSection, {
        ...base,
        showQuizEditor: true,
        editingQuiz: { id: "quiz1" },
        quizForm: {
          ...emptyQuizForm,
          questions: [{ ...question, correct_answer: answer }],
        },
      });
    expect(editor("false").get(".answer-warning").text()).toContain(
      "confirm True or False"
    );
    expect(editor("False").find(".answer-warning").exists()).toBe(false);
  });

  it("renders empty state with no quizzes and editor closed", () => {
    const w = mountSection(QuizzesSection, base);
    expect(w.exists()).toBe(true);
    expect(w.text()).toContain("No quizzes yet");
  });

  it("emits open-quiz from the New quiz button", async () => {
    const w = mountSection(QuizzesSection, {
      ...base,
      quizzes: [
        {
          id: "q1",
          title: "Quiz A",
          questionCount: 0,
          time_limit_minutes: 10,
          passing_score: 70,
          attemptCount: 0,
          avgScore: 0,
          passRate: 0,
        },
      ],
    });
    const btn = w.findAll("button").find((b) => b.text() === "New quiz");
    await btn.trigger("click");
    expect(w.emitted("open-quiz")).toBeTruthy();
  });

  it("renders the quiz editor panel when showQuizEditor is true", () => {
    const w = mountSection(QuizzesSection, { ...base, showQuizEditor: true });
    expect(w.text()).toContain("New quiz");
    expect(w.text()).toContain("Quiz title");
  });

  it("names the Visible to students tick box and keeps it out of a label in a label", () => {
    const w = mountSection(QuizzesSection, { ...base, showQuizEditor: true });
    const box = w.find(".quiz-visible input[type='checkbox']");
    expect(box.exists()).toBe(true);
    // Its name is the field's, whatever the state; the state describes it.
    const name = w.find(`#${box.attributes("aria-labelledby")}`);
    expect(name.text()).toBe("Visible to students");
    const state = w.find(`#${box.attributes("aria-describedby")}`);
    expect(state.text()).toBe("Hidden (draft)");
    // FormField is a <label>; a second one inside it is invalid and it
    // stretched the box across the column (OPENBRAIN-72, D6).
    expect(box.element.closest("label").parentElement.closest("label")).toBe(
      null
    );
  });

  it("renders a quiz card per quiz in the list", () => {
    const w = mountSection(QuizzesSection, {
      ...base,
      quizzes: [
        {
          id: "q1",
          title: "Quiz A",
          questionCount: 3,
          time_limit_minutes: 10,
          passing_score: 70,
          attemptCount: 5,
          avgScore: 80,
          passRate: 60,
        },
      ],
    });
    expect(w.text()).toContain("Quiz A");
    expect(w.text()).toContain("3 questions");
  });

  // OPENBRAIN-67
  const QUIZ = {
    id: "q1",
    title: "Quiz A",
    questionCount: 3,
    time_limit_minutes: null,
    passing_score: 70,
    attemptCount: 5,
    avgScore: 80,
    passRate: 60,
  };

  it("calls the page Quizzes, like the menu", () => {
    const w = mountSection(QuizzesSection, base);
    expect(w.get("h2").text()).toBe("Quizzes");
  });

  it("asks before deleting a quiz and says the results go too", async () => {
    const w = mountSection(QuizzesSection, { ...base, quizzes: [QUIZ] });
    await w
      .findAll("button")
      .find((b) => b.text() === "Delete")
      .trigger("click");
    expect(w.emitted("delete-quiz")).toBeUndefined();
    expect(w.text()).toContain("Delete this quiz?");
    expect(w.text()).toContain("every student's results");

    const dialog = w.get('[role="dialog"], [role="alertdialog"]');
    await dialog
      .findAll("button")
      .find((b) => b.text() === "Delete")
      .trigger("click");
    expect(w.emitted("delete-quiz")[0]).toEqual(["q1"]);
  });

  it("leaves the quiz alone when the question is cancelled", async () => {
    const w = mountSection(QuizzesSection, { ...base, quizzes: [QUIZ] });
    await w
      .findAll("button")
      .find((b) => b.text() === "Delete")
      .trigger("click");
    await w
      .findAll("button")
      .find((b) => b.text() === "Cancel")
      .trigger("click");
    expect(w.emitted("delete-quiz")).toBeUndefined();
    expect(w.text()).not.toContain("Delete this quiz?");
  });

  it("shows a failed save in plain words and no empty time limit", () => {
    const w = mountSection(QuizzesSection, {
      ...base,
      quizzes: [QUIZ],
      notice: "The quiz didn't save. Try again.",
    });
    expect(w.get('[role="alert"]').text()).toBe(
      "The quiz didn't save. Try again."
    );
    expect(w.text()).not.toMatch(/questions\s*min/);
  });

  // With the editor open the notice is by the Save button, once, not at the
  // top of the page where a long form scrolls it away (OPENBRAIN-71, D6).
  it("shows a notice once, beside the editor's Save button", () => {
    const w = mountSection(QuizzesSection, {
      ...base,
      quizzes: [QUIZ],
      editingQuiz: QUIZ,
      showQuizEditor: true,
      notice: "Nothing was saved: this quiz no longer exists.",
    });
    const alerts = w.findAll('[role="alert"]');
    expect(alerts).toHaveLength(1);
    expect(alerts[0].text()).toContain("Nothing was saved");
    const next = alerts[0].element.nextElementSibling;
    expect(next.className).toContain("form-actions");
    expect(next.textContent).toContain("Save changes");
  });

  it("brings a notice into view when one appears", async () => {
    const w = mountSection(QuizzesSection, {
      ...base,
      quizzes: [QUIZ],
      editingQuiz: QUIZ,
      showQuizEditor: true,
    });
    const seen = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (options) {
      seen.push([this.textContent.trim(), options]);
    };
    try {
      await w.setProps({ notice: "The question wasn't deleted." });
      await flushPromises();
    } finally {
      Element.prototype.scrollIntoView = original;
    }
    expect(seen).toEqual([
      ["The question wasn't deleted.", { block: "nearest" }],
    ]);
  });
});
