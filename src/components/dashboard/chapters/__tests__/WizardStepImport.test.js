import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import WizardStepImport from "../WizardStepImport.vue";

const parser = vi.hoisted(() => ({
  parseMarkdown: vi.fn(),
  autoParse: vi.fn(),
  parseDocx: vi.fn(),
  parseBibFile: vi.fn(),
}));
vi.mock("@/composables/useContentParser", () => ({
  useContentParser: () => parser,
}));
vi.mock("@/composables/useBibParser", () => ({ useBibParser: () => parser }));
const sections = [
  { title: "Vision", paragraphs: [{ content: "The retina." }] },
];
const upload = async (w, method, file) => {
  const control = w.findAll('[role="radio"]').find((r) => r.text() === method);
  await control.trigger("click");
  const input = w.get("input[type=file]");
  Object.defineProperty(input.element, "files", {
    value: [file],
    configurable: true,
  });
  await input.trigger("change");
  await flushPromises();
};

describe("chapter import", () => {
  beforeEach(() => vi.resetAllMocks());

  it("requires parsing new paste edits before going forward, without losing text on tab changes", async () => {
    parser.autoParse.mockResolvedValue({ sections });
    const w = mount(WizardStepImport);
    expect(w.vm.ready).toBe(false);
    const text = "## Vision\n\nThe retina.";
    await w.get("textarea").setValue(text);
    await w.get(".parse-btn").trigger("click");
    await flushPromises();
    expect(parser.autoParse).toHaveBeenCalledWith(text);
    await w.setProps({ sections: w.emitted("update:sections")[0][0] });
    expect(w.vm.ready).toBe(true);
    await w.get("textarea").setValue(text + " More.");
    expect(w.vm.ready).toBe(false);
    await w.findAll('[role="radio"]')[1].trigger("click");
    await w.findAll('[role="radio"]')[0].trigger("click");
    expect(w.get("textarea").element.value).toBe(text + " More.");
    expect(w.vm.ready).toBe(false);
  });

  it("keeps the last successful file if a replacement is unreadable or empty", async () => {
    const w = mount(WizardStepImport);
    parser.parseMarkdown.mockResolvedValue({ sections });
    await upload(w, "Markdown", {
      name: "chapter.md",
      text: async () => "## Vision",
    });
    expect(parser.parseMarkdown).toHaveBeenCalledWith("## Vision");
    await w.setProps({ sections: w.emitted("update:sections")[0][0] });
    parser.parseDocx
      .mockRejectedValueOnce(new Error("Damaged file"))
      .mockResolvedValueOnce({ sections: [] });
    const doc = { name: "chapter.docx" };
    await upload(w, "Word", doc);
    expect(parser.parseDocx).toHaveBeenCalledWith(doc);
    expect(w.get('[role="alert"]').text()).toContain("Damaged file");
    await upload(w, "Word", doc);
    expect(w.get('[role="alert"]').text()).toContain("No sections found");
    expect(w.emitted("update:sections")).toHaveLength(1);
    expect(w.vm.ready).toBe(true);
  });

  it("imports a bibliography independently and never counts it as chapter text", async () => {
    const w = mount(WizardStepImport);
    const references = [{ title: "Reference" }];
    parser.parseBibFile.mockResolvedValue(references);
    await upload(w, "Bibliography", { name: "works.ris" });
    expect(w.emitted("update:references")).toEqual([[references]]);
    expect(w.emitted("update:sections")).toBeUndefined();
    await w.setProps({ references });
    expect(w.vm.ready).toBe(false);
    expect(w.get('[role="status"]').text()).toContain("1 reference");
    await w.setProps({ sections });
    expect(w.vm.ready).toBe(true);
  });

  it("allows one import at a time and holds the next step while reading", async () => {
    let finish;
    const w = mount(WizardStepImport, { props: { sections } });
    parser.parseDocx.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    await upload(w, "Word", { name: "new.docx" });
    expect(w.vm.ready).toBe(false);
    expect(w.get("input[type=file]").element.disabled).toBe(true);
    await upload(w, "Word", { name: "second.docx" });
    expect(parser.parseDocx).toHaveBeenCalledTimes(1);
    finish({ sections });
    await flushPromises();
    expect(w.vm.ready).toBe(true);
    expect(w.emitted("update:sections")).toHaveLength(1);
  });
});
