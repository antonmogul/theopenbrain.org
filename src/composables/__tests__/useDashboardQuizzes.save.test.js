// A save that changes no row is not a save (OPENBRAIN-72, D6). PostgREST
// answers 2xx when the filter matches nothing or row-level security hides
// the row, so the quiz editor used to close as if it had worked.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { ref, nextTick } from "vue";

vi.mock("@/services/api/client", () => ({ authedRequest: vi.fn() }));
import { authedRequest } from "@/services/api/client";
import {
  useDashboardQuizzes,
  writeRows,
} from "@/composables/useDashboardQuizzes";

const QUIZ = { id: "q1", title: "Retina", module_id: "m1", section_id: null };
const QUESTION = {
  id: "qq1",
  question_text: "Which cells?",
  question_type: "multiple_choice",
  options: ["Rods", "Cones"],
  correct_answer: "Rods",
  points: 1,
  order_index: 0,
};

/** Answer each request by method; GETs return lists. */
function answer(byMethod) {
  authedRequest.mockImplementation(async (endpoint, options = {}) => {
    const method = options.method || "GET";
    const reply = byMethod[method];
    if (reply instanceof Error) throw reply;
    return reply !== undefined ? reply : [];
  });
}
const writes = () =>
  authedRequest.mock.calls.filter((c) => c[1]?.method && c[1].method !== "GET");

describe("writeRows", () => {
  it("asks for the changed rows back, ids only", async () => {
    const request = vi.fn().mockResolvedValue([{ id: "q1" }]);
    const rows = await writeRows(
      "quizzes?id=eq.q1",
      { method: "PATCH", body: "{}" },
      request
    );
    expect(rows).toEqual([{ id: "q1" }]);
    const [endpoint, options] = request.mock.calls[0];
    expect(endpoint).toBe("quizzes?id=eq.q1&select=id");
    expect(options.headers.Prefer).toBe("return=representation");
    expect(options.method).toBe("PATCH");
  });

  it("throws when no row came back", async () => {
    const request = vi.fn().mockResolvedValue([]);
    await expect(
      writeRows("quizzes?id=eq.gone", { method: "PATCH" }, request)
    ).rejects.toMatchObject({ nothingChanged: true });
  });
});

describe("the quiz editor notices a save that changed nothing", () => {
  let profile;
  let error;
  beforeEach(() => {
    vi.clearAllMocks();
    profile = ref({ id: "creator-1" });
    error = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("closes the editor when the quiz row was changed", async () => {
    answer({ PATCH: [{ id: "q1" }] });
    const q = useDashboardQuizzes(profile);
    q.openQuizEditor(QUIZ);
    await q.saveQuiz();
    expect(q.quizNotice.value).toBe("");
    expect(q.showQuizEditor.value).toBe(false);
    expect(error).not.toHaveBeenCalled();
  });

  it("keeps the editor open and says so when no quiz row was changed", async () => {
    answer({ PATCH: [] });
    const q = useDashboardQuizzes(profile);
    q.openQuizEditor(QUIZ);
    q.quizForm.value.title = "Retina, second draft";
    await q.saveQuiz();
    expect(q.quizNotice.value).toMatch(/^The quiz wasn't saved: it has been/);
    expect(q.quizNotice.value).toContain("Reload the page");
    // The creator's words are still in the form.
    expect(q.showQuizEditor.value).toBe(true);
    expect(q.quizForm.value.title).toBe("Retina, second draft");
  });

  it("says it is a permission when the database refuses", async () => {
    const refused = Object.assign(new Error("API Error 403: {}"), {
      status: 403,
    });
    answer({ PATCH: refused });
    const q = useDashboardQuizzes(profile);
    q.openQuizEditor(QUIZ);
    await q.saveQuiz();
    expect(q.quizNotice.value).toBe(
      "You don't have permission to change this quiz."
    );
    expect(q.quizNotice.value).not.toContain("API Error");
  });

  it("an edited question that changed no row stays open with a notice", async () => {
    answer({ PATCH: [] });
    const q = useDashboardQuizzes(profile);
    q.openQuizEditor(QUIZ);
    q.openQuestionEditor(QUESTION);
    await q.saveQuestion();
    expect(q.quizNotice.value).toMatch(/^The question wasn't saved/);
    expect(q.showQuestionEditor.value).toBe(true);
  });

  it("a new question is an insert and needs no row check", async () => {
    answer({ POST: { success: true } });
    const q = useDashboardQuizzes(profile);
    q.openQuizEditor(QUIZ);
    q.openQuestionEditor(null);
    await q.saveQuestion();
    expect(q.quizNotice.value).toBe("");
    expect(q.showQuestionEditor.value).toBe(false);
    expect(writes()[0][0]).toBe("quiz_questions");
  });

  it("a question that was already gone is not reported as deleted", async () => {
    answer({ DELETE: [] });
    const q = useDashboardQuizzes(profile);
    q.openQuizEditor(QUIZ);
    await nextTick();
    await q.deleteQuestion("qq1");
    expect(q.quizNotice.value).toMatch(/^The question wasn't deleted: it has/);
    expect(writes()[0][0]).toBe("quiz_questions?id=eq.qq1&select=id");
  });

  it("a deleted question is quiet", async () => {
    answer({ DELETE: [{ id: "qq1" }] });
    const q = useDashboardQuizzes(profile);
    q.openQuizEditor(QUIZ);
    await q.deleteQuestion("qq1");
    expect(q.quizNotice.value).toBe("");
  });
});
