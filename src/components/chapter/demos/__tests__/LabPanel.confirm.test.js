// OPENBRAIN-74: Reset and Solution replace the student's code, so both ask,
// inside the panel (it lives in DemoModal, above the app's own dialog) and
// never through a browser box.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";

const lab = vi.hoisted(() => ({ api: null }));
vi.mock("@/composables/useCodeLabs", () => ({ useCodeLabs: () => lab.api }));
import LabPanel from "../LabPanel.vue";

let wrapper;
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
afterEach(() => wrapper?.unmount());

const open = async () => {
  wrapper = mount(LabPanel, {
    props: { labId: "lab-1" },
    attachTo: document.body,
    global: {
      stubs: { CodeEditor: true, CodeOutput: true, TestResults: true },
    },
  });
  await flushPromises();
  return wrapper;
};
const pressed = (label) =>
  wrapper.findAll("button").find((b) => b.text() === label);
const question = () => wrapper.find('[data-testid="lab-confirm"]');

describe("LabPanel", () => {
  it("asks before Reset, in the panel and not in a browser box", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    await open();
    await pressed("Reset").trigger("click");
    await flushPromises();

    expect(confirm).not.toHaveBeenCalled();
    expect(lab.api.resetCode).not.toHaveBeenCalled();
    expect(question().attributes("role")).toBe("alertdialog");
    expect(question().text()).toContain("Start again?");
    expect(question().text()).toContain("What you have written is lost.");
    // The safe answer has the focus.
    expect(document.activeElement).toBe(pressed("Keep my code").element);

    await pressed("Reset my code").trigger("click");
    await flushPromises();
    expect(lab.api.resetCode).toHaveBeenCalledTimes(1);
    expect(question().exists()).toBe(false);
    expect(document.activeElement).toBe(pressed("Reset").element);
  });

  it("keeps the student's code until Solution is confirmed", async () => {
    await open();
    await pressed("Solution").trigger("click");
    await flushPromises();

    expect(lab.api.userCode.value).toBe("print('mine')");
    expect(question().text()).toContain("Show the solution?");

    await pressed("Show solution").trigger("click");
    await flushPromises();
    expect(lab.api.userCode.value).toBe("print('answer')");
    expect(question().exists()).toBe(false);
  });

  it("Keep my code changes nothing and gives the focus back", async () => {
    await open();
    await pressed("Solution").trigger("click");
    await flushPromises();
    await pressed("Keep my code").trigger("click");
    await flushPromises();

    expect(lab.api.showSolution).not.toHaveBeenCalled();
    expect(lab.api.userCode.value).toBe("print('mine')");
    expect(question().exists()).toBe(false);
    expect(document.activeElement).toBe(pressed("Solution").element);
  });

  it("Escape answers the question and is not passed on to the modal", async () => {
    await open();
    const onWindow = vi.fn();
    window.addEventListener("keydown", onWindow);
    await pressed("Reset").trigger("click");
    await flushPromises();
    await pressed("Keep my code").trigger("keydown", { key: "Escape" });
    await flushPromises();
    window.removeEventListener("keydown", onWindow);

    expect(question().exists()).toBe(false);
    expect(lab.api.resetCode).not.toHaveBeenCalled();
    // DemoModal closes on an Escape that reaches the window.
    expect(onWindow).not.toHaveBeenCalled();
  });
});
