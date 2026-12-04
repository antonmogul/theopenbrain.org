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
  setActivePinia(createPinia());
  dismissNotice();
  state.route = reactive({ query: {} });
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
