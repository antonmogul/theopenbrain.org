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
import {
  Button,
  ErrorState,
  EmptyState,
  FilterChips,
  SearchInput,
} from "@/components/dashboard/shared";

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
  it("links recent chapters directly to the editor and filters title, number and status together", async () => {
    const rows = {
      modules: [
        {
          id: "m1",
          title: "The Retina",
          slug: "retina",
          order_index: 2,
          status: "published",
          updated_at: "2026-12-08",
        },
        {
          id: "m2",
          title: "Memory",
          slug: "memory",
          order_index: 3,
          status: "draft",
          updated_at: "2026-12-09",
        },
      ],
      sections: [{ id: "s1", module_id: "m1" }],
      paragraphs: [{ id: "p1", section_id: "s1", content_text: "A neuron." }],
    };
    authedRequest.mockImplementation(async (endpoint) =>
      endpoint.endsWith("offset=0") ? rows[endpoint.split("?")[0]] || [] : []
    );
    const w = await mountView();
    expect(
      w.findAll(".chapter-link").map((link) => link.attributes("to"))
    ).toEqual(["/dashboard/chapters/memory", "/dashboard/chapters/retina"]);
    expect(w.text()).toContain("1 section · 1 min read");
    state.route.query = { section: "chapters" };
    await flushPromises();
    w.getComponent(SearchInput).vm.$emit("update:modelValue", "2");
    await flushPromises();
    expect(w.findAll(".chapter-card")).toHaveLength(1);
    expect(w.get(".chapter-card").text()).toContain("The Retina");
    w.getComponent(FilterChips).vm.$emit("update:modelValue", "draft");
    await flushPromises();
    expect(w.findAll(".chapter-card")).toHaveLength(0);
    w.getComponent(EmptyState).vm.$emit("action");
    await flushPromises();
    expect(w.findAll(".chapter-card")).toHaveLength(2);
    w.getComponent(SearchInput).vm.$emit("update:modelValue", "MEMO");
    await flushPromises();
    expect(w.get(".chapter-card").text()).toContain("Memory");
  });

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
