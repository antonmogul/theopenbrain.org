import { describe, it, expect, beforeEach, vi } from "vitest";
import { ref } from "vue";

vi.mock("@/services/api/client", () => ({ authedRequest: vi.fn() }));
import { authedRequest } from "@/services/api/client";
import { useDashboardQuizzes } from "@/composables/useDashboardQuizzes";

describe("useDashboardQuizzes", () => {
  let profile;
  beforeEach(() => {
    vi.clearAllMocks();
    profile = ref({ id: "creator-1" });
  });

  it("openQuizEditor(null) resets form and opens editor", () => {
    const { openQuizEditor, showQuizEditor, editingQuiz, quizForm } =
      useDashboardQuizzes(profile);
    openQuizEditor(null);
    expect(showQuizEditor.value).toBe(true);
    expect(editingQuiz.value).toBe(null);
    expect(quizForm.value.title).toBe("");
    expect(quizForm.value.passing_score).toBe(70);
  });

  it("saveQuiz POSTs with created_by when creating new", async () => {
    authedRequest.mockResolvedValue([]);
    const { quizForm, saveQuiz } = useDashboardQuizzes(profile);
    quizForm.value.title = "Quiz A";
    await saveQuiz();
    const postCall = authedRequest.mock.calls.find((c) => c[0] === "quizzes");
    expect(postCall).toBeTruthy();
    const body = JSON.parse(postCall[1].body);
    expect(body.created_by).toBe("creator-1");
    expect(body.title).toBe("Quiz A");
  });

  it("saveQuestion is a no-op when no quiz is being edited", async () => {
    const { saveQuestion } = useDashboardQuizzes(profile);
    await saveQuestion();
    expect(authedRequest).not.toHaveBeenCalled();
  });

  it("deleteQuiz removes questions, attempts, then quiz", async () => {
    // The section asks first, in its own dialog; no browser box (OPENBRAIN-67).
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    authedRequest.mockResolvedValue([]);
    const { deleteQuiz } = useDashboardQuizzes(profile);
    await deleteQuiz("q1");
    const endpoints = authedRequest.mock.calls.map((c) => c[0]);
    expect(endpoints).toContain("quiz_questions?quiz_id=eq.q1");
    expect(endpoints).toContain("quiz_attempts?quiz_id=eq.q1");
    expect(endpoints).toContain("quizzes?id=eq.q1");
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it("says in plain words when a save or delete fails, with no browser alert", async () => {
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    authedRequest.mockRejectedValue(new Error('API Error 500: {"x":1}'));
    const { saveQuiz, deleteQuiz, quizNotice, openQuizEditor } =
      useDashboardQuizzes(profile);

    await saveQuiz();
    expect(quizNotice.value).toBe("The quiz didn't save. Try again.");
    await deleteQuiz("q1");
    expect(quizNotice.value).toContain("wasn't fully deleted");
    expect(quizNotice.value).not.toContain("API Error");
    expect(alert).not.toHaveBeenCalled();

    // Opening the editor again starts clean.
    openQuizEditor();
    expect(quizNotice.value).toBe("");
    alert.mockRestore();
    error.mockRestore();
  });

  it("says so when a quiz's questions fail to load", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    authedRequest.mockRejectedValue(new Error("boom"));
    const { openQuizEditor, quizNotice } = useDashboardQuizzes(profile);
    openQuizEditor({ id: "q1", title: "Quiz A" });
    await new Promise((resolve) => setTimeout(resolve));
    expect(quizNotice.value).toContain("this quiz's questions");
    error.mockRestore();
  });

  it("openQuestionEditor(question) loads existing values into the form", () => {
    const { openQuestionEditor, questionForm, showQuestionEditor } =
      useDashboardQuizzes(profile);
    openQuestionEditor({
      question_text: "Q?",
      question_type: "multiple_choice",
      options: ["a", "b"],
      correct_answer: "a",
      points: 3,
    });
    expect(showQuestionEditor.value).toBe(true);
    expect(questionForm.value.question_text).toBe("Q?");
    expect(questionForm.value.points).toBe(3);
  });
});
