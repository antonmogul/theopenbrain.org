/*
 * The chapter editor from the keyboard (OPENBRAIN-71, E8). A block was a
 * "button" that held its toolbar's buttons and its text's links; it is a
 * named group now, entered through its toolbar's Edit button. Each toolbar
 * is one Tab stop, and the focus comes back to the block after an edit, a
 * move or a delete instead of being dropped at the top of the chapter.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, shallowMount } from "@vue/test-utils";

vi.mock("vue-router", () => ({
  matchedRouteKey: Symbol("matched route"),
  onBeforeRouteLeave: () => {},
  useRouter: () => ({ push: () => {} }),
  useRoute: () => ({ params: { slug: "attention" }, query: {} }),
}));
vi.mock("@/services/api/client", async (importOriginal) => ({
  ...(await importOriginal()),
  authedRequest: vi.fn(),
  apiRequest: vi.fn(async () => []),
}));
import { authedRequest } from "@/services/api/client";
import ChapterEditorView from "../ChapterEditorView.vue";

const para = (id, order_index) => ({
  id,
  section_id: "one",
  order_index,
  content: { blocks: [{ type: "text", content: `Paragraph ${id}.` }] },
  content_text: `Paragraph ${id}.`,
  is_subsection_header: false,
  subsection_level: 0,
  animation_id: null,
  animation_trigger: null,
});

let rows;
function api() {
  rows = [para("a", 0), para("b", 1), para("c", 2)];
  authedRequest.mockImplementation(async (path, init = {}) => {
    if (path.startsWith("rpc/")) {
      const missing = new Error("API Error 404: no such function");
      missing.status = 404;
      throw missing;
    }
    const id = (path.match(/id=eq\.([^&]+)/) || [])[1];
    if (init.method === "PATCH") {
      const row = rows.find((r) => r.id === id);
      Object.assign(row, JSON.parse(init.body));
      return [structuredClone(row)];
    }
    if (init.method === "DELETE") {
      const at = rows.findIndex((r) => r.id === id);
      return rows.splice(at, 1);
    }
    if (path.startsWith("modules?"))
      return [
        { id: "m", slug: "attention", title: "Attention", status: "draft" },
      ];
    if (path.startsWith("sections?"))
      return [
        { id: "one", title: "One", slug: "one", order_index: 0 },
        { id: "two", title: "Two", slug: "two", order_index: 1 },
      ];
    if (path.startsWith("animations?")) return [];
    if (path.startsWith("paragraphs?section_id"))
      return rows.map((r) => structuredClone(r));
    return [];
  });
}

let wrapper;
async function mountView() {
  wrapper = shallowMount(ChapterEditorView, {
    attachTo: document.body,
    global: { stubs: { "router-link": true } },
  });
  await flushPromises();
  return wrapper;
}
const block = (id) => wrapper.find(`[data-block-id="${id}"]`);
const tool = (id, name) => block(id).find(`[data-tool="${name}"]`);
const editor = () => wrapper.findComponent({ name: "ParagraphEditor" });
const dialog = (title) =>
  wrapper
    .findAllComponents({ name: "ConfirmDialog" })
    .find((d) => d.props("title") === title);
const settle = async () => {
  for (let i = 0; i < 6; i++) await flushPromises();
};

beforeEach(() => {
  vi.clearAllMocks();
  api();
});
afterEach(() => {
  wrapper?.unmount();
  vi.restoreAllMocks();
});

describe("ChapterEditorView: what a block is", () => {
  it("jumps to a phone menu selection, moves focus and lets the author jump back", async () => {
    const w = await mountView();
    const menu = w.get(".ce-jump");
    const section = w.get("#sec-two");
    section.element.scrollIntoView = vi.fn();
    await menu.setValue("two");
    expect(document.activeElement).toBe(section.element);
    expect(section.element.scrollIntoView).toHaveBeenCalledWith(
      expect.objectContaining({ block: "start" })
    );
    expect(menu.element.selectedIndex).toBe(0);
    const details = w.get("#chapter-details");
    details.element.scrollIntoView = vi.fn();
    await menu.setValue("");
    expect(document.activeElement).toBe(details.element);
  });

  it("is a group named by its text, with its toolbar inside", async () => {
    await mountView();
    const b = block("b");
    expect(b.attributes("role")).toBe("group");
    expect(b.attributes("aria-label")).toBe("Block: Paragraph b.");
    const toolbar = b.find('[role="toolbar"]');
    expect(toolbar.attributes("aria-label")).toBe("Block tools");
  });

  it("is not a button, and no button holds another control", async () => {
    await mountView();
    const view = block("a").find(".ce-block-view");
    expect(view.attributes("role")).toBeUndefined();
    expect(view.attributes("tabindex")).toBeUndefined();
    expect(
      wrapper.findAll(
        '[role="button"] button, [role="button"] a, [role="button"] select, button button'
      )
    ).toHaveLength(0);
  });

  it("opens from its Edit button, which says which block it edits", async () => {
    await mountView();
    const edit = tool("b", "edit");
    expect(edit.element.tagName).toBe("BUTTON");
    expect(edit.attributes("aria-label")).toBe("Edit: Paragraph b.");
    expect(edit.text()).toBe("Edit");
    await edit.trigger("click");
    expect(editor().exists()).toBe(true);
    expect(wrapper.vm.editingId).toBe("b");
  });

  it("still opens from a click on its text", async () => {
    await mountView();
    await block("c").find(".ce-block-view").trigger("click");
    expect(wrapper.vm.editingId).toBe("c");
  });
});

describe("ChapterEditorView: toolbars from the keyboard", () => {
  it("each block's toolbar is one Tab stop, on Edit to begin with", async () => {
    await mountView();
    for (const id of ["a", "b", "c"]) {
      const stops = block(id)
        .findAll("button, select")
        .filter((c) => c.attributes("tabindex") === "0");
      expect(stops.map((c) => c.attributes("data-tool"))).toEqual(["edit"]);
    }
  });

  it("Right moves along a block's toolbar, past an arrow that is off", async () => {
    await mountView();
    const edit = tool("a", "edit");
    edit.element.focus();
    await edit.trigger("keydown", { key: "ArrowRight" });
    // The first block can't move up, so that arrow is skipped.
    expect(document.activeElement).toBe(tool("a", "down").element);
  });

  it("a section's toolbar is one Tab stop too", async () => {
    await mountView();
    const stops = wrapper
      .find('[data-section-id="one"] .ce-sec-tools')
      .findAll("button")
      .filter((c) => c.attributes("tabindex") === "0");
    expect(stops).toHaveLength(1);
    expect(stops[0].text()).toBe("Rename");
  });
});

describe("ChapterEditorView: where the focus goes", () => {
  it("back to the block's Edit button when its editor closes", async () => {
    await mountView();
    await tool("b", "edit").trigger("click");
    document.activeElement?.blur(); // the stub editor holds no focus
    await editor().vm.$emit("cancel");
    await settle();
    expect(editor().exists()).toBe(false);
    expect(document.activeElement).toBe(tool("b", "edit").element);
  });

  it("stays with a control that has taken it", async () => {
    await mountView();
    await tool("b", "edit").trigger("click");
    const elsewhere = tool("c", "delete").element;
    elsewhere.focus();
    await editor().vm.$emit("cancel");
    await settle();
    expect(document.activeElement).toBe(elsewhere);
  });

  it("with the block after a move: the same arrow, or the other at the end", async () => {
    await mountView();
    tool("a", "down").element.focus();
    await tool("a", "down").trigger("click");
    await settle();
    expect(rows.find((r) => r.id === "a").order_index).toBe(1);
    expect(document.activeElement).toBe(tool("a", "down").element);

    await tool("a", "down").trigger("click");
    await settle();
    // "a" is last now: it can only go up.
    expect(rows.find((r) => r.id === "a").order_index).toBe(2);
    expect(tool("a", "down").element.disabled).toBe(true);
    expect(document.activeElement).toBe(tool("a", "up").element);
  });

  it("to the next block when one is deleted", async () => {
    await mountView();
    await tool("b", "delete").trigger("click");
    document.activeElement?.blur();
    await dialog("Delete this block?").vm.$emit("confirm");
    await settle();
    expect(block("b").exists()).toBe(false);
    expect(document.activeElement).toBe(tool("c", "edit").element);
  });
});
