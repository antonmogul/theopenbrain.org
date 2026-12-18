/*
 * The chapter editor never drops typed text silently (OPENBRAIN-67): leaving
 * an edited block, the page or the tab asks first; a block that changed
 * somewhere else after the page loaded is not saved over until the editor
 * picks a side; and a settings form stays open when its save fails.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, shallowMount } from "@vue/test-utils";

const router = vi.hoisted(() => ({
  key: Symbol("matched route"),
  guard: null,
  push: null,
}));
vi.mock("vue-router", () => ({
  matchedRouteKey: router.key,
  onBeforeRouteLeave: (guard) => (router.guard = guard),
  onBeforeRouteUpdate: (guard) => (router.update = guard),
  useRouter: () => ({ push: router.push }),
  useRoute: () => ({ params: { slug: "attention" }, query: {} }),
}));
vi.mock("@/services/api/client", async (importOriginal) => ({
  ...(await importOriginal()),
  authedRequest: vi.fn(),
  apiRequest: vi.fn(async () => []),
}));
vi.mock("@/composables/useAuth", async () => {
  const { ref } = await import("vue");
  const user = ref({ id: "writer" });
  return { useAuth: () => ({ user }) };
});
import { draftKey, readDraft } from "@/editor/chapterDraft";
import { authedRequest } from "@/services/api/client";
import ChapterEditorView from "../ChapterEditorView.vue";

const para = (id, order_index, text) => ({
  id,
  section_id: "one",
  order_index,
  content: { blocks: [{ type: "text", content: text }] },
  content_text: text,
  is_subsection_header: false,
  subsection_level: 0,
  animation_id: null,
  animation_trigger: null,
  updated_at: "v1",
});
const text = (content) => [{ type: "text", content }];

let rows;
let failPatch;
// Like the database: a PATCH filtered on updated_at matches that version
// only, and every update moves updated_at.
function api() {
  rows = [para("a", 0, "First."), para("b", 1, "Second.")];
  failPatch = false;
  let clock = 1;
  authedRequest.mockImplementation(async (path, init = {}) => {
    if (init.method === "PATCH") {
      if (failPatch) throw new Error("API Error 500: offline");
      if (path.startsWith("sections?"))
        return [{ id: "one", ...JSON.parse(init.body) }];
      const id = (path.match(/id=eq\.([^&]+)/) || [])[1];
      const version = (path.match(/updated_at=eq\.([^&]+)/) || [])[1];
      const row = rows.find((r) => r.id === id);
      if (!row || (version && version !== row.updated_at)) return [];
      Object.assign(row, JSON.parse(init.body), {
        updated_at: `v${++clock}`,
      });
      return [structuredClone(row)];
    }
    if (path.startsWith("modules?"))
      return [
        { id: "m", slug: "attention", title: "Attention", status: "draft" },
      ];
    if (path.startsWith("sections?"))
      return [{ id: "one", title: "One", slug: "one", order_index: 1 }];
    if (path.startsWith("animations?")) return [];
    if (path.startsWith("paragraphs?section_id"))
      return rows.map((r) => structuredClone(r));
    const id = (path.match(/id=eq\.([^&]+)/) || [])[1];
    return rows.filter((r) => r.id === id).map((r) => structuredClone(r));
  });
}
// Another editor saves a different text for block `id`.
function changedElsewhere(id, content) {
  const row = rows.find((r) => r.id === id);
  row.content = { blocks: text(content) };
  row.content_text = content;
  row.updated_at = "theirs";
}

let wrapper;
async function mountView() {
  wrapper = shallowMount(ChapterEditorView, {
    global: {
      stubs: { "router-link": true },
      provide: { [router.key]: { value: {} } },
    },
  });
  await flushPromises();
  return wrapper;
}
const blockViews = () => wrapper.findAll(".ce-block-view");
const editor = () => wrapper.findComponent({ name: "ParagraphEditor" });
const dialog = (title) =>
  wrapper
    .findAllComponents({ name: "ConfirmDialog" })
    .find((d) => d.props("title") === title);
const discard = () => dialog("Discard your changes?");
const conflict = () =>
  wrapper
    .findAllComponents({ name: "BaseModal" })
    .find((m) => /changed while you were editing/.test(m.props("title")));
async function editFirst({ dirty = true } = {}) {
  await blockViews()[0].trigger("click");
  if (dirty) await editor().vm.$emit("dirty", true);
}

beforeEach(() => {
  vi.clearAllMocks();
  router.guard = null;
  router.push = vi.fn();
  api();
});
afterEach(() => {
  wrapper?.unmount();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("ChapterEditorView: unsaved text", () => {
  it("Cancel on a changed block asks before discarding it", async () => {
    await mountView();
    await editFirst();
    await editor().vm.$emit("cancel");
    expect(discard().props("modelValue")).toBe(true);
    expect(editor().exists()).toBe(true);

    await discard().vm.$emit("update:modelValue", false); // Keep editing
    expect(editor().exists()).toBe(true);

    await editor().vm.$emit("cancel");
    await discard().vm.$emit("confirm");
    expect(editor().exists()).toBe(false);
    expect(discard().props("modelValue")).toBe(false);
  });

  it("Cancel on an untouched block just closes it", async () => {
    await mountView();
    await editFirst({ dirty: false });
    await editor().vm.$emit("cancel");
    expect(editor().exists()).toBe(false);
    expect(discard().props("modelValue")).toBe(false);
  });

  it("a click on another block does not swap a changed one away", async () => {
    await mountView();
    await editFirst();
    // The first block is now the editor, so the one left is the second.
    await blockViews()[0].trigger("click");
    expect(discard().props("modelValue")).toBe(true);
    expect(wrapper.vm.editingId).toBe("a");

    await discard().vm.$emit("confirm");
    expect(wrapper.vm.editingId).toBe("b");
  });

  it("warns before the tab closes, only while something is unsaved", async () => {
    await mountView();
    const unload = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(unload()).toBe(false);
    await editFirst();
    expect(unload()).toBe(true);
    await editor().vm.$emit("save", text("First, edited."));
    await flushPromises();
    expect(unload()).toBe(false);
  });

  it("holds a link out of the page until the editor agrees", async () => {
    await mountView();
    expect(router.guard({ fullPath: "/dashboard" })).toBe(true);
    await editFirst();
    expect(router.guard({ fullPath: "/dashboard" })).toBe(false);
    await flushPromises();
    expect(discard().props("modelValue")).toBe(true);

    await discard().vm.$emit("confirm");
    expect(router.push).toHaveBeenCalledWith("/dashboard");
    expect(router.guard({ fullPath: "/dashboard" })).toBe(true);
  });

  it("warns for unsaved chapter details too", async () => {
    await mountView();
    await wrapper
      .findComponent({ name: "ChapterDetails" })
      .vm.$emit("dirty", true);
    expect(router.guard({ fullPath: "/dashboard" })).toBe(false);
  });
});

describe("ChapterEditorView: a block changed somewhere else", () => {
  it("saves nothing and shows both versions", async () => {
    await mountView();
    await editFirst();
    changedElsewhere("a", "Theirs.");
    await editor().vm.$emit("save", text("Mine."));
    await flushPromises();

    expect(conflict().props("modelValue")).toBe(true);
    expect(rows[0].content_text).toBe("Theirs.");
    expect(editor().exists()).toBe(true);
    expect(wrapper.vm.conflict.theirs.content_text).toBe("Theirs.");
  });

  it("'Save mine anyway' saves over it", async () => {
    await mountView();
    await editFirst();
    changedElsewhere("a", "Theirs.");
    await editor().vm.$emit("save", text("Mine."));
    await flushPromises();
    wrapper.vm.saveMine();
    await flushPromises();

    expect(rows[0].content_text).toBe("Mine.");
    expect(conflict().props("modelValue")).toBe(false);
    expect(editor().exists()).toBe(false);
  });

  it("'Use their version' shows theirs and writes nothing", async () => {
    await mountView();
    await editFirst();
    changedElsewhere("a", "Theirs.");
    await editor().vm.$emit("save", text("Mine."));
    await flushPromises();
    wrapper.vm.useTheirs();
    await flushPromises();

    expect(rows[0].content_text).toBe("Theirs.");
    expect(wrapper.vm.ed.paragraphs.value[0].content_text).toBe("Theirs.");
    expect(editor().exists()).toBe(false);
  });
});

describe("ChapterEditorView: forms and failed saves", () => {
  it("keeps the rename form open, with what was typed, when the save fails", async () => {
    await mountView();
    wrapper.vm.renaming = { id: "one", title: "A better title" };
    failPatch = true;
    await wrapper.vm.saveRename();
    expect(wrapper.vm.renaming).toEqual({ id: "one", title: "A better title" });

    failPatch = false;
    await wrapper.vm.saveRename();
    expect(wrapper.vm.renaming).toBe(null);
  });

  // The widget form has a title, a text and a credit to lose (OPENBRAIN-71).
  it("keeps the widget settings open when the save fails", async () => {
    const widget = {
      type: "widget",
      widgetId: "sdt",
      kind: "breakout",
      title: "Signal detection",
    };
    await mountView();
    rows[0].content = { blocks: [widget] };
    wrapper.vm.pickerFor = {
      kind: "widget-edit",
      paragraphId: "a",
      blockIndex: 0,
      initial: widget,
    };
    await flushPromises();
    const picker = () => wrapper.findComponent({ name: "WidgetPicker" });
    expect(picker().props("open")).toBe(true);

    failPatch = true;
    await picker().vm.$emit("done", { ...widget, title: "A better title" });
    await flushPromises();
    expect(picker().props("open")).toBe(true);
    // In the page's words: the server's reply stays in the console.
    expect(wrapper.find(".ce-toast").text()).toContain(
      "That didn't save. Check your connection and try again."
    );
    expect(wrapper.find(".ce-toast").text()).not.toContain("API Error");

    failPatch = false;
    await picker().vm.$emit("done", { ...widget, title: "A better title" });
    await flushPromises();
    expect(picker().props("open")).toBe(false);
    expect(rows[0].content.blocks[0].title).toBe("A better title");
  });

  it("keeps the widget picker open when a new widget can't be added", async () => {
    await mountView();
    wrapper.vm.pickerFor = { kind: "widget", sectionId: "one", index: 2 };
    await flushPromises();
    const picker = () => wrapper.findComponent({ name: "WidgetPicker" });
    authedRequest.mockImplementationOnce(async () => {
      throw new Error("API Error 500: offline");
    });
    await picker().vm.$emit("done", { type: "widget", widgetId: "sdt" });
    await flushPromises();
    expect(picker().props("open")).toBe(true);
  });
});

describe("ChapterEditorView: a failure in plain words (OPENBRAIN-71)", () => {
  it("never shows the server's reply when a block doesn't save", async () => {
    await mountView();
    await editFirst();
    failPatch = true;
    await editor().vm.$emit("save", text("First, edited."));
    await flushPromises();
    // The block is still open, and says so in the page's words.
    expect(editor().props("error")).toBe(
      "That didn't save. Check your connection and try again."
    );
  });

  it("keeps the editor's own reasons", async () => {
    await mountView();
    await editFirst();
    rows.splice(0, 1); // deleted somewhere else
    await editor().vm.$emit("save", text("First, edited."));
    await flushPromises();
    expect(editor().props("error")).toBe("This paragraph no longer exists.");
  });

  it("says a chapter didn't load without the server's reply", async () => {
    api();
    authedRequest.mockImplementation(async () => {
      throw Object.assign(new Error('API Error 500: {"message":"boom"}'), {
        status: 500,
      });
    });
    await mountView();
    const error = wrapper.findComponent({ name: "ErrorState" });
    expect(error.props("message")).toBe(
      "We couldn't load this chapter. Check your connection and try again."
    );
  });
});

describe("the chapter writing session", () => {
  const key = draftKey("writer", "m");
  async function type(words) {
    await editor().vm.$emit("dirty", true);
    await editor().vm.$emit("draft", { blocks: text(words), text: words });
  }
  const writes = () =>
    authedRequest.mock.calls.filter(([, init]) => init?.method);
  it.each([0, 2])(
    "protects inserted text in position %i on cancel, switch, reload and chapter navigation",
    async (index) => {
      await mountView();
      await wrapper
        .findAllComponents({ name: "InsertMenu" })
        [index].vm.$emit("choose", "text");
      await type("An insertion");
      await editor().vm.$emit("cancel");
      expect(discard().props("modelValue")).toBe(true);
      await discard().vm.$emit("update:modelValue", false);
      await blockViews()[0].trigger("click");
      expect(discard().props("modelValue")).toBe(true);
      await discard().vm.$emit("update:modelValue", false);
      const ev = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(true);
      expect(readDraft(key).text).toBe("An insertion");
      wrapper.unmount();
      await mountView();
      expect(wrapper.vm.reviewCopy).toBe(true);
      expect(wrapper.vm.restoreAt.index).toBe(index);
      wrapper.vm.resumeCopy();
      await flushPromises();
      expect(editor().props("restored")).toEqual(text("An insertion"));
      expect(writes()).toHaveLength(0);
      expect(
        router.update({ params: { slug: "two" } }, { params: { slug: "one" } })
      ).toBe(false);
      await discard().vm.$emit("confirm");
      expect(readDraft(key)).toBeNull();
      expect(editor().exists()).toBe(false);
    }
  );
  it("on recovery a changed source offers the local words without applying them", async () => {
    await mountView();
    await editFirst();
    await type("Remember me");
    window.dispatchEvent(new Event("pagehide"));
    wrapper.unmount();
    changedElsewhere("a", "New saved version");
    await mountView();
    expect(wrapper.vm.restoreAt).toBeNull();
    expect(wrapper.vm.recovery.text).toBe("Remember me");
    wrapper.vm.resumeCopy();
    await flushPromises();
    expect(editor().exists()).toBe(false);
    expect(writes()).toHaveLength(0);
    expect(rows[0].content_text).toBe("New saved version");
  });
  it("keeps a deferred block draft when discarding unrelated chapter details", async () => {
    await mountView();
    await editFirst();
    await type("Keep this paragraph");
    window.dispatchEvent(new Event("pagehide"));
    wrapper.unmount();
    changedElsewhere("a", "Newer copy");
    await mountView();
    expect(wrapper.vm.restoreAt).toBeNull();
    const recoveryDialog = wrapper
      .findAllComponents({ name: "BaseModal" })
      .find((m) => m.props("title") === "Resume your edit?");
    await recoveryDialog.vm.$emit("update:modelValue", false);
    await wrapper
      .findComponent({ name: "ChapterDetails" })
      .vm.$emit("dirty", true);
    expect(router.guard({ fullPath: "/dashboard" })).toBe(false);
    await flushPromises();
    expect(discard().props("message")).toContain("draft will stay in this tab");
    await discard().vm.$emit("confirm");
    expect(router.push).toHaveBeenCalledWith("/dashboard");
    wrapper.unmount();
    await mountView();
    expect(wrapper.vm.recovery?.text).toBe("Keep this paragraph");
    expect(writes()).toHaveLength(0);
  });
  it("protects unsaved details from an earlier Undo", async () => {
    await mountView();
    const undoDetails = vi.fn();
    wrapper.vm.ed.undoStack.value = [
      { label: "Chapter details", run: undoDetails, affectsDetails: true },
    ];
    const details = wrapper.findComponent({ name: "ChapterDetails" });
    await details.vm.$emit("dirty", true);
    await wrapper.get(".ce-undo").trigger("click");
    expect(undoDetails).not.toHaveBeenCalled();
    expect(wrapper.vm.toast.message).toContain("chapter details");
    await details.vm.$emit("dirty", false);
    await wrapper.get(".ce-undo").trigger("click");
    expect(undoDetails).toHaveBeenCalledOnce();
  });
  it("advances after a successful save, never on failure, and clears the saved copy", async () => {
    await mountView();
    await editFirst();
    await type("Revised");
    window.dispatchEvent(new Event("pagehide"));
    failPatch = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    await editor().vm.$emit("save-next", text("Revised"));
    await flushPromises();
    expect(readDraft(key).text).toBe("Revised");
    expect(wrapper.vm.editingId).toBe("a");
    expect(editor().props("error")).toBeTruthy();
    failPatch = false;
    await editor().vm.$emit("save-next", text("Revised"));
    await flushPromises();
    expect(readDraft(key)).toBeNull();
    expect(rows[0].content_text).toBe("Revised");
    expect(wrapper.vm.editingId).toBe("b");
    expect(editor().props("nextBlock")).toBe(false);
    expect(wrapper.vm.editDirty).toBe(false);
  });
});
