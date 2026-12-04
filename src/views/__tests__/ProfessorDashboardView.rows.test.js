// OPENBRAIN-67: course rows name their course (the row component was used
// without being imported, so rows were a badge and nothing else), and the
// things that are not built yet are not offered.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";

const state = vi.hoisted(() => ({ auth: null, push: vi.fn() }));
vi.mock("@/composables/useAuth", () => ({ useAuth: () => state.auth }));
vi.mock("vue-router", () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: state.push }),
}));
vi.mock("@/services/api/client", () => ({
  authedRequest: vi.fn(),
  getSession: vi.fn(),
}));
import { authedRequest } from "@/services/api/client";
import ProfessorDashboardView from "../ProfessorDashboardView.vue";

const MINE = {
  id: "course-1",
  title: "Vision, from eye to cortex",
  professor_id: "prof-1",
  is_published: true,
};
const THEIRS = {
  id: "course-2",
  title: "Memory and attention",
  professor_id: "prof-2",
  is_published: true,
  profiles: { full_name: "Dr Ada Byron", institution: "McGill" },
};

const Shell = {
  props: ["activeSection"],
  emits: ["update:activeSection"],
  template: "<div><slot /></div>",
};

let wrapper;
beforeEach(() => {
  vi.clearAllMocks();
  state.auth = {
    user: ref({ id: "prof-1", email: "prof@example.org" }),
    profile: ref({ id: "prof-1", role: "professor", full_name: "Prof One" }),
    loading: ref(false),
    profileLoading: ref(false),
    isAuthenticated: ref(true),
    signOut: vi.fn(),
  };
  authedRequest.mockImplementation(async (endpoint) => {
    if (endpoint.startsWith("courses?") && endpoint.includes("neq.prof-1"))
      return [THEIRS];
    if (endpoint.startsWith("courses?")) return [MINE];
    return [];
  });
});
afterEach(() => wrapper?.unmount());

async function open(section) {
  wrapper = mount(ProfessorDashboardView, {
    global: {
      stubs: { "router-link": true, DashboardShell: Shell, Teleport: true },
    },
  });
  await flushPromises();
  if (section) {
    wrapper.findComponent(Shell).vm.$emit("update:activeSection", section);
    await flushPromises();
  }
  return wrapper;
}

describe("professor dashboard", () => {
  it("names each course in Recent courses", async () => {
    await open();
    expect(wrapper.text()).toContain("Vision, from eye to cortex");
  });

  it("shows other professors' courses as a preview with no Clone", async () => {
    await open("collaboration");
    expect(wrapper.text()).toContain("Memory and attention");
    expect(wrapper.text()).toContain("Dr Ada Byron");
    const labels = wrapper.findAll("button").map((b) => b.text());
    expect(labels).not.toContain("Clone");
    expect(authedRequest.mock.calls.some(([, o]) => o?.method === "POST")).toBe(
      false
    );
  });

  it("offers only the fields a course really saves", async () => {
    await open("courses");
    const newCourse = wrapper
      .findAll("button")
      .find((b) => b.text() === "New course");
    await newCourse.trigger("click");
    const text = wrapper.text();
    expect(text).toContain("Course title");
    expect(text).not.toContain("Course type");
    expect(text).not.toContain("Welcome message");
  });

  it("invites by the enrolment link only", async () => {
    await open("students");
    const invite = wrapper
      .findAll("button")
      .find((b) => b.text() === "Invite students");
    await invite.trigger("click");
    await flushPromises();
    expect(wrapper.get('[data-testid="invite-url"]').element.value).toMatch(
      /\/enroll\/course-1$/
    );
    expect(wrapper.text()).not.toContain("Access code");
    expect(wrapper.text()).not.toContain("Email invitation");
  });

  describe("deleting a course (OPENBRAIN-73)", () => {
    const pressed = (label) =>
      wrapper.findAll("button").find((b) => b.text() === label);
    const writes = () => authedRequest.mock.calls.filter(([, o]) => o?.method);

    beforeEach(() => {
      authedRequest.mockImplementation(async (endpoint, options) => {
        if (endpoint === "rpc/delete_course")
          return { course_id: MINE.id, title: MINE.title, students: 2 };
        if (options?.method) return [];
        if (endpoint.startsWith("courses?")) return [MINE];
        if (endpoint.startsWith("course_enrollments?"))
          return [{ id: "e1" }, { id: "e2" }];
        return [];
      });
    });

    it("asks in the dashboard's own dialog, and says who and what goes with it", async () => {
      const confirm = vi.spyOn(window, "confirm");
      await open("courses");
      await pressed("Delete").trigger("click");
      await flushPromises();
      expect(confirm).not.toHaveBeenCalled();
      const dialog = wrapper.get('[role="dialog"]');
      expect(dialog.text()).toContain("Delete “Vision, from eye to cortex”?");
      expect(dialog.text()).toContain(
        "Its 2 students will be removed from it."
      );
      expect(dialog.text()).toContain("This can't be undone.");
      // Nothing is deleted by asking.
      expect(writes()).toHaveLength(0);
    });

    it("deletes nothing on Cancel", async () => {
      await open("courses");
      await pressed("Delete").trigger("click");
      await flushPromises();
      await pressed("Cancel").trigger("click");
      await flushPromises();
      expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
      expect(writes()).toHaveLength(0);
    });

    it("deletes in one request on Delete course, closes, and says what happened", async () => {
      await open("courses");
      await pressed("Delete").trigger("click");
      await flushPromises();
      await pressed("Delete course").trigger("click");
      await flushPromises();
      expect(writes().map(([endpoint]) => endpoint)).toEqual([
        "rpc/delete_course",
      ]);
      expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
      expect(wrapper.get('[data-testid="course-done"]').text()).toBe(
        "“Vision, from eye to cortex” was deleted: 2 students removed."
      );
    });

    it("says in plain words when the delete fails, with no raw reply", async () => {
      authedRequest.mockImplementation(async (endpoint, options) => {
        if (options?.method)
          throw Object.assign(new Error('API Error 500: {"message":"x"}'), {
            status: 500,
            response: '{"message":"x"}',
          });
        if (endpoint.startsWith("courses?")) return [MINE];
        return [];
      });
      await open("courses");
      await pressed("Delete").trigger("click");
      await flushPromises();
      await pressed("Delete course").trigger("click");
      await flushPromises();
      const notice = wrapper.get('[data-testid="course-notice"]');
      expect(notice.attributes("role")).toBe("alert");
      expect(notice.text()).toBe(
        "The course wasn't deleted. Nothing was removed. Try again."
      );
      expect(wrapper.text()).not.toMatch(/API Error|500/);
      expect(wrapper.text()).toContain("Vision, from eye to cortex");
    });
  });

  describe("adding chapters to a course (OPENBRAIN-73)", () => {
    const pressed = (label) =>
      wrapper.findAll("button").find((b) => b.text() === label);
    const posts = () =>
      authedRequest.mock.calls.filter(([, o]) => o?.method === "POST");
    const CHAPTERS = [
      { id: "mA", title: "History", slug: "history", order_index: 1 },
      { id: "mB", title: "The Retina", slug: "the-retina", order_index: 2 },
    ];
    let inCourse;

    beforeEach(() => {
      inCourse = [];
      authedRequest.mockImplementation(async (endpoint, options) => {
        if (options?.method === "POST") return [];
        if (endpoint.startsWith("modules?")) return CHAPTERS;
        if (endpoint.startsWith("course_modules?course_id=eq."))
          return inCourse;
        if (endpoint.startsWith("courses?")) return [MINE];
        return [];
      });
    });

    const tick = async (index) => {
      await wrapper
        .findAll('.mod-check input[type="checkbox"]')
        [index].trigger("change");
      await flushPromises();
    };

    it("adds the ticked chapter to the course in the select, and says so", async () => {
      const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
      await open("library");
      // The first course is already chosen: there is no empty option.
      expect(wrapper.get("#target-course").element.value).toBe(MINE.id);
      await tick(0);
      await pressed("Add to course").trigger("click");
      await flushPromises();

      expect(posts()).toHaveLength(1);
      expect(posts()[0][0]).toBe("course_modules");
      expect(JSON.parse(posts()[0][1].body)).toMatchObject({
        course_id: MINE.id,
        module_id: "mA",
        order_index: 0,
      });
      const done = wrapper.get('[data-testid="library-done"]');
      expect(done.attributes("role")).toBe("status");
      expect(done.text()).toBe(
        "Added “History” to “Vision, from eye to cortex”."
      );
      expect(alert).not.toHaveBeenCalled();
    });

    it("says a chapter was already in the course instead of a 409", async () => {
      inCourse = [{ module_id: "mB", order_index: 0 }];
      await open("library");
      await tick(1);
      await pressed("Add to course").trigger("click");
      await flushPromises();

      expect(posts()).toHaveLength(0);
      expect(wrapper.get('[data-testid="library-done"]').text()).toBe(
        "“The Retina” was already in “Vision, from eye to cortex”."
      );
      expect(wrapper.text()).not.toMatch(/409|API Error/);
    });

    it("says in the page when the database refuses", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      authedRequest.mockImplementation(async (endpoint, options) => {
        if (options?.method === "POST")
          throw Object.assign(new Error("API Error 403"), {
            status: 403,
            response: '{"code":"42501","message":"row-level security"}',
          });
        if (endpoint.startsWith("modules?")) return CHAPTERS;
        if (endpoint.startsWith("courses?")) return [MINE];
        return [];
      });
      await open("library");
      await tick(0);
      await pressed("Add to course").trigger("click");
      await flushPromises();

      const notice = wrapper.get('[data-testid="library-notice"]');
      expect(notice.attributes("role")).toBe("alert");
      expect(notice.text()).toContain("The database didn't allow it.");
      expect(wrapper.text()).not.toMatch(/API Error|403|42501/);
    });
  });

  describe("deleting a quiz (OPENBRAIN-73)", () => {
    const pressed = (label) =>
      wrapper.findAll("button").find((b) => b.text() === label);
    const writes = () => authedRequest.mock.calls.filter(([, o]) => o?.method);
    const QUIZ = { id: "q1", title: "Week 3 quiz", course_id: MINE.id };

    beforeEach(() => {
      authedRequest.mockImplementation(async (endpoint, options) => {
        if (options?.method === "DELETE") return [QUIZ];
        if (endpoint.startsWith("quizzes?")) return [QUIZ];
        if (endpoint.startsWith("quiz_attempts?"))
          return [
            { status: "completed", score: 8, total_points: 10 },
            { status: "completed", score: 6, total_points: 10 },
          ];
        if (endpoint.startsWith("quiz_questions?"))
          return [{ id: "a" }, { id: "b" }, { id: "c" }];
        if (endpoint.startsWith("courses?")) return [MINE];
        return [];
      });
    });

    it("asks in the dashboard's own dialog and says what goes with it", async () => {
      const confirm = vi.spyOn(window, "confirm");
      await open("assessments");
      await pressed("Delete").trigger("click");
      await flushPromises();

      expect(confirm).not.toHaveBeenCalled();
      const dialog = wrapper.get('[role="dialog"]');
      expect(dialog.text()).toContain("Delete “Week 3 quiz”?");
      expect(dialog.text()).toContain("Its 3 questions will be deleted.");
      expect(dialog.text()).toContain(
        "Students have taken it 2 times: those attempts and their scores are deleted too."
      );
      expect(dialog.text()).toContain("This can't be undone.");
      expect(writes()).toHaveLength(0);
    });

    it("deletes nothing on Cancel", async () => {
      await open("assessments");
      await pressed("Delete").trigger("click");
      await flushPromises();
      await pressed("Cancel").trigger("click");
      await flushPromises();
      expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
      expect(writes()).toHaveLength(0);
    });

    it("deletes the quiz in one request and says so", async () => {
      await open("assessments");
      await pressed("Delete").trigger("click");
      await flushPromises();
      await pressed("Delete quiz").trigger("click");
      await flushPromises();

      expect(writes().map(([endpoint]) => endpoint)).toEqual([
        "quizzes?id=eq.q1",
      ]);
      expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
      expect(wrapper.get('[data-testid="assessment-done"]').text()).toBe(
        "“Week 3 quiz” was deleted."
      );
    });
  });

  // The database answers 200 with no rows when its row rules filter a write
  // out or the quiz is gone; that used to close the form as if it had saved.
  describe("a quiz save that changes no row (OPENBRAIN-74)", () => {
    const pressed = (label) =>
      wrapper.findAll("button").find((b) => b.text() === label);
    const QUIZ = { id: "q1", title: "Week 3 quiz", course_id: MINE.id };

    it("keeps the form open with what was typed, and says so where it is seen", async () => {
      const intoView = vi.fn();
      Element.prototype.scrollIntoView = intoView;
      authedRequest.mockImplementation(async (endpoint, options) => {
        if (options?.method) return [];
        if (endpoint.startsWith("quizzes?")) return [QUIZ];
        if (endpoint.startsWith("courses?")) return [MINE];
        return [];
      });
      await open("assessments");
      await pressed("Edit").trigger("click");
      await wrapper.get(".form-stack input").setValue("Week 3 quiz, revised");
      await pressed("Save changes").trigger("click");
      await flushPromises();

      const notice = wrapper.get('[data-testid="assessment-notice"]');
      expect(notice.attributes("role")).toBe("alert");
      expect(notice.text()).toContain("Nothing was saved");
      expect(pressed("Save changes")).toBeTruthy();
      expect(wrapper.get(".form-stack input").element.value).toBe(
        "Week 3 quiz, revised"
      );
      expect(intoView).toHaveBeenCalledWith({ block: "nearest" });
      delete Element.prototype.scrollIntoView;
    });
  });

  it("names its bare selects for screen readers", async () => {
    await open("students");
    expect(
      wrapper.findAll("select").every((s) => s.attributes("aria-label"))
    ).toBe(true);
    wrapper.unmount();
    await open("library");
    expect(wrapper.get("#target-course").attributes("aria-label")).toBe(
      "Course to add the chapters to"
    );
  });
});
