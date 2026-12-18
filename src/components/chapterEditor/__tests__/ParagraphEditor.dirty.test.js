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

describe("the block writing tools", () => {
  it("a keyboard undo back to the source clears the dirty state", async () => {
    const editor = await open();
    editor.commands.insertContent("New ");
    editor.commands.undo();
    expect(wrapper.emitted("dirty")).toEqual([[true], [false]]);
    expect(wrapper.emitted("draft").at(-1)[0].blocks).toEqual(
      wrapper.props("blocks")
    );
    expect(wrapper.get(".pe-btn--solid").attributes("disabled")).toBeDefined();
  });
  it("previews unsaved edits without remounting or saving and advances only on request", async () => {
    wrapper = mount(ParagraphEditor, {
      attachTo: document.body,
      props: {
        blocks: [{ type: "text", content: "Original." }],
        nextBlock: true,
      },
      slots: {
        preview:
          '<template #preview="{blocks}">{{ blocks.map(b => b.content).join("") }}</template>',
      },
    });
    await flushPromises();
    const editor = wrapper
      .findComponent({ name: "EditorContent" })
      .props("editor");
    editor.view.dispatch(editor.state.tr.insertText("Now ", 1));
    await wrapper.get(".pe-preview-btn").trigger("click");
    expect(wrapper.get(".pe-render").text()).toContain("Now");
    expect(wrapper.emitted("save")).toBeUndefined();
    await wrapper.get(".pe-preview-head button").trigger("click");
    expect(
      wrapper.findComponent({ name: "EditorContent" }).props("editor")
    ).toBe(editor);
    await wrapper
      .get(".tiptap")
      .trigger("keydown", { key: "Enter", ctrlKey: true });
    expect(wrapper.emitted("save-next")[0][0]).toEqual(
      wrapper.emitted("draft").at(-1)[0].blocks
    );
    expect(wrapper.emitted("save")).toBeUndefined();
  });
  it("opens a recovered copy as unsaved and prevents double submissions or losing a pending save", async () => {
    const restored = [{ type: "text", content: "Restored text" }];
    wrapper = mount(ParagraphEditor, {
      props: { blocks: [{ type: "text", content: "Old" }], restored },
    });
    await flushPromises();
    expect(wrapper.get(".tiptap").text()).toBe("Restored text");
    expect(wrapper.emitted("save")).toBeUndefined();
    await wrapper.get(".pe-btn--solid").trigger("click");
    expect(wrapper.emitted("save")).toEqual([[restored]]);
    await wrapper.setProps({ saving: true });
    expect(wrapper.get(".tiptap").attributes("contenteditable")).toBe("false");
    await wrapper.get(".pe-btn--solid").trigger("click");
    await wrapper.get(".pe-cancel").trigger("click");
    expect(wrapper.emitted("cancel")).toBeUndefined();
    expect(wrapper.emitted("save")).toHaveLength(1);
    await wrapper.setProps({ saving: false });
    expect(wrapper.get(".tiptap").attributes("contenteditable")).toBe("true");
  });
});
