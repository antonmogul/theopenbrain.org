// OPENBRAIN-67: Reset and Solution replace the student's code, so both ask.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";

const lab = vi.hoisted(() => ({ api: null }));
vi.mock("vue-router", () => ({
  useRoute: () => ({ params: { labId: "lab-1" } }),
  useRouter: () => ({ back: vi.fn() }),
}));
vi.mock("@/composables/useCodeLabs", () => ({ useCodeLabs: () => lab.api }));
import LabView from "@/views/LabView.vue";
import ConfirmDialog from "@/components/dashboard/shared/ConfirmDialog.vue";

beforeEach(() => {
  lab.api = {
    currentLab: ref({ id: "lab-1", title: "Spikes", show_solution: true }),
    userCode: ref("print('mine')"),
    executionResult: ref(null),
    loading: ref(false),
    executing: ref(false),
    error: ref(null),
    hasTestCases: ref(false),
    passedAllTests: ref(false),
    bestScore: ref(null),
    loadLab: vi.fn(),
    executeCode: vi.fn(),
    resetCode: vi.fn(),
    showSolution: vi.fn(() => "print('answer')"),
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

describe("LabView", () => {
  it("keeps the student's code until Solution is confirmed", async () => {
    const wrapper = await open();
    await wrapper.get('[data-testid="solution-btn"]').trigger("click");
    expect(lab.api.userCode.value).toBe("print('mine')");
    const dialog = wrapper.findComponent(ConfirmDialog);
    expect(dialog.props("modelValue")).toBe(true);

    dialog.vm.$emit("confirm");
    await flushPromises();
    expect(lab.api.userCode.value).toBe("print('answer')");
  });

  it("keeps the student's code when Reset is cancelled", async () => {
    const wrapper = await open();
    await wrapper.get('[data-testid="reset-btn"]').trigger("click");
    const dialog = wrapper.findComponent(ConfirmDialog);
    dialog.vm.$emit("update:modelValue", false);
    await flushPromises();
    expect(lab.api.resetCode).not.toHaveBeenCalled();

    await wrapper.get('[data-testid="reset-btn"]').trigger("click");
    dialog.vm.$emit("confirm");
    await flushPromises();
    expect(lab.api.resetCode).toHaveBeenCalledTimes(1);
  });

  it("names the back button", async () => {
    const wrapper = await open();
    expect(
      wrapper.get('[data-testid="lab-back-btn"]').attributes("aria-label")
    ).toBe("Back");
  });
});
