// The Chapter Wizard's third step (OPENBRAIN-72): every section's title box
// and its three buttons say which section they act on, and a count of one
// is not "1 paragraphs".
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import WizardStepStructure from "../WizardStepStructure.vue";

const sections = [
  { title: "Anatomy", paragraphs: [{ content: "Three lobes." }] },
  {
    title: "Function",
    paragraphs: [{ content: "It tunes." }, { content: "It learns." }],
  },
];

describe("WizardStepStructure", () => {
  it("names each section's title box", () => {
    const w = mount(WizardStepStructure, { props: { sections } });
    const names = w
      .findAll(".section-title-input")
      .map((i) => i.attributes("aria-label"));
    expect(names).toEqual(["Section 1 title", "Section 2 title"]);
  });

  it("names the move and delete buttons after their section", () => {
    const w = mount(WizardStepStructure, { props: { sections } });
    const names = w.findAll(".icon-btn").map((b) => b.attributes("aria-label"));
    expect(names).toEqual([
      "Move section 1, Anatomy, up",
      "Move section 1, Anatomy, down",
      "Delete section 1, Anatomy",
      "Move section 2, Function, up",
      "Move section 2, Function, down",
      "Delete section 2, Function",
    ]);
  });

  it("counts one paragraph as one", () => {
    const w = mount(WizardStepStructure, { props: { sections } });
    const counts = w
      .findAll(".paragraph-count")
      .map((c) => c.text().replace(/\s+/g, " "));
    expect(counts).toEqual(["1 paragraph", "2 paragraphs"]);
  });

  it("still moves a section when its button is pressed", async () => {
    const w = mount(WizardStepStructure, { props: { sections } });
    await w.findAll(".icon-btn")[1].trigger("click");
    const [moved] = w.emitted("update:sections")[0];
    expect(moved.map((s) => s.title)).toEqual(["Function", "Anatomy"]);
  });
});
