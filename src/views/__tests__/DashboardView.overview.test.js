// OPENBRAIN-67: the overview's "+ New quiz" opened the quiz form without
// clearing it, so it showed the last quiz that had been edited.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reactive, ref } from "vue";
import { flushPromises, shallowMount } from "@vue/test-utils";

const state = vi.hoisted(() => ({ auth: null, route: null, push: vi.fn() }));
vi.mock("@/composables/useAuth", () => ({ useAuth: () => state.auth }));
vi.mock("vue-router", () => ({
  useRoute: () => state.route,
  useRouter: () => ({ push: state.push }),
}));
vi.mock("@/services/api/client", () => ({
  authedRequest: vi.fn(),
  getSession: vi.fn(),
}));
import { authedRequest } from "@/services/api/client";
import DashboardView from "../DashboardView.vue";
import QuizzesSection from "@/components/dashboard/sections/QuizzesSection.vue";
import { Button, ErrorState } from "@/components/dashboard/shared";

let wrapper;
beforeEach(() => {
  vi.clearAllMocks();
  state.auth = {
    user: ref({ id: "creator" }),
    profile: ref({ id: "creator", role: "creator" }),
    loading: ref(false),
    profileLoading: ref(false),
    isAuthenticated: ref(true),
  };
  state.route = reactive({ query: {} });
  state.push.mockImplementation(async (target) => {
    state.route.query = target.query || {};
  });
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  authedRequest.mockResolvedValue([]);
});
afterEach(() => {
  wrapper?.unmount();
  vi.restoreAllMocks();
});

const mountView = async () => {
  wrapper = shallowMount(DashboardView, {
    global: {
      renderStubDefaultSlot: true,
      stubs: {
        "router-link": true,
        DashboardShell: { template: "<div><slot /></div>" },
        StatCard: { template: "<div />" },
      },
    },
  });
  await flushPromises();
  return wrapper;
};

describe("creator dashboard overview", () => {
  it("opens an empty form from “+ New quiz”, whatever was edited last", async () => {
    state.route.query = { section: "quizzes" };
    await mountView();
    const section = () => wrapper.findComponent(QuizzesSection);
    section().vm.$emit("open-quiz", { id: "q1", title: "Old quiz" });
    await flushPromises();
    expect(section().props("quizForm").title).toBe("Old quiz");
    section().vm.$emit("close-quiz");

    state.route.query = {};
    await flushPromises();
    const newQuiz = wrapper
      .findAllComponents(Button)
      .find((b) => b.text().includes("New quiz"));
    newQuiz.vm.$emit("click");
    await flushPromises();

    expect(section().exists()).toBe(true);
    expect(section().props("showQuizEditor")).toBe(true);
    expect(section().props("editingQuiz")).toBe(null);
    expect(section().props("quizForm").title).toBe("");
  });

  it("says in plain words when the chapters fail to load", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    authedRequest.mockImplementation(async (endpoint) => {
      if (endpoint.startsWith("modules?"))
        throw new Error('API Error 500: {"message":"upstream"}');
      return [];
    });
    state.route.query = { section: "chapters" };
    await mountView();
    const messages = wrapper
      .findAllComponents(ErrorState)
      .map((e) => e.props("message"));
    expect(messages).toContain(
      "We couldn't load the chapters. Check your connection and try again."
    );
    expect(messages.join(" ")).not.toContain("API Error");
  });
});
