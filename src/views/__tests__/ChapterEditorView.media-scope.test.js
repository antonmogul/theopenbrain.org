// Every media picker inside the chapter editor is told which library rows
// are the chapter's (OPENBRAIN-71): useChapterEditor provides them.
import { describe, expect, it, vi } from "vitest";
import { defineComponent, h, inject, isRef } from "vue";
import { mount, flushPromises } from "@vue/test-utils";

vi.mock("@/services/api/client", () => ({ authedRequest: vi.fn() }));
import { authedRequest } from "@/services/api/client";
import { useChapterEditor } from "@/composables/useChapterEditor";

describe("the editor's media scope", () => {
  it("reaches a picker anywhere under the editor", async () => {
    authedRequest.mockImplementation(async (path) => {
      if (path.startsWith("modules?"))
        return [{ id: "m1", slug: "the-retina", status: "draft" }];
      if (path.startsWith("sections?")) return [{ id: "s1", order_index: 0 }];
      if (path.startsWith("animations?"))
        return [
          { id: "fig", media_type: "lottie" },
          { id: "other", media_type: "lottie" },
        ];
      if (path.startsWith("paragraphs?section_id"))
        return [
          { id: "a", section_id: "s1", order_index: 0, animation_id: "fig" },
        ];
      return [];
    });
    let seen;
    const Picker = defineComponent({
      setup() {
        seen = inject("chapterMediaIds", null);
        return () => h("div");
      },
    });
    const Editor = defineComponent({
      setup() {
        const ed = useChapterEditor("the-retina");
        ed.load();
        return () => h("div", [h(Picker)]);
      },
    });
    const wrapper = mount(Editor);
    await flushPromises();
    expect(isRef(seen)).toBe(true);
    expect([...seen.value]).toEqual(["fig"]);
    wrapper.unmount();
  });

  it("is quiet outside a component", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    useChapterEditor("the-retina");
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
