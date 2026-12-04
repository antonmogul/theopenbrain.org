// OPENBRAIN-71 (E7): a link's address is typed into a field under the
// toolbar, not a browser prompt; what a button needs first is said in the
// editor, not a browser alert; and the toolbar works from the keyboard.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import ParagraphEditor from "../ParagraphEditor.vue";

let wrapper;
let editor;
beforeEach(() => {
  vi.spyOn(window, "prompt").mockImplementation(() => {
    throw new Error("a browser prompt was opened");
  });
  vi.spyOn(window, "alert").mockImplementation(() => {
    throw new Error("a browser alert was opened");
  });
});
afterEach(() => {
  wrapper?.unmount();
  vi.restoreAllMocks();
});

async function open(blocks, props = {}) {
  wrapper = mount(ParagraphEditor, {
    attachTo: document.body,
    props: { blocks, ...props },
  });
  await flushPromises();
  // TipTap announces `create` (where the editor takes the focus) from a
  // timer; let it pass so it can't take the focus back mid-test.
  await new Promise((resolve) => setTimeout(resolve, 0));
  editor = wrapper.findComponent({ name: "EditorContent" }).props("editor");
  return editor;
}
const PLAIN = [{ type: "text", content: "Rods and cones." }];
const LINKED = [
  {
    type: "text",
    content: 'See <a href="https://example.org/rods">the rods page</a> first.',
  },
];
const button = (name) =>
  wrapper.findAll("button").find((b) => b.text() === name);
const field = () => wrapper.find(".pe-link input");
const savedText = () => {
  wrapper.vm.save();
  return wrapper.emitted("save").at(-1)[0][0].content;
};
// "Rods" in PLAIN: positions 1 to 5 of the document.
const selectRods = () => editor.commands.setTextSelection({ from: 1, to: 5 });

describe("ParagraphEditor link field", () => {
  it("opens a named field for the selected words and links them on Enter", async () => {
    await open(PLAIN);
    selectRods();
    await button("Link").trigger("click");
    await flushPromises();

    expect(button("Link").attributes("aria-expanded")).toBe("true");
    const input = field();
    expect(input.exists()).toBe(true);
    expect(wrapper.find(`label[for="${input.attributes("id")}"]`).text()).toBe(
      "Link address"
    );
    expect(document.activeElement).toBe(input.element);

    await input.setValue("https://example.org/rods");
    await wrapper.find(".pe-link").trigger("submit");
    expect(field().exists()).toBe(false);
    expect(button("Link").attributes("aria-expanded")).toBe("false");
    expect(savedText()).toBe(
      '<a href="https://example.org/rods">Rods</a> and cones.'
    );
    expect(wrapper.emitted("dirty")).toEqual([[true]]);
  });

  it("completes an address typed without https://", async () => {
    await open(PLAIN);
    selectRods();
    await button("Link").trigger("click");
    await field().setValue("example.org/rods");
    await wrapper.find(".pe-link").trigger("submit");
    expect(savedText()).toContain('href="https://example.org/rods"');
  });

  it("keeps the field open and says why when the address can't be a link", async () => {
    await open(PLAIN);
    selectRods();
    await button("Link").trigger("click");
    await field().setValue("javascript:alert(1)");
    await wrapper.find(".pe-link").trigger("submit");

    const error = wrapper.find(".pe-link [role=alert]");
    expect(error.text()).toMatch(/can't be a link here/);
    expect(field().attributes("aria-invalid")).toBe("true");
    expect(field().attributes("aria-describedby")).toBe(error.attributes("id"));
    expect(field().element.value).toBe("javascript:alert(1)");
    expect(wrapper.emitted("dirty")).toBeUndefined();
    // Typing again clears the message.
    await field().setValue("https://example.org");
    expect(wrapper.find(".pe-link [role=alert]").exists()).toBe(false);
  });

  it("shows an existing link's address, and changes or removes it", async () => {
    await open(LINKED);
    editor.commands.setTextSelection(8); // inside "the rods page"
    await button("Link").trigger("click");
    expect(field().element.value).toBe("https://example.org/rods");
    expect(button("Update link")).toBeTruthy();

    await field().setValue("/chapter/2/the-retina");
    await wrapper.find(".pe-link").trigger("submit");
    expect(savedText()).toBe(
      'See <a href="/chapter/2/the-retina">the rods page</a> first.'
    );

    editor.commands.setTextSelection(8);
    await button("Link").trigger("click");
    await button("Remove link").trigger("click");
    expect(field().exists()).toBe(false);
    expect(savedText()).toBe("See the rods page first.");
  });

  it("asks for a selection instead of opening an empty link", async () => {
    await open(PLAIN);
    editor.commands.setTextSelection(3);
    await button("Link").trigger("click");
    expect(field().exists()).toBe(false);
    const note = wrapper.find(".pe-note");
    expect(note.attributes("role")).toBe("status");
    expect(note.text()).toBe("Select the words that should become a link.");
    // The note goes once there is a selection.
    selectRods();
    await flushPromises();
    expect(wrapper.find(".pe-note").exists()).toBe(false);
  });

  it("Escape in the field closes it without cancelling the block or reaching the page", async () => {
    await open(PLAIN);
    selectRods();
    await button("Link").trigger("click");
    const onPage = vi.fn();
    document.addEventListener("keydown", onPage);
    try {
      await field().trigger("keydown", { key: "Escape" });
    } finally {
      document.removeEventListener("keydown", onPage);
    }
    expect(field().exists()).toBe(false);
    expect(wrapper.emitted("cancel")).toBeUndefined();
    expect(onPage).not.toHaveBeenCalled();
    expect(savedText()).toBe("Rods and cones.");
  });

  it("opens from Cmd/Ctrl+K in the text", async () => {
    await open(PLAIN);
    selectRods();
    editor.view.dom.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "k",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    await flushPromises();
    expect(field().exists()).toBe(true);
  });
});

describe("ParagraphEditor toolbar", () => {
  it("works from the keyboard: buttons act on click and say when they are on", async () => {
    await open(PLAIN);
    selectRods();
    const bold = button("B");
    expect(bold.attributes("aria-pressed")).toBe("false");
    // Enter or Space on a focused button is a click with no mousedown.
    await bold.trigger("click");
    expect(button("B").attributes("aria-pressed")).toBe("true");
    expect(savedText()).toBe("<strong>Rods</strong> and cones.");
  });

  it("a mouse press on a button leaves the selection in the text", async () => {
    await open(PLAIN);
    const down = new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
    });
    button("B").element.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
  });

  it("says to select words for a hover picture, without a browser alert", async () => {
    await open(PLAIN, { hoverImages: true });
    editor.commands.setTextSelection(3);
    await button("Hover image").trigger("click");
    expect(wrapper.find(".pe-note").text()).toBe(
      "Select the words that should show a picture on hover."
    );
    expect(wrapper.emitted("hover-image")).toBeUndefined();

    selectRods();
    await button("Hover image").trigger("click");
    expect(wrapper.emitted("hover-image")).toHaveLength(1);
    expect(wrapper.find(".pe-note").exists()).toBe(false);
  });
});
