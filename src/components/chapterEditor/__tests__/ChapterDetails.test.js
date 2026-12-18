import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import ChapterDetails from "../ChapterDetails.vue";
const original = {
  id: "m",
  title: "Vision",
  description: "An introduction",
  authors: [
    {
      name: "A",
      affiliation: "Lab A",
      url: "https://example.invalid",
      photo: "/original.jpg",
    },
  ],
};
function setup() {
  return mount(ChapterDetails, {
    props: { module: structuredClone(original) },
  });
}
describe("chapter details", () => {
  it("preserves local edits when a cover response replaces the module", async () => {
    const w = setup();
    await w.get("#cd-title").setValue("Visual processing");
    await w.get(".cd-author input").setValue("An author");
    await w.setProps({
      module: { ...structuredClone(original), cover_image_url: "/cover.jpg" },
    });
    expect(w.get("#cd-title").element.value).toBe("Visual processing");
    await w.get("form").trigger("submit");
    expect(w.emitted("save")).toEqual([
      [
        {
          title: "Visual processing",
          authors: [{ ...original.authors[0], name: "An author" }],
        },
      ],
    ]);
    await w.setProps({ module: { ...original, ...w.emitted("save")[0][0] } });
    expect(w.emitted("dirty")).toEqual([[true], [false]]);
  });
  it("prevents saving a named affiliation without a name, or a duplicate while busy", async () => {
    const w = setup();
    await w.get(".cd-author input").setValue("");
    await w.get("form").trigger("submit");
    expect(w.emitted("save")).toBeUndefined();
    expect(w.get('[role="status"]').text()).toContain("name");
    await w.get(".cd-author input").setValue("A. B.");
    await w.setProps({ saving: true });
    await w.get("form").trigger("submit");
    expect(w.emitted("save")).toBeUndefined();
    await w.setProps({ saving: false });
    await w.get("#cd-title").trigger("keydown", { key: "s", ctrlKey: true });
    expect(w.emitted("save")).toHaveLength(1);
  });
});
