// OPENBRAIN-73: a dashboard that didn't load must not look like an empty one.
// The professor's overview says its numbers didn't load (zeros would read as
// "no courses yet") and counts quizzes itself; the student's dashboard says
// part of it didn't load. Both offer another go.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reactive, ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";

const state = vi.hoisted(() => ({ auth: null, route: null, push: null }));
vi.mock("@/composables/useAuth", () => ({ useAuth: () => state.auth }));
vi.mock("@/composables/useChapterCatalog", () => ({
  useChapterCatalog: () => ({
    modules: state.catalogModules,
    loaded: state.catalogLoaded,
    fetchCatalog: vi.fn(),
  }),
}));
vi.mock("vue-router", () => ({
  useRoute: () => state.route,
  useRouter: () => ({ push: state.push }),
}));
vi.mock("@/services/api/client", () => ({
  authedRequest: vi.fn(async () => []),
  apiRequest: vi.fn(async () => []),
  get: vi.fn(async () => []),
  post: vi.fn(async () => []),
  patch: vi.fn(async () => []),
  getSession: vi.fn(),
  isApiConfigured: () => true,
}));
// The settings panels reach for supabase-js, which needs a WebSocket here.
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/components/settings/SettingsPanels.vue", () => ({
  default: { template: "<div />" },
}));
import { authedRequest } from "@/services/api/client";
import { dismissNotice, notice } from "@/composables/useNotice";
import ErrorState from "@/components/dashboard/shared/ErrorState.vue";
import StatCard from "@/components/dashboard/shared/StatCard.vue";
import ProgressCard from "@/components/student/ProgressCard.vue";
import StudyStats from "@/components/student/StudyStats.vue";
import ProfessorDashboardView from "../ProfessorDashboardView.vue";
import StudentDashboardView from "../StudentDashboardView.vue";

const Shell = {
  props: ["activeSection", "navItems"],
  emits: ["update:activeSection"],
  template: "<div><slot /></div>",
};
const serverError = () =>
  Object.assign(new Error('API Error 500: {"code":"XX000"}'), { status: 500 });
const RAW = /API Error|XX000/;

let wrapper;
beforeEach(() => {
  vi.clearAllMocks();
  authedRequest.mockResolvedValue([]);
  setActivePinia(createPinia());
  dismissNotice();
  state.route = reactive({ query: {} });
  state.catalogLoaded = ref(true);
  state.catalogModules = ref([]);
  state.push = vi.fn();
  window.scrollTo = vi.fn();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => wrapper?.unmount());

function signIn(role) {
  state.auth = {
    user: ref({ id: `${role}-1`, email: `${role}@example.org` }),
    profile: ref({ id: `${role}-1`, role, full_name: "Sam Reader" }),
    loading: ref(false),
    profileLoading: ref(false),
    isAuthenticated: ref(true),
    signOut: vi.fn(),
  };
}

async function open(view) {
  wrapper = mount(view, {
    global: {
      plugins: [createPinia()],
      stubs: {
        "router-link": true,
        DashboardShell: Shell,
        Teleport: true,
        DecksSection: true,
        SettingsPanels: true,
        TrendingHighlights: true,
        StudyStats: true,
      },
    },
  });
  await flushPromises();
  return wrapper;
}

describe("the professor's overview", () => {
  beforeEach(() => signIn("professor"));

  const stat = (label) =>
    wrapper
      .findAllComponents(StatCard)
      .find((card) => card.props("label") === label)
      ?.props("value");

  it("counts the quizzes without the Quizzes section being opened", async () => {
    authedRequest.mockImplementation(async (endpoint) => {
      if (endpoint.startsWith("courses?professor_id=eq.professor-1"))
        return [{ id: "c1", title: "Vision", professor_id: "professor-1" }];
      if (endpoint === "quizzes?course_id=in.(c1)&select=id")
        return [{ id: "q1" }, { id: "q2" }];
      return [];
    });
    await open(ProfessorDashboardView);

    expect(stat("Quizzes")).toBe(2);
    expect(stat("Active courses")).toBe(1);
    expect(wrapper.find('[data-testid="stats-error"]').exists()).toBe(false);
  });

  it("says the numbers didn't load instead of showing zeros, and tries again", async () => {
    authedRequest.mockRejectedValue(serverError());
    await open(ProfessorDashboardView);

    const failed = wrapper.get('[data-testid="stats-error"]');
    expect(failed.text()).toContain(
      "We couldn't load these numbers. Check your connection and try again."
    );
    expect(failed.text()).not.toMatch(RAW);
    expect(stat("Active courses")).toBeUndefined();

    authedRequest.mockImplementation(async (endpoint) =>
      endpoint.startsWith("courses?professor_id=eq.professor-1")
        ? [{ id: "c1", title: "Vision", professor_id: "professor-1" }]
        : []
    );
    wrapper
      .findAllComponents(ErrorState)
      .find((s) => s.attributes("data-testid") === "stats-error")
      .vm.$emit("retry");
    await flushPromises();

    expect(wrapper.find('[data-testid="stats-error"]').exists()).toBe(false);
    expect(stat("Active courses")).toBe(1);
  });
});

describe("the student's dashboard", () => {
  beforeEach(() => signIn("student"));

  it("shares one paged history across course, resume and seven-day totals", async () => {
    const chapter = {
      id: "m1",
      slug: "vision",
      title: "Vision",
      order_index: 1,
    };
    state.catalogModules.value = [chapter];
    const recent = new Date().toISOString();
    const history = [
      {
        id: "p1",
        module_id: "m1",
        course_id: "a",
        scroll_position: 45,
        last_accessed_at: recent,
        time_spent_seconds: 120,
      },
      {
        id: "p2",
        module_id: "m2",
        course_id: "b",
        is_completed: true,
        last_accessed_at: recent,
        time_spent_seconds: 30,
      },
      {
        id: "p3",
        module_id: "m2",
        course_id: "a",
        is_completed: true,
        last_accessed_at: recent,
        time_spent_seconds: 60,
      },
      {
        id: "p4",
        module_id: "m3",
        course_id: null,
        is_completed: true,
        last_accessed_at: "2001-01-01T00:00:00Z",
        time_spent_seconds: 200,
      },
    ];
    const offsets = [];
    authedRequest.mockImplementation(async (endpoint) => {
      if (endpoint.startsWith("reading_progress?user_id=eq.student-1")) {
        const offset = Number(
          new URLSearchParams(endpoint.split("?")[1]).get("offset")
        );
        offsets.push(offset);
        return history.slice(offset, offset + 2);
      }
      if (endpoint.startsWith("course_enrollments?")) {
        return [
          {
            course: { id: "a", modules: [{ module: chapter, order_index: 1 }] },
          },
        ];
      }
      return [];
    });
    await open(StudentDashboardView);
    expect(offsets).toEqual([0, 2, 4]);
    expect(
      wrapper.getComponent(ProgressCard).props("continueReading")
    ).toMatchObject({
      module: { id: "m1" },
      courseId: "a",
      scrollPosition: 45,
    });
    expect(wrapper.getComponent(StudyStats).props("stats")).toMatchObject({
      modulesCompleted: 1,
      timeSpentThisWeek: 210,
    });
  });

  it("offers a retry when the catalog fails even if progress was fetched", async () => {
    state.route.query = { section: "chapters" };
    state.catalogLoaded.value = false;
    await open(StudentDashboardView);
    const failed = wrapper.getComponent(ErrorState);
    expect(failed.text()).toContain("We couldn’t load your reading progress.");
    state.catalogLoaded.value = true;
    await failed.get("button").trigger("click");
    await flushPromises();
    expect(wrapper.findComponent(ErrorState).exists()).toBe(false);
  });

  function withPractice() {
    const chapter = {
      id: "m1",
      title: "Vision",
      slug: "vision",
      order_index: 2,
    };
    authedRequest.mockImplementation(async (endpoint) => {
      if (endpoint.startsWith("course_enrollments?"))
        return [
          {
            course: {
              id: "c1",
              modules: [{ module: chapter, order_index: 1 }],
            },
          },
        ];
      if (endpoint.startsWith("flashcards?") && endpoint.endsWith("&offset=0"))
        return [
          { id: "f1", module_id: "m1", module: chapter, latest: [] },
          {
            id: "f2",
            module_id: "m1",
            module: chapter,
            latest: [
              { created_at: new Date().toISOString(), interval_days: 23 },
            ],
          },
        ];
      if (endpoint.startsWith("quizzes?is_published=eq.true&module_id=in.(m1)"))
        return [
          {
            id: "q1",
            title: "Vision quiz",
            module_id: "m1",
            module: chapter,
            allow_multiple_attempts: false,
            attempts: [{ score: 3, total_points: 4 }],
          },
        ];
      if (endpoint.startsWith("rpc/quiz_question_counts"))
        return [{ quiz_id: "q1", question_count: 7 }];
      if (endpoint.startsWith("quiz_attempts?"))
        return [
          {
            id: "a1",
            quiz: { title: "Vision quiz" },
            score: 3,
            total_points: 4,
            passed: true,
            completed_at: "2026-11-02T10:00:00Z",
          },
        ];
      return [];
    });
  }

  it("opens the correct course deck and counts only the cards due now", async () => {
    withPractice();
    state.route.query = { section: "flashcards" };
    await open(StudentDashboardView);
    const deck = wrapper.get('[data-testid="flashcard-deck"]');
    expect(authedRequest).toHaveBeenCalledWith(
      expect.stringContaining(
        "latest.student_id=eq.student-1&latest.order=created_at.desc,id.desc&latest.limit=1"
      )
    );
    expect(deck.text()).toContain("Vision");
    expect(deck.text()).toContain("Study deck");
    expect(deck.get(".deck-stats").text()).toContain("Due now1");
    await deck.get('[data-testid="start-flashcards"]').trigger("click");
    expect(state.push).toHaveBeenCalledWith({
      name: "flashcards",
      params: { moduleId: "m1" },
    });
  });

  it("uses the server's question count and earned points, and opens a completed single-attempt result", async () => {
    withPractice();
    state.route.query = { section: "quizzes" };
    await open(StudentDashboardView);
    expect(wrapper.get('[data-testid="quiz-card"]').text()).toContain(
      "7 questions"
    );
    expect(authedRequest).toHaveBeenCalledWith(
      expect.stringContaining(
        "attempts.student_id=eq.student-1&attempts.completed_at=not.is.null"
      )
    );
    expect(wrapper.text()).toContain("Best score · 75%");
    expect(wrapper.text()).toContain("75% · Passed");
    const start = wrapper.get('[data-testid="start-quiz-btn"]');
    expect(start.text()).toContain("View result");
    await start.trigger("click");
    expect(state.push).toHaveBeenCalledWith({
      name: "quiz",
      params: { quizId: "q1" },
    });
  });

  it("says nothing when everything loads, even with nothing in it", async () => {
    await open(StudentDashboardView);
    expect(notice.value).toBeNull();
  });

  it("says part of it didn't load, in plain words, and loads again on Try again", async () => {
    authedRequest.mockRejectedValue(serverError());
    await open(StudentDashboardView);

    expect(notice.value).toMatchObject({ error: true });
    expect(notice.value.message).toBe(
      "Part of your dashboard didn't load, so some lists may look empty. Check your connection and try again."
    );
    expect(notice.value.message).not.toMatch(RAW);
    expect(notice.value.action.label).toBe("Try again");

    // The second go works: the notice is not raised again.
    authedRequest.mockImplementation(async () => []);
    const calls = authedRequest.mock.calls.length;
    const retry = notice.value.action.run;
    dismissNotice();
    await retry();
    await flushPromises();

    expect(authedRequest.mock.calls.length).toBeGreaterThan(calls);
    expect(notice.value).toBeNull();
  });
});
