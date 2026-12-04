// OPENBRAIN-73: a lab that doesn't open says why in plain words. A request
// that failed can be tried again; a lab that isn't there cannot.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";

const lab = vi.hoisted(() => ({ api: null, back: null }));
vi.mock("vue-router", () => ({
  useRoute: () => ({ params: { labId: "lab-1" } }),
  useRouter: () => ({ back: lab.back }),
}));
vi.mock("@/composables/useCodeLabs", () => ({ useCodeLabs: () => lab.api }));
import LabView from "@/views/LabView.vue";

beforeEach(() => {
  lab.back = vi.fn();
  lab.api = {
    currentLab: ref(null),
    userCode: ref(""),
    executionResult: ref(null),
    loading: ref(false),
    executing: ref(false),
    error: ref("We couldn't load this lab."),
    loadFailure: ref("network"),
    hasTestCases: ref(false),
    passedAllTests: ref(false),
    bestScore: ref(null),
    loadLab: vi.fn(),
    executeCode: vi.fn(),
    resetCode: vi.fn(),
    showSolution: vi.fn(),
  };
});

const open = async () => {
  const wrapper = mount(LabView, {
    global: {
      stubs: {
        Teleport: true,
        CodeEditor: true,
        CodeOutput: true,
        TestResults: true,
      },
    },
  });
  await flushPromises();
  return wrapper;
};

describe("LabView, when the lab doesn't open", () => {
  it("says the request failed and tries again on request", async () => {
    const wrapper = await open();
    expect(lab.api.loadLab).toHaveBeenCalledTimes(1);

    const alert = wrapper.get('[data-testid="lab-load-error"]');
    expect(alert.attributes("role")).toBe("alert");
    expect(alert.get("h2").text()).toBe("We couldn't load this lab");
    expect(alert.get("p").text()).toBe("Check your connection and try again.");
    // The page title is no longer "Loading…" for ever.
    expect(wrapper.get("h1").text()).toBe("Lab");

    await wrapper.get('[data-testid="lab-reload"]').trigger("click");
    expect(lab.api.loadLab).toHaveBeenCalledTimes(2);
    expect(lab.api.loadLab).toHaveBeenLastCalledWith("lab-1");
  });

  it("says a lab isn't available, with no Try again", async () => {
    lab.api.error.value = "This lab isn't available.";
    lab.api.loadFailure.value = "missing";
    const wrapper = await open();

    const alert = wrapper.get('[data-testid="lab-load-error"]');
    expect(alert.get("h2").text()).toBe("This lab isn't available");
    expect(alert.get("p").text()).toBe(
      "It may have been removed, or it isn't open to students yet."
    );
    expect(wrapper.find('[data-testid="lab-reload"]').exists()).toBe(false);
  });

  it("always offers the way back", async () => {
    const wrapper = await open();
    const back = wrapper.findAll("button").find((b) => b.text() === "Go back");
    await back.trigger("click");
    expect(lab.back).toHaveBeenCalled();
  });

  it("shows the lab once it has loaded", async () => {
    const wrapper = await open();
    lab.api.error.value = null;
    lab.api.loadFailure.value = null;
    lab.api.currentLab.value = { id: "lab-1", title: "Spikes" };
    await flushPromises();

    expect(wrapper.find('[data-testid="lab-load-error"]').exists()).toBe(false);
    expect(wrapper.get("h1").text()).toBe("Spikes");
  });

  // OPENBRAIN-74: the "isn't available" page offered Reset and Run, with
  // nothing to reset or run.
  it("offers Reset and Run only when there is a lab", async () => {
    const wrapper = await open();
    expect(wrapper.find('[data-testid="reset-btn"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="run-btn"]').exists()).toBe(false);

    lab.api.error.value = null;
    lab.api.loadFailure.value = null;
    lab.api.currentLab.value = { id: "lab-1", title: "Spikes" };
    await flushPromises();
    expect(wrapper.find('[data-testid="reset-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="run-btn"]').exists()).toBe(true);
  });
});
