import { describe, it, expect, beforeEach, vi } from "vitest";
import { ref } from "vue";

// Mock the API client boundary so the composable's network calls are
// deterministic. authedRequest is the single function all dashboard composables
// use; we control its resolved value per test.
vi.mock("@/services/api/client", () => ({
  authedRequest: vi.fn(),
}));

import { authedRequest } from "@/services/api/client";
import { useProfessorAssessments } from "@/composables/useProfessorAssessments";

describe("useProfessorAssessments", () => {
  let profile;
  let courses;

  beforeEach(() => {
    vi.clearAllMocks();
    profile = ref({ id: "prof-1" });
    courses = ref([{ id: "course-1", title: "Default course" }]);
  });

  it("fetchAssessments scopes quizzes to the professor's courses and attaches stats", async () => {
    authedRequest.mockImplementation((endpoint) => {
      if (endpoint === "courses?professor_id=eq.prof-1&select=id") {
        return Promise.resolve([{ id: "c1" }]);
      }
      if (endpoint.startsWith("quizzes?course_id=in.(c1)")) {
        return Promise.resolve([{ id: "q1", title: "Quiz" }]);
      }
      if (
        endpoint ===
        "quiz_attempts?quiz_id=eq.q1&select=status,score,total_points"
      ) {
        return Promise.resolve([
          { status: "completed", score: 8, total_points: 10 },
          { status: "completed", score: 6, total_points: 10 },
          { status: "in_progress", score: 0, total_points: 10 },
        ]);
      }
      if (endpoint === "quiz_questions?quiz_id=eq.q1&select=id") {
        return Promise.resolve([{ id: "qq1" }, { id: "qq2" }]);
      }
      return Promise.resolve([]);
    });

    const { assessments, fetchAssessments } = useProfessorAssessments(
      profile,
      courses
    );

    await fetchAssessments();

    expect(assessments.value).toHaveLength(1);
    expect(assessments.value[0].attemptCount).toBe(3);
    // avg of 80% and 60% completed = 70
    expect(assessments.value[0].avgScore).toBe(70);
    expect(assessments.value[0].questionCount).toBe(2);
  });

  it("fetchAssessments short-circuits to empty when professor has no courses", async () => {
    authedRequest.mockResolvedValueOnce([]);
    const { assessments, fetchAssessments } = useProfessorAssessments(
      profile,
      courses
    );

    await fetchAssessments();

    expect(assessments.value).toEqual([]);
    expect(authedRequest).toHaveBeenCalledTimes(1);
  });

  it("fetchAssessments sets error on failure and resets loading", async () => {
    authedRequest.mockRejectedValueOnce(new Error("boom"));
    const { assessmentsError, assessmentsLoading, fetchAssessments } =
      useProfessorAssessments(profile, courses);

    await fetchAssessments();

    expect(assessmentsError.value).toMatch(/^We couldn't load /);
    expect(assessmentsLoading.value).toBe(false);
  });

  it("openAssessmentEditor defaults a new assessment's course to the first course", () => {
    const { assessmentForm, editingAssessment, openAssessmentEditor } =
      useProfessorAssessments(profile, courses);

    openAssessmentEditor();

    expect(editingAssessment.value).toBe(null);
    expect(assessmentForm.value.course_id).toBe("course-1");
    expect(assessmentForm.value.time_limit_minutes).toBe(30);
  });

  it("openAssessmentEditor populates the form when editing", () => {
    const { assessmentForm, editingAssessment, openAssessmentEditor } =
      useProfessorAssessments(profile, courses);

    openAssessmentEditor({
      id: "q9",
      title: "Existing",
      course_id: "c-other",
      passing_score: 80,
    });

    expect(editingAssessment.value.id).toBe("q9");
    expect(assessmentForm.value.title).toBe("Existing");
    expect(assessmentForm.value.course_id).toBe("c-other");
    expect(assessmentForm.value.passing_score).toBe(80);
  });

  // A write answers with the row it wrote; every read answers empty.
  const savesARow = () =>
    authedRequest.mockImplementation((endpoint, options) =>
      Promise.resolve(
        ["POST", "PATCH"].includes(options?.method) ? [{ id: "q9" }] : []
      )
    );

  it("saveAssessment POSTs created_by, and one attempt unless the box is ticked", async () => {
    savesARow();
    const { assessmentForm, openAssessmentEditor, saveAssessment } =
      useProfessorAssessments(profile, courses);
    openAssessmentEditor();
    assessmentForm.value.title = "Quiz 1";
    expect(assessmentForm.value.allow_multiple_attempts).toBe(false);

    await saveAssessment();

    const postCall = authedRequest.mock.calls.find((c) => c[0] === "quizzes");
    expect(postCall[1].method).toBe("POST");
    const body = JSON.parse(postCall[1].body);
    expect(body.created_by).toBe("prof-1");
    expect(body.allow_multiple_attempts).toBe(false);

    authedRequest.mockClear();
    openAssessmentEditor();
    assessmentForm.value.title = "Quiz 2";
    assessmentForm.value.allow_multiple_attempts = true;
    await saveAssessment();
    expect(
      JSON.parse(
        authedRequest.mock.calls.find((c) => c[0] === "quizzes")[1].body
      ).allow_multiple_attempts
    ).toBe(true);
  });

  // The old "Max attempts" box read a column that does not exist, so opening
  // a quiz and saving it turned "any number of attempts" into "one".
  it.each([
    [true, true],
    [null, true],
    [undefined, true],
    [false, false],
  ])(
    "editing keeps the stored attempts setting (%s stays %s)",
    async (stored, sent) => {
      savesARow();
      const { openAssessmentEditor, assessmentForm, saveAssessment } =
        useProfessorAssessments(profile, courses);
      openAssessmentEditor({
        id: "q9",
        title: "X",
        course_id: "course-1",
        allow_multiple_attempts: stored,
      });
      expect(assessmentForm.value.allow_multiple_attempts).toBe(sent);

      await saveAssessment();

      const body = JSON.parse(
        authedRequest.mock.calls.find((c) => c[0] === "quizzes?id=eq.q9")[1]
          .body
      );
      expect(body.allow_multiple_attempts).toBe(sent);
      expect(body).not.toHaveProperty("max_attempts");
    }
  );

  it("saveAssessment PATCHes when editing (no created_by)", async () => {
    savesARow();
    const { openAssessmentEditor, assessmentForm, saveAssessment } =
      useProfessorAssessments(profile, courses);
    openAssessmentEditor({
      id: "q9",
      title: "X",
      course_id: "course-1",
      allow_multiple_attempts: false,
    });
    assessmentForm.value.title = "Renamed";

    await saveAssessment();

    const patchCall = authedRequest.mock.calls.find(
      (c) => c[0] === "quizzes?id=eq.q9"
    );
    expect(patchCall[1].method).toBe("PATCH");
    const body = JSON.parse(patchCall[1].body);
    expect(body.title).toBe("Renamed");
    expect(body.created_by).toBeUndefined();
    expect(body.allow_multiple_attempts).toBe(false);
  });

  describe("saving a quiz (OPENBRAIN-73)", () => {
    it("asks for a title in the page and sends nothing", async () => {
      const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
      const { openAssessmentEditor, saveAssessment, assessmentNotice } =
        useProfessorAssessments(profile, courses);
      openAssessmentEditor();

      expect(await saveAssessment()).toBe(false);

      expect(assessmentNotice.value).toBe("Give the quiz a title.");
      expect(authedRequest).not.toHaveBeenCalled();
      expect(alert).not.toHaveBeenCalled();
    });

    it("asks for a course when the professor has none", async () => {
      courses.value = [];
      const {
        openAssessmentEditor,
        assessmentForm,
        saveAssessment,
        assessmentNotice,
      } = useProfessorAssessments(profile, courses);
      openAssessmentEditor();
      assessmentForm.value.title = "Quiz 1";

      expect(await saveAssessment()).toBe(false);

      expect(assessmentNotice.value).toBe(
        "Choose the course this quiz belongs to."
      );
      expect(authedRequest).not.toHaveBeenCalled();
    });

    it("keeps the form open and says so in plain words when the save fails", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
      authedRequest.mockRejectedValue(
        Object.assign(new Error('API Error 500: {"message":"x"}'), {
          status: 500,
        })
      );
      const {
        openAssessmentEditor,
        assessmentForm,
        saveAssessment,
        assessmentNotice,
        assessmentBusy,
        showAssessmentEditor,
      } = useProfessorAssessments(profile, courses);
      openAssessmentEditor();
      assessmentForm.value.title = "Quiz 1";

      expect(await saveAssessment()).toBe(false);

      expect(assessmentNotice.value).toBe("The quiz didn't save. Try again.");
      expect(showAssessmentEditor.value).toBe(true);
      expect(assessmentForm.value.title).toBe("Quiz 1");
      expect(assessmentBusy.value).toBe(false);
      expect(alert).not.toHaveBeenCalled();
    });
  });

  // The database answers 200 with no rows when its row rules filter a write
  // out or the quiz is gone. That used to read as "saved" (D6, here).
  describe("a save that changes no row (OPENBRAIN-74)", () => {
    const edited = () => {
      const api = useProfessorAssessments(profile, courses);
      api.openAssessmentEditor({
        id: "q9",
        title: "Week 3 quiz",
        course_id: "course-1",
        allow_multiple_attempts: false,
      });
      api.assessmentForm.value.title = "Week 3 quiz, revised";
      return api;
    };

    it("asks for the rows it changed", async () => {
      savesARow();
      const { saveAssessment, showAssessmentEditor, assessmentNotice } =
        edited();

      expect(await saveAssessment()).toBe(true);

      const patch = authedRequest.mock.calls.find(
        (c) => c[1]?.method === "PATCH"
      );
      expect(patch[1].headers.Prefer).toBe("return=representation");
      expect(showAssessmentEditor.value).toBe(false);
      expect(assessmentNotice.value).toBe("");
    });

    it("keeps the form open with what was typed, and says nothing was saved", async () => {
      authedRequest.mockResolvedValue([]);
      const {
        saveAssessment,
        showAssessmentEditor,
        editingAssessment,
        assessmentForm,
        assessmentNotice,
        assessmentBusy,
      } = edited();

      expect(await saveAssessment()).toBe(false);

      expect(assessmentNotice.value).toBe(
        "Nothing was saved: this quiz no longer exists, or it isn't yours to change. Reload the page to see what is there."
      );
      expect(showAssessmentEditor.value).toBe(true);
      expect(editingAssessment.value.id).toBe("q9");
      expect(assessmentForm.value.title).toBe("Week 3 quiz, revised");
      expect(assessmentBusy.value).toBe(false);
      // The list is not re-read: that would swap the editor for a spinner.
      expect(
        authedRequest.mock.calls.filter((c) => c[0].startsWith("courses?"))
      ).toEqual([]);
    });

    it("a new quiz that comes back with no row was not created", async () => {
      authedRequest.mockResolvedValue([]);
      const api = useProfessorAssessments(profile, courses);
      api.openAssessmentEditor();
      api.assessmentForm.value.title = "Quiz 1";

      expect(await api.saveAssessment()).toBe(false);

      const post = authedRequest.mock.calls.find((c) => c[0] === "quizzes");
      expect(post[1].headers.Prefer).toBe("return=representation");
      expect(api.assessmentNotice.value).toBe(
        "The quiz wasn't created. Try again."
      );
      expect(api.showAssessmentEditor.value).toBe(true);
      expect(api.assessmentForm.value.title).toBe("Quiz 1");
    });
  });

  describe("deleting a quiz (OPENBRAIN-73)", () => {
    const deletes = () =>
      authedRequest.mock.calls.filter((c) => c[1]?.method === "DELETE");

    it("is one request for the quiz row, with no browser box", async () => {
      const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
      authedRequest.mockImplementation((endpoint, options) =>
        Promise.resolve(options?.method === "DELETE" ? [{ id: "q1" }] : [])
      );
      const { deleteAssessment, assessmentDone, assessmentNotice } =
        useProfessorAssessments(profile, courses);

      expect(await deleteAssessment({ id: "q1", title: "Week 3 quiz" })).toBe(
        true
      );

      // The database's cascade takes the questions, attempts and answers,
      // so nothing is left half deleted.
      expect(deletes().map((c) => c[0])).toEqual(["quizzes?id=eq.q1"]);
      expect(deletes()[0][1].headers.Prefer).toBe("return=representation");
      expect(assessmentDone.value).toBe("“Week 3 quiz” was deleted.");
      expect(assessmentNotice.value).toBe("");
      expect(confirm).not.toHaveBeenCalled();
    });

    it("says nothing was removed when the database deletes no row", async () => {
      authedRequest.mockResolvedValue([]);
      const { deleteAssessment, assessmentDone, assessmentNotice } =
        useProfessorAssessments(profile, courses);

      expect(await deleteAssessment({ id: "q1", title: "Week 3 quiz" })).toBe(
        false
      );

      expect(assessmentNotice.value).toBe(
        "That quiz is already gone, or it isn't yours to delete."
      );
      expect(assessmentDone.value).toBe("");
    });

    it("says nothing was removed when the request fails", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
      authedRequest.mockRejectedValue(
        Object.assign(new Error("API Error 500"), { status: 500 })
      );
      const { deleteAssessment, assessmentNotice, assessmentBusy } =
        useProfessorAssessments(profile, courses);

      expect(await deleteAssessment({ id: "q1", title: "Week 3 quiz" })).toBe(
        false
      );

      expect(assessmentNotice.value).toBe(
        "The quiz wasn't deleted. Nothing was removed. Try again."
      );
      expect(assessmentBusy.value).toBe(false);
      expect(alert).not.toHaveBeenCalled();
    });
  });
});
