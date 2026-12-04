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
