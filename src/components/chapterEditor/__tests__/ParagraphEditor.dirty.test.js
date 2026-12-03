// OPENBRAIN-67: the block editor tells the page when its text has changed,
// and keeps the Escape it handles to itself. Left to bubble, that key press
// reached the page's dialogs after Vue had rendered and closed the "Discard
// your changes?" question it had just opened.
import { afterEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import ParagraphEditor from "../ParagraphEditor.vue";

let wrapper;
afterEach(() => wrapper?.unmount());

async function open() {
  wrapper = mount(ParagraphEditor, {
    attachTo: document.body,
    props: { blocks: [{ type: "text", content: "Rods and cones." }] },
  });
  await flushPromises();
  return wrapper.findComponent({ name: "EditorContent" }).props("editor");
}

describe("ParagraphEditor", () => {
  it("says once when the text first changes", async () => {
    const editor = await open();
    expect(wrapper.emitted("dirty")).toBeUndefined();
    editor.commands.insertContent(" More.");
    editor.commands.insertContent(" And more.");
    expect(wrapper.emitted("dirty")).toEqual([[true]]);
  });

  it("names its text box for screen readers", async () => {
    const editor = await open();
    expect(editor.view.dom.getAttribute("aria-label")).toBe("Block text");
    expect(editor.view.dom.getAttribute("role")).toBe("textbox");
  });

  it("asks to cancel on Escape and does not let the key reach the page", async () => {
    const editor = await open();
    const onPage = vi.fn();
    document.addEventListener("keydown", onPage);
    try {
      editor.view.dom.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        })
      );
    } finally {
      document.removeEventListener("keydown", onPage);
    }
    expect(wrapper.emitted("cancel")).toHaveLength(1);
    expect(onPage).not.toHaveBeenCalled();
  });
});
