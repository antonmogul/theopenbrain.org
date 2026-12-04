// OPENBRAIN-74: a title's link address is typed into a field under the
// block, as in the chapter editor (OPENBRAIN-71). It was a browser prompt.
import { afterEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import EditableBlock from "../EditableBlock.vue";

let wrapper;
afterEach(() => wrapper?.unmount());

async function editing(content = "Retinal circuits") {
  wrapper = mount(EditableBlock, {
    props: {
      content,
      paragraphId: "title-1",
      isCreator: true,
      tag: "h2",
    },
    attachTo: document.body,
  });
  await wrapper.get(".edit-indicator").trigger("click");
  await flushPromises();
  return wrapper;
}
const tiptap = () =>
  wrapper.findComponent({ name: "EditorContent" }).props().editor;
const linkButton = () => wrapper.get('button[aria-label="Link"]');
const form = () => wrapper.find("form.editable-link");

describe("EditableBlock link field", () => {
  it("asks for the words first, in the page", async () => {
    const prompt = vi.spyOn(window, "prompt").mockReturnValue("https://x.org");
    await editing();
    tiptap().commands.setTextSelection(3);
    await linkButton().trigger("mousedown");
    await flushPromises();

    expect(prompt).not.toHaveBeenCalled();
    expect(form().exists()).toBe(false);
    expect(wrapper.get('[role="status"]').text()).toBe(
      "Select the words that should become a link."
    );
  });

  it("opens a labelled field for the selected words and links them", async () => {
    const prompt = vi.spyOn(window, "prompt").mockReturnValue(null);
    await editing();
    tiptap().commands.selectAll();
    await linkButton().trigger("mousedown");
    await flushPromises();

    expect(prompt).not.toHaveBeenCalled();
    expect(linkButton().attributes("aria-expanded")).toBe("true");
    const input = form().get("input");
    expect(form().get("label").attributes("for")).toBe(input.attributes("id"));
    expect(document.activeElement).toBe(input.element);

    // A bare site gets https://, as in the chapter editor.
    await input.setValue("example.org/retina");
    await form().trigger("submit");
    await flushPromises();

    expect(form().exists()).toBe(false);
    expect(tiptap().getHTML()).toContain('href="https://example.org/retina"');
  });

  it("refuses an unsafe address and says why, keeping what was typed", async () => {
    await editing();
    tiptap().commands.selectAll();
    await linkButton().trigger("mousedown");
    await flushPromises();
    await form().get("input").setValue("javascript:alert(1)");
    await form().trigger("submit");
    await flushPromises();

    expect(form().get('[role="alert"]').text()).toContain(
      "That kind of address can't be a link here."
    );
    expect(form().get("input").attributes("aria-invalid")).toBe("true");
    expect(form().get("input").element.value).toBe("javascript:alert(1)");
    expect(tiptap().getHTML()).not.toContain("href");
  });

  it("offers Remove link on words that are already a link", async () => {
    await editing('<a href="https://example.org">Retinal</a> circuits');
    tiptap().commands.setTextSelection(3);
    await linkButton().trigger("mousedown");
    await flushPromises();

    expect(form().get("input").element.value).toBe("https://example.org");
    const remove = form()
      .findAll("button")
      .find((b) => b.text() === "Remove link");
    await remove.trigger("click");
    await flushPromises();
    expect(tiptap().getHTML()).not.toContain("href");
    expect(form().exists()).toBe(false);
  });

  it("Escape in the field closes the field, not the editor", async () => {
    await editing();
    tiptap().commands.selectAll();
    await linkButton().trigger("mousedown");
    await flushPromises();
    await form().get("input").trigger("keydown", { key: "Escape" });
    await flushPromises();

    expect(form().exists()).toBe(false);
    expect(wrapper.find(".editable-toolbar").exists()).toBe(true);
  });
});
