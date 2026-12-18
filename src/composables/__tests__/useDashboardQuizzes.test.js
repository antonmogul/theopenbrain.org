import { describe, it, expect, beforeEach, vi } from "vitest";
import { ref } from "vue";
import { flushPromises } from "@vue/test-utils";

vi.mock("@/services/api/client", () => ({ authedRequest: vi.fn() }));
import { authedRequest } from "@/services/api/client";
import { useDashboardQuizzes } from "@/composables/useDashboardQuizzes";

describe("useDashboardQuizzes", () => {
  let profile;
  beforeEach(() => {
    vi.clearAllMocks();
    profile = ref({ id: "creator-1" });
  });

  it("batches paged quiz stats and distinguishes ungraded attempts from zero scores", async () => {
    const data = {
      quizzes: [
        { id: "a", passing_score: 90, quiz_questions: [{ count: 7 }] },
        { id: "b", quiz_questions: [{ count: 2 }] },
      ],
      quiz_attempts: [
        {
          id: "s1",
          quiz_id: "a",
          status: "completed",
          score: 3,
          total_points: 4,
          passed: true,
        },
        {
          id: "s2",
          quiz_id: "a",
          status: "completed",
          score: 0,
          total_points: 10,
        },
        { id: "s3", quiz_id: "b", status: "in_progress" },
      ],
    };
    authedRequest.mockImplementation(async (endpoint) => {
      const [name, query] = endpoint.split("?");
      const offset = Number(new URLSearchParams(query).get("offset"));
      return data[name].slice(offset, offset + 1);
    });
    const q = useDashboardQuizzes(profile);
    await q.fetchQuizzes();
    expect(q.quizzes.value[0]).toMatchObject({
      questionCount: 7,
      attemptCount: 2,
      avgScore: 38,
      passRate: 50,
    });
    expect(q.quizzes.value[1]).toMatchObject({
      questionCount: 2,
      attemptCount: 1,
      avgScore: null,
      passRate: null,
    });
    expect(
      authedRequest.mock.calls.every(
        ([endpoint]) => !endpoint.includes("quiz_id=eq.")
      )
    ).toBe(true);
  });

  it("opens the first question only after the new quiz is saved and ignores repeat submits", async () => {
    let finish;
    authedRequest
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        })
      )
      .mockResolvedValue([]);
    const q = useDashboardQuizzes(profile);
    q.openQuizEditor();
    q.quizForm.value.title = "Vision";
    const saving = q.saveQuiz();
    await q.saveQuiz();
    expect(q.quizSaving.value).toBe(true);
    expect(authedRequest).toHaveBeenCalledTimes(1);
    expect(q.showQuestionEditor.value).toBe(false);
    finish([{ id: "new", title: "Vision" }]);
    await saving;
    expect(q.editingQuiz.value.id).toBe("new");
    expect(q.showQuestionEditor.value).toBe(true);
    expect(q.quizSaving.value).toBe(false);
    q.closeQuestionEditor();
    expect(q.showQuizEditor.value).toBe(true);
  });

  it("preserves untimed quizzes and zero pass marks, and discards cancelled edits", () => {
    authedRequest.mockResolvedValue([]);
    const q = useDashboardQuizzes(profile);
    q.openQuizEditor({ id: "a", time_limit_minutes: null, passing_score: 0 });
    expect(q.quizForm.value).toMatchObject({
      time_limit_minutes: null,
      passing_score: 0,
    });
    const question = { id: "q", options: ["A", "B"], correct_answer: "A" };
    q.openQuestionEditor(question);
    q.questionForm.value.options[0] = "Changed";
    q.closeQuestionEditor();
    expect(question.options[0]).toBe("A");
  });

  it("ignores a previous quiz's questions when the author opens another quiz", async () => {
    let finish;
    authedRequest
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        })
      )
      .mockResolvedValueOnce([{ id: "b1" }]);
    const q = useDashboardQuizzes(profile);
    q.openQuizEditor({ id: "a" });
    q.openQuizEditor({ id: "b" });
    await flushPromises();
    finish([{ id: "a1" }]);
    await flushPromises();
    expect(q.quizForm.value.questions).toEqual([{ id: "b1" }]);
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

  describe("the creator's answers match submit_quiz", () => {
    function newQuestion() {
      authedRequest.mockImplementation(async (_, init = {}) =>
        init.method ? [{ id: "row" }] : []
      );
      const q = useDashboardQuizzes(profile);
      q.openQuizEditor({ id: "q1", title: "Vision" });
      q.openQuestionEditor();
      q.questionForm.value.question_text = "Which receptor?";
      return q;
    }
    const sent = () =>
      authedRequest.mock.calls
        .filter(([, init]) => init?.method)
        .map(([, init]) => JSON.parse(init.body));
    it.each([
      ["true", "True"],
      ["false", "False"],
    ])(
      "edits the older %s value without changing its meaning",
      async (legacy, expected) => {
        const q = newQuestion();
        q.openQuestionEditor({
          id: "b",
          question_text: "Is this true?",
          question_type: "true_false",
          correct_answer: legacy,
          points: 1,
          order_index: 3,
        });
        expect(q.questionForm.value.correct_answer).toBe(expected);
        await q.saveQuestion();
        expect(sent()).toEqual([
          expect.objectContaining({
            options: null,
            correct_answer: expected,
            order_index: 3,
          }),
        ]);
      }
    );

    it("discards unused slots and adds after the last stored question, even with gaps", async () => {
      const q = newQuestion();
      await flushPromises();
      q.quizForm.value.questions = [{ order_index: 0 }, { order_index: 2 }];
      Object.assign(q.questionForm.value, {
        options: [" Rods ", "", "Cones", " "],
        correct_answer: " Rods ",
      });
      await q.saveQuestion();
      expect(sent()[0]).toMatchObject({
        options: ["Rods", "Cones"],
        correct_answer: "Rods",
        order_index: 3,
      });
    });

    it.each([
      [{ question_text: " " }, "Enter a question"],
      [{ options: ["A", "", "", ""] }, "at least two"],
      [{ options: ["A", " A "] }, "different text"],
      [{ options: ["A", "B"], correct_answer: "C" }, "correct option"],
      [{ question_type: "true_false", correct_answer: "B" }, "True or False"],
      [
        { question_type: "short_answer", correct_answer: "  " },
        "expected answer",
      ],
      [
        { question_type: "short_answer", correct_answer: "A", points: 0 },
        "whole number",
      ],
    ])(
      "keeps an invalid draft open without sending it (%j)",
      async (form, text) => {
        const q = newQuestion();
        Object.assign(q.questionForm.value, form);
        await q.saveQuestion();
        expect(q.quizNotice.value).toContain(text);
        expect(q.showQuestionEditor.value).toBe(true);
        expect(sent()).toEqual([]);
        q.questionForm.value.question_text = "Revised question";
        expect(q.quizNotice.value).toBe("");
        q.closeQuestionEditor();
        expect(q.quizNotice.value).toBe("");
      }
    );
  });

  it("saveQuestion is a no-op when no quiz is being edited", async () => {
    const { saveQuestion } = useDashboardQuizzes(profile);
    await saveQuestion();
    expect(authedRequest).not.toHaveBeenCalled();
  });

  // D5 (OPENBRAIN-72): one request, so a quiz goes whole or not at all.
  describe("deleteQuiz", () => {
    const apiError = (status) =>
      Object.assign(new Error(`API Error ${status}: {}`), { status });
    const writes = () =>
      authedRequest.mock.calls
        .filter((c) => c[1]?.method && c[1].method !== "GET")
        .map((c) => [c[1].method, c[0], c[1].body]);

    it("asks the database to delete the quiz whole, in one request", async () => {
      // The section asks first, in its own dialog; no browser box (OPENBRAIN-67).
      const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
      authedRequest.mockImplementation((endpoint) =>
        Promise.resolve(
          endpoint === "rpc/delete_quiz" ? { id: "q1", title: "Q" } : []
        )
      );
      const { deleteQuiz, quizNotice } = useDashboardQuizzes(profile);

      await deleteQuiz("q1");

      expect(writes()).toEqual([
        ["POST", "rpc/delete_quiz", JSON.stringify({ p_quiz_id: "q1" })],
      ]);
      expect(quizNotice.value).toBe("");
      expect(confirm).not.toHaveBeenCalled();
      confirm.mockRestore();
    });

    it("before the migration (404): deletes the quiz row alone, never its parts one by one", async () => {
      authedRequest.mockImplementation((endpoint) =>
        endpoint === "rpc/delete_quiz"
          ? Promise.reject(apiError(404))
          : Promise.resolve([{ id: "q1" }])
      );
      const { deleteQuiz, quizNotice } = useDashboardQuizzes(profile);

      await deleteQuiz("q1");

      expect(writes().map(([method, endpoint]) => [method, endpoint])).toEqual([
        ["POST", "rpc/delete_quiz"],
        ["DELETE", "quizzes?id=eq.q1"],
      ]);
      expect(quizNotice.value).toBe("");
    });

    it("says so when nothing was deleted (gone already, or refused)", async () => {
      authedRequest.mockImplementation((endpoint) =>
        endpoint === "rpc/delete_quiz"
          ? Promise.reject(apiError(404))
          : Promise.resolve([])
      );
      const { deleteQuiz, quizNotice } = useDashboardQuizzes(profile);

      await deleteQuiz("q1");

      expect(quizNotice.value).not.toBe("");
    });

    it.each([
      [500, "The quiz wasn't deleted. Nothing was changed. Try again."],
      [403, "You don't have permission to delete this quiz."],
    ])("a %i is a failure, not a reason to fall back", async (status, said) => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      authedRequest.mockImplementation((endpoint) =>
        endpoint === "rpc/delete_quiz"
          ? Promise.reject(apiError(status))
          : Promise.resolve([])
      );
      const { deleteQuiz, quizNotice } = useDashboardQuizzes(profile);

      await deleteQuiz("q1");

      expect(writes()).toHaveLength(1);
      expect(quizNotice.value).toBe(said);
      error.mockRestore();
    });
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
    expect(quizNotice.value).toContain("wasn't deleted");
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

  // The database answers 200 with no rows when its row rules filter a write
  // out, or the row is gone. That used to read as "saved" (OPENBRAIN-71, D6).
  describe("a write that changes no row", () => {
    const QUIZ = { id: "q1", title: "Quiz A", passing_score: 70 };
    // Reads answer; every write changes nothing.
    const nothingChanges = () =>
      authedRequest.mockImplementation(async (path, init = {}) => {
        if (!init.method || init.method === "GET")
          return path.startsWith("quiz_questions")
            ? [
                {
                  id: "qq1",
                  question_text: "Q?",
                  question_type: "true_false",
                  correct_answer: "True",
                  order_index: 0,
                },
              ]
            : [];
        return [];
      });
    const writes = () => authedRequest.mock.calls.filter((c) => c[1]?.method);

    it("keeps the quiz editor open and says nothing was saved", async () => {
      nothingChanges();
      const q = useDashboardQuizzes(profile);
      q.openQuizEditor(QUIZ);
      q.quizForm.value.title = "A new title";
      await q.saveQuiz();
      expect(writes()[0][1].headers.Prefer).toBe("return=representation");
      expect(q.quizNotice.value).toContain("Nothing was saved");
      expect(q.quizNotice.value).toContain("this quiz no longer exists");
      expect(q.showQuizEditor.value).toBe(true);
      expect(q.quizForm.value.title).toBe("A new title");
      // The list isn't reloaded as if the save had gone through.
      expect(
        authedRequest.mock.calls.some((c) => c[0].startsWith("quizzes?select"))
      ).toBe(false);
    });

    it("says a new quiz wasn't created", async () => {
      nothingChanges();
      const q = useDashboardQuizzes(profile);
      q.openQuizEditor();
      q.quizForm.value.title = "Quiz B";
      await q.saveQuiz();
      expect(q.quizNotice.value).toBe("The quiz wasn't created. Try again.");
      expect(q.showQuizEditor.value).toBe(true);
    });

    it("keeps the question's form open and says nothing was saved", async () => {
      nothingChanges();
      const q = useDashboardQuizzes(profile);
      q.openQuizEditor(QUIZ);
      q.openQuestionEditor({
        id: "qq1",
        question_text: "Q?",
        question_type: "true_false",
        correct_answer: "True",
        order_index: 0,
      });
      q.questionForm.value.question_text = "A better question?";
      await q.saveQuestion();
      const [path, init] = writes()[0];
      expect(path).toBe("quiz_questions?id=eq.qq1");
      expect(init.headers.Prefer).toBe("return=representation");
      expect(q.quizNotice.value).toContain("this question no longer exists");
      expect(q.showQuestionEditor.value).toBe(true);
      expect(q.questionForm.value.question_text).toBe("A better question?");
      q.questionForm.value.question_text = "Edited again";
      expect(q.quizNotice.value).toContain("this question no longer exists");
    });

    it("says a new question wasn't added", async () => {
      nothingChanges();
      const q = useDashboardQuizzes(profile);
      q.openQuizEditor(QUIZ);
      q.openQuestionEditor();
      Object.assign(q.questionForm.value, {
        question_text: "Q?",
        question_type: "true_false",
        correct_answer: "False",
      });
      await q.saveQuestion();
      expect(q.quizNotice.value).toBe("The question wasn't added. Try again.");
      expect(q.showQuestionEditor.value).toBe(true);
    });

    it("says a question wasn't deleted, and shows what is there", async () => {
      nothingChanges();
      const q = useDashboardQuizzes(profile);
      q.openQuizEditor(QUIZ);
      await q.deleteQuestion("qq1");
      expect(q.quizNotice.value).toContain("The question wasn't deleted");
      expect(q.quizForm.value.questions.map((x) => x.id)).toEqual(["qq1"]);
    });

    it("says a quiz wasn't deleted", async () => {
      nothingChanges();
      const q = useDashboardQuizzes(profile);
      await q.deleteQuiz("q1");
      expect(q.quizNotice.value).toContain("The quiz wasn't deleted");
      expect(q.quizNotice.value).toContain("already gone");
    });
  });

  describe("a write that changes its row", () => {
    const saved = () =>
      authedRequest.mockImplementation(async (path, init = {}) =>
        init.method ? [{ id: "row" }] : []
      );

    it("closes the quiz editor and reloads the list", async () => {
      saved();
      const q = useDashboardQuizzes(profile);
      q.openQuizEditor({ id: "q1", title: "Quiz A" });
      await q.saveQuiz();
      expect(q.quizNotice.value).toBe("");
      expect(q.showQuizEditor.value).toBe(false);
      expect(
        authedRequest.mock.calls.some((c) => c[0].startsWith("quizzes?select"))
      ).toBe(true);
    });

    it("closes the question's form", async () => {
      saved();
      const q = useDashboardQuizzes(profile);
      q.openQuizEditor({ id: "q1", title: "Quiz A" });
      q.openQuestionEditor();
      Object.assign(q.questionForm.value, {
        question_text: "Q?",
        options: ["A", "B", "", ""],
        correct_answer: "B",
      });
      await q.saveQuestion();
      expect(q.quizNotice.value).toBe("");
      expect(q.showQuestionEditor.value).toBe(false);
    });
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
