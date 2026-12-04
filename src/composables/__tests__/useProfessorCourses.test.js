import { describe, it, expect, beforeEach, vi } from "vitest";
import { ref } from "vue";

// Mock the API client boundary so the composable's network calls are
// deterministic. authedRequest is the single function all dashboard composables
// use; we control its resolved value per test.
vi.mock("@/services/api/client", () => ({
  authedRequest: vi.fn(),
}));

import { authedRequest } from "@/services/api/client";
import {
  courseDeleteWarning,
  courseDeletedMessage,
  useProfessorCourses,
} from "@/composables/useProfessorCourses";

describe("useProfessorCourses", () => {
  let profile;

  beforeEach(() => {
    vi.clearAllMocks();
    profile = ref({ id: "prof-1" });
  });

  it("fetchCourses loads courses and attaches student/module counts", async () => {
    authedRequest.mockImplementation((endpoint) => {
      if (
        endpoint ===
        "courses?professor_id=eq.prof-1&select=*&order=created_at.desc"
      ) {
        return Promise.resolve([{ id: "c1", title: "Neuro" }]);
      }
      if (endpoint === "course_enrollments?course_id=eq.c1&select=id") {
        return Promise.resolve([{ id: "e1" }, { id: "e2" }]);
      }
      if (endpoint === "course_modules?course_id=eq.c1&select=id") {
        return Promise.resolve([{ id: "m1" }]);
      }
      return Promise.resolve([]);
    });

    const { courses, coursesLoading, fetchCourses } =
      useProfessorCourses(profile);
    expect(coursesLoading.value).toBe(false);

    await fetchCourses();

    expect(courses.value).toHaveLength(1);
    expect(courses.value[0].studentCount).toBe(2);
    expect(courses.value[0].moduleCount).toBe(1);
    expect(coursesLoading.value).toBe(false);
  });

  it("fetchCourses sets coursesError on failure and resets loading", async () => {
    authedRequest.mockRejectedValueOnce(new Error("boom"));
    const { coursesError, coursesLoading, fetchCourses } =
      useProfessorCourses(profile);

    await fetchCourses();

    expect(coursesError.value).toMatch(/^We couldn't load /);
    expect(coursesLoading.value).toBe(false);
  });

  it("openCourseEditor populates the form when editing and resets when new", () => {
    const { courseForm, editingCourse, showCourseEditor, openCourseEditor } =
      useProfessorCourses(profile);

    openCourseEditor({ id: "c1", title: "Neuro", course_code: "N101" });
    expect(editingCourse.value.id).toBe("c1");
    expect(courseForm.value.title).toBe("Neuro");
    expect(courseForm.value.course_code).toBe("N101");
    expect(showCourseEditor.value).toBe(true);

    openCourseEditor();
    expect(editingCourse.value).toBe(null);
    expect(courseForm.value.title).toBe("");
    expect(courseForm.value.course_type).toBe("course");
  });

  it("saveCourse POSTs a new course with professor_id, closes editor, refetches", async () => {
    authedRequest.mockResolvedValue([]);
    const { courseForm, showCourseEditor, saveCourse } =
      useProfessorCourses(profile);
    courseForm.value.title = "New course";

    await saveCourse();

    const postCall = authedRequest.mock.calls.find((c) => c[0] === "courses");
    expect(postCall, "POST to courses").toBeTruthy();
    expect(postCall[1].method).toBe("POST");
    const body = JSON.parse(postCall[1].body);
    expect(body.professor_id).toBe("prof-1");
    expect(body.title).toBe("New course");
    expect(showCourseEditor.value).toBe(false);
  });

  it("saveCourse PATCHes when editing an existing course", async () => {
    authedRequest.mockResolvedValue([]);
    const { openCourseEditor, courseForm, saveCourse } =
      useProfessorCourses(profile);
    openCourseEditor({ id: "c9", title: "Existing" });
    courseForm.value.title = "Renamed";

    await saveCourse();

    const patchCall = authedRequest.mock.calls.find(
      (c) => c[0] === "courses?id=eq.c9"
    );
    expect(patchCall[1].method).toBe("PATCH");
    const body = JSON.parse(patchCall[1].body);
    expect(body.title).toBe("Renamed");
    // PATCH path must not carry professor_id.
    expect(body.professor_id).toBeUndefined();
  });

  it("saveCourse keeps the form open and says so when the save fails", async () => {
    authedRequest.mockRejectedValue(
      Object.assign(new Error('API Error 500: {"message":"boom"}'), {
        status: 500,
        response: '{"message":"boom"}',
      })
    );
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    const { openCourseEditor, courseForm, courseNotice, saveCourse } =
      useProfessorCourses(profile);
    openCourseEditor();
    courseForm.value.title = "Typed once";

    expect(await saveCourse()).toBe(false);

    expect(courseNotice.value).toBe("The course didn't save. Try again.");
    expect(courseNotice.value).not.toMatch(/API Error|500|boom/);
    expect(courseForm.value.title).toBe("Typed once");
    expect(alert).not.toHaveBeenCalled();
  });

  it("saveCourse asks for a title before it sends anything", async () => {
    const { openCourseEditor, courseForm, courseNotice, saveCourse } =
      useProfessorCourses(profile);
    openCourseEditor();
    courseForm.value.title = "   ";

    expect(await saveCourse()).toBe(false);

    expect(courseNotice.value).toBe("Give the course a title.");
    expect(authedRequest).not.toHaveBeenCalled();
  });

  describe("deleteCourse (OPENBRAIN-73)", () => {
    const missing = () =>
      Object.assign(new Error("API Error 404"), {
        status: 404,
        response: '{"code":"PGRST202","message":"Could not find the function"}',
      });
    const writes = () =>
      authedRequest.mock.calls.filter((c) => c[1]?.method && c[0] !== "");

    it("never opens a browser box: the view asks, this deletes", async () => {
      const confirm = vi.spyOn(window, "confirm");
      const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
      authedRequest.mockResolvedValue([]);
      const { deleteCourse } = useProfessorCourses(profile);

      await deleteCourse({ id: "c1", title: "Neuro" });

      expect(confirm).not.toHaveBeenCalled();
      expect(alert).not.toHaveBeenCalled();
    });

    it("deletes through delete_course in one request and says what went", async () => {
      authedRequest.mockImplementation((endpoint) =>
        Promise.resolve(
          endpoint === "rpc/delete_course"
            ? { course_id: "c1", title: "Neuro", students: 12, quizzes: 1 }
            : []
        )
      );
      const { courses, courseDone, courseNotice, deleteCourse } =
        useProfessorCourses(profile);
      courses.value = [{ id: "c1", title: "Neuro" }];

      expect(await deleteCourse({ id: "c1", title: "Neuro" })).toBe(true);

      const [endpoint, options] = writes()[0];
      expect(endpoint).toBe("rpc/delete_course");
      expect(options.method).toBe("POST");
      expect(JSON.parse(options.body)).toEqual({ p_course_id: "c1" });
      // One write only: no enrolments or chapters deleted by hand.
      expect(writes()).toHaveLength(1);
      expect(courseDone.value).toBe(
        "“Neuro” was deleted: 12 students removed, 1 quiz deleted."
      );
      expect(courseNotice.value).toBe("");
    });

    it("before the migration is pushed, deletes the course row and lets the database take the rest", async () => {
      authedRequest.mockImplementation((endpoint, options) => {
        if (endpoint === "rpc/delete_course") return Promise.reject(missing());
        if (options?.method === "DELETE")
          return Promise.resolve([{ id: "c1" }]);
        return Promise.resolve([]);
      });
      const { courseDone, deleteCourse } = useProfessorCourses(profile);

      expect(await deleteCourse({ id: "c1", title: "Neuro" })).toBe(true);

      expect(writes().map((c) => [c[0], c[1].method])).toEqual([
        ["rpc/delete_course", "POST"],
        ["courses?id=eq.c1", "DELETE"],
      ]);
      expect(courseDone.value).toBe("“Neuro” was deleted.");
    });

    it("says so when the fallback deletes nothing", async () => {
      authedRequest.mockImplementation((endpoint) =>
        endpoint === "rpc/delete_course"
          ? Promise.reject(missing())
          : Promise.resolve([])
      );
      const { courseNotice, courseDone, deleteCourse } =
        useProfessorCourses(profile);

      expect(await deleteCourse({ id: "c1", title: "Neuro" })).toBe(false);

      expect(courseNotice.value).toBe(
        "That course is already gone, or it belongs to another professor."
      );
      expect(courseDone.value).toBe("");
    });

    it("says in plain words when the database refuses, and keeps the course listed", async () => {
      authedRequest.mockRejectedValue(
        Object.assign(new Error("API Error 400"), {
          status: 400,
          response: '{"code":"P0001","message":"course_not_found"}',
        })
      );
      const { courses, courseNotice, deleteCourse } =
        useProfessorCourses(profile);
      courses.value = [{ id: "c1", title: "Neuro" }];

      expect(await deleteCourse("c1")).toBe(false);

      expect(courseNotice.value).toBe(
        "That course is already gone, or it belongs to another professor."
      );
      expect(courses.value).toHaveLength(1);
      // The function answered: no second, direct delete.
      expect(writes()).toHaveLength(1);
    });

    it("says nothing was removed when the request fails", async () => {
      authedRequest.mockRejectedValue(
        Object.assign(new Error('API Error 500: {"message":"boom"}'), {
          status: 500,
          response: '{"message":"boom"}',
        })
      );
      const { courseNotice, deleteCourse } = useProfessorCourses(profile);

      await deleteCourse({ id: "c1", title: "Neuro" });

      expect(courseNotice.value).toBe(
        "The course wasn't deleted. Nothing was removed. Try again."
      );
    });
  });

  describe("what the delete dialog says", () => {
    it("names the students who lose the course", () => {
      expect(courseDeleteWarning({ studentCount: 12 })).toBe(
        "Its 12 students will be removed from it. The course's quizzes are deleted too, with every student's results on them. The chapters themselves stay in the book. This can't be undone."
      );
      expect(courseDeleteWarning({ studentCount: 1 })).toMatch(
        /^Its 1 student will be removed from it\./
      );
    });
    it("says so when nobody is enrolled", () => {
      expect(courseDeleteWarning({ studentCount: 0 })).toMatch(
        /^No students are enrolled in it\. The course's quizzes are deleted too/
      );
      expect(courseDeleteWarning(null)).toMatch(/^No students are enrolled/);
    });
    it("reports only what was there", () => {
      expect(courseDeletedMessage("Neuro", { students: 0, quizzes: 0 })).toBe(
        "“Neuro” was deleted."
      );
      expect(courseDeletedMessage("Neuro", { students: 1, quizzes: 2 })).toBe(
        "“Neuro” was deleted: 1 student removed, 2 quizzes deleted."
      );
      expect(courseDeletedMessage("", null)).toBe("The course was deleted.");
    });
  });

  it("duplicateCourse clones the course and copies its modules", async () => {
    authedRequest.mockImplementation((endpoint, opts) => {
      if (endpoint === "courses" && opts?.method === "POST") {
        return Promise.resolve([{ id: "c-copy" }]);
      }
      if (endpoint === "course_modules?course_id=eq.c1&select=*") {
        return Promise.resolve([
          { module_id: "m1", order_index: 0, is_required: true },
        ]);
      }
      return Promise.resolve([]);
    });

    const { duplicateCourse } = useProfessorCourses(profile);

    await duplicateCourse({ id: "c1", title: "Neuro", description: "desc" });

    const newCourseCall = authedRequest.mock.calls.find(
      (c) => c[0] === "courses" && c[1]?.method === "POST"
    );
    const newBody = JSON.parse(newCourseCall[1].body);
    expect(newBody.title).toBe("Copy of Neuro");
    expect(newBody.professor_id).toBe("prof-1");
    expect(newBody.is_published).toBe(false);

    // A module from the source course is copied onto the new course id.
    const modCopyCall = authedRequest.mock.calls.find(
      (c) => c[0] === "course_modules" && c[1]?.method === "POST"
    );
    const modBody = JSON.parse(modCopyCall[1].body);
    expect(modBody.course_id).toBe("c-copy");
    expect(modBody.module_id).toBe("m1");
  });

  it("duplicateCourse says what it made, and says so when the chapters did not all copy", async () => {
    authedRequest.mockImplementation((endpoint, opts) => {
      if (endpoint === "courses" && opts?.method === "POST")
        return Promise.resolve([{ id: "c-copy" }]);
      if (endpoint === "course_modules?course_id=eq.c1&select=*")
        return Promise.resolve([{ module_id: "m1", order_index: 0 }]);
      return Promise.resolve([]);
    });
    const first = useProfessorCourses(profile);
    expect(await first.duplicateCourse({ id: "c1", title: "Neuro" })).toBe(
      true
    );
    expect(first.courseDone.value).toBe(
      "“Copy of Neuro” was made as a draft, with the same chapters and no students."
    );

    authedRequest.mockImplementation((endpoint, opts) => {
      if (endpoint === "courses" && opts?.method === "POST")
        return Promise.resolve([{ id: "c-copy" }]);
      if (endpoint === "course_modules?course_id=eq.c1&select=*")
        return Promise.resolve([{ module_id: "m1", order_index: 0 }]);
      if (endpoint === "course_modules" && opts?.method === "POST")
        return Promise.reject(new Error("API Error 403: {}"));
      return Promise.resolve([]);
    });
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    const second = useProfessorCourses(profile);
    expect(await second.duplicateCourse({ id: "c1", title: "Neuro" })).toBe(
      false
    );
    expect(second.courseNotice.value).toMatch(
      /^The copy was made, but not all of its chapters were added\./
    );
    expect(alert).not.toHaveBeenCalled();
  });
});
