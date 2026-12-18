// OPENBRAIN-73 (P7): the professor and student dashboards keep their section
// in the address bar, as the creator dashboard does, so a reload, Back and a
// link all land on the section and not on the overview.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reactive, ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";

const state = vi.hoisted(() => ({ auth: null, route: null, push: null }));
vi.mock("@/composables/useAuth", () => ({ useAuth: () => state.auth }));
vi.mock("@/composables/useChapterCatalog", () => ({
  useChapterCatalog: () => ({
    modules: ref([]),
    loaded: ref(true),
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
import ProfessorDashboardView from "../ProfessorDashboardView.vue";
import StudentDashboardView from "../StudentDashboardView.vue";

// The shell shows which section is active and lets the test press a nav item.
const Shell = {
  props: ["activeSection", "navItems"],
  emits: ["update:activeSection"],
  template: '<div :data-active="activeSection"><slot /></div>',
};

let wrapper;
beforeEach(() => {
  vi.clearAllMocks();
  setActivePinia(createPinia());
  state.route = reactive({ query: {} });
  state.push = vi.fn(({ query }) => {
    state.route.query = query;
  });
  window.scrollTo = vi.fn();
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
const active = () => wrapper.findComponent(Shell).props("activeSection");
const go = async (section) => {
  wrapper.findComponent(Shell).vm.$emit("update:activeSection", section);
  await flushPromises();
};

describe.each([
  ["professor", ProfessorDashboardView, "students", "Enrolled students"],
  ["student", StudentDashboardView, "quizzes", "Quizzes"],
])("the %s dashboard", (role, view, section, heading) => {
  beforeEach(() => signIn(role));

  it("opens on the overview at the bare address", async () => {
    await open(view);
    expect(active()).toBe("dashboard");
    expect(state.push).not.toHaveBeenCalled();
  });

  it("opens on the section in the address, as after a reload", async () => {
    state.route.query = { section };
    await open(view);
    expect(active()).toBe(section);
    expect(wrapper.text()).toContain(heading);
    expect(state.push).not.toHaveBeenCalled();
  });

  it("opens on the overview for a section it doesn't have", async () => {
    state.route.query = { section: "no-such-section" };
    await open(view);
    expect(active()).toBe("dashboard");
  });

  it("puts the section in the address on a nav click, and takes it out for the overview", async () => {
    await open(view);
    await go(section);
    expect(state.push).toHaveBeenLastCalledWith({ query: { section } });
    expect(active()).toBe(section);
    await go("dashboard");
    expect(state.push).toHaveBeenLastCalledWith({ query: {} });
  });

  it("follows Back to the section before", async () => {
    await open(view);
    await go(section);
    state.route.query = {}; // Back
    await flushPromises();
    expect(active()).toBe("dashboard");
    state.route.query = { section }; // Forward
    await flushPromises();
    expect(active()).toBe(section);
    // The router moved; the page did not push again.
    expect(state.push).toHaveBeenCalledTimes(1);
  });
});

describe("the professor dashboard on arrival", () => {
  beforeEach(() => signIn("professor"));
  const asked = (start) =>
    authedRequest.mock.calls.some(([endpoint]) => endpoint.startsWith(start));

  it("fetches what the section in the address shows", async () => {
    state.route.query = { section: "library" };
    await open(ProfessorDashboardView);
    expect(asked("modules?status=eq.published")).toBe(true);
  });

  it("still fetches the courses every section leans on", async () => {
    state.route.query = { section: "analytics" };
    await open(ProfessorDashboardView);
    expect(asked("courses?professor_id=eq.professor-1")).toBe(true);
  });

  it("keeps the deck editor's way back: ?section=lectures", async () => {
    state.route.query = { section: "lectures" };
    await open(ProfessorDashboardView);
    expect(active()).toBe("lectures");
  });
});
