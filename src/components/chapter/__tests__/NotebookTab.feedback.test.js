import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { ref } from "vue";
import NotebookTab from "@/components/chapter/sidebar/NotebookTab.vue";

vi.mock("@/composables/useAuth", () => ({
  useAuth: () => ({ user: ref(null) }),
}));
vi.mock("@/composables/useTrendingHighlights", () => ({
  useTrendingHighlights: () => ({
    trending: ref([]),
    loading: ref(false),
    fetchTrending: vi.fn(),
    scrollToHighlight: vi.fn(),
    formatRelativeTime: () => "today",
    truncateText: (text) => text,
  }),
}));

const wrappers = [];
let highlights, notes, createNote, updateNote, deleteNote;
function openNotebook() {
  const wrapper = mount(NotebookTab, {
    global: {
      provide: {
        highlights: { highlights },
        notes: { notes, createNote, updateNote, deleteNote },
      },
    },
  });
  wrappers.push(wrapper);
  return wrapper;
}
const button = (wrapper, text) =>
  wrapper.findAll("button").find((el) => el.text() === text);
beforeEach(() => {
  highlights = ref([]);
  notes = ref([]);
  createNote = vi.fn(async ({ content }) =>
    notes.value.push({ id: "note-1", content })
  );
  updateNote = vi.fn(async () => {});
  deleteNote = vi.fn(async () => {});
});
afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.restoreAllMocks();
});

const tab = (wrapper, label) =>
  wrapper.findAll(".segment").find((el) => el.text().startsWith(label));

describe("Notebook: Stuart's standalone notes and tags", () => {
  // Study panel v3 (OPENBRAIN-214): the composer is always open on Notes, with
  // "Save note" in place of "Add Note", and no Cancel (nothing to dismiss).
  it("creates a standalone note without a selection or a highlight", async () => {
    const wrapper = openNotebook();
    await tab(wrapper, "Notes").trigger("click");
    expect(wrapper.text()).toContain("No notes yet");
    expect(button(wrapper, "Save note").attributes("disabled")).toBeDefined();
    await wrapper.get("textarea").setValue("  Compare rods and cones  ");
    await button(wrapper, "Save note").trigger("click");
    await flushPromises();
    expect(createNote).toHaveBeenCalledWith({
      content: "Compare rods and cones",
    });
    expect(wrapper.get(".note-content").text()).toBe("Compare rods and cones");
    expect(highlights.value).toEqual([]);
    expect(wrapper.get("textarea").element.value).toBe("");
  });

  it("keeps an unsaved note available after a failed save", async () => {
    createNote.mockRejectedValue(new Error("offline"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const wrapper = openNotebook();
    await tab(wrapper, "Notes").trigger("click");
    await wrapper.get("textarea").setValue("Keep this thought");
    await button(wrapper, "Save note").trigger("click");
    await flushPromises();
    expect(wrapper.get("textarea").element.value).toBe("Keep this thought");
    expect(notes.value).toEqual([]);
  });

  it("shows #tags written in a note and the 1.1 style meta line", async () => {
    notes.value = [
      {
        id: "n1",
        content: "Check this #exam #review",
        created_at: "2026-11-25T16:30:00.000Z",
      },
    ];
    const wrapper = openNotebook();
    await tab(wrapper, "Notes").trigger("click");
    expect(wrapper.findAll(".note-tags .hashtag").map((t) => t.text())).toEqual(
      ["#exam", "#review"]
    );
    expect(wrapper.get(".item-date").text()).toMatch(
      /^25 Nov, \d{1,2}:\d{2} (am|pm)$/i
    );
  });

  it("groups highlights by tags, combines a color filter, and can clear each", async () => {
    highlights.value = [
      { id: "a", selected_text: "Rods", color: "yellow", tags: ["exam"] },
      {
        id: "b",
        selected_text: "Cones",
        color: "blue",
        tags: ["exam", "confusing"],
      },
      {
        id: "c",
        selected_text: "Ganglion cells",
        color: "yellow",
        tags: ["confusing"],
      },
    ];
    const wrapper = openNotebook();
    const exam = wrapper
      .findAll(".tag-chip--filter")
      .find((el) => el.text() === "exam");
    await exam.trigger("click");
    expect(exam.attributes("aria-pressed")).toBe("true");
    expect(wrapper.findAll(".highlight-item")).toHaveLength(2);
    await wrapper.get('[title="Blue"]').trigger("click");
    expect(wrapper.findAll(".highlight-item")).toHaveLength(1);
    expect(wrapper.get(".item-text").text()).toContain("Cones");
    // The chosen dot is a toggle: pressing it again shows every colour.
    await wrapper.get('[title="Blue"]').trigger("click");
    await exam.trigger("click");
    expect(wrapper.findAll(".highlight-item")).toHaveLength(3);
    expect(exam.attributes("aria-pressed")).toBe("false");
  });

  it("fades the other dots when a colour is chosen, in the board's order", async () => {
    highlights.value = [
      { id: "a", selected_text: "Rods", color: "purple", tags: [] },
    ];
    const wrapper = openNotebook();
    expect(
      wrapper.findAll(".color-dot-btn").map((b) => b.attributes("title"))
    ).toEqual(["Violet", "Yellow", "Blue", "Pink", "Green"]);
    await wrapper.get('[title="Pink"]').trigger("click");
    expect(wrapper.get('[title="Pink"]').classes()).toContain("is-selected");
    expect(wrapper.get('[title="Violet"]').classes()).toContain("is-dim");
  });

  it("filters highlights and notes with the search field", async () => {
    highlights.value = [
      { id: "a", selected_text: "Rods", color: "yellow", tags: [] },
      { id: "b", selected_text: "Cones", color: "blue", tags: [] },
    ];
    const wrapper = openNotebook();
    await wrapper.get(".search-btn").trigger("click");
    await wrapper.get('input[type="search"]').setValue("cone");
    expect(wrapper.findAll(".highlight-item")).toHaveLength(1);
  });

  it("is the Trending list alone in the panel's third mode", async () => {
    const wrapper = mount(NotebookTab, {
      props: { mode: "trending" },
      global: { provide: { highlights: { highlights }, notes: { notes } } },
    });
    wrappers.push(wrapper);
    expect(wrapper.find(".sub-bar").exists()).toBe(false);
    expect(wrapper.text()).toContain("No trending highlights");
  });
});
