import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { flushPromises, mount, RouterLinkStub } from "@vue/test-utils";
import { authedRequest } from "@/services/api/client";
import SavedPassages from "../SavedPassages.vue";

const user = ref(null);
vi.mock("@/composables/useAuth", () => ({ useAuth: () => ({ user }) }));
vi.mock("@/services/api/client", () => ({
  authedRequest: vi.fn(),
  apiRequest: vi.fn(),
}));

const quote = {
  id: "h-1",
  created_at: "2026-10-01T12:00:00Z",
  selected_text: "Rods respond to light",
  color: "blue",
  tags: ["Photoreceptors"],
  paragraph_id: "p-1",
  paragraph: {
    section: {
      module: { title: "The Retina", slug: "retina", order_index: 4 },
    },
  },
};
let wrapper;
async function open(props = {}) {
  wrapper = mount(SavedPassages, {
    props,
    global: { stubs: { RouterLink: RouterLinkStub } },
  });
  await flushPromises();
}
beforeEach(() => {
  user.value = { id: "student-1" };
  authedRequest.mockReset().mockResolvedValue([]);
});
afterEach(() => {
  wrapper?.unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Saved passages", () => {
  it("only asks for the latest three personal highlights on the overview", async () => {
    authedRequest.mockResolvedValueOnce([quote]);
    await open({ preview: true });
    expect(authedRequest).toHaveBeenCalledTimes(1);
    expect(authedRequest.mock.calls[0][0]).toMatch(
      /^highlights\?user_id=eq.student-1.*order=created_at.desc,id.desc&limit=3$/
    );
    expect(wrapper.find("input").exists()).toBe(false);
    expect(wrapper.getComponent(RouterLinkStub).props("to")).toEqual({
      path: "/chapter/4/retina",
      hash: "#p-1",
    });
  });

  it("searches even undisplayed pages by tag, passage and chapter and can clear a miss", async () => {
    vi.useFakeTimers();
    const first = Array.from({ length: 12 }, (_, i) => ({
      id: "other-" + i,
      selected_text: "A neuron",
      created_at: quote.created_at,
    }));
    authedRequest.mockResolvedValueOnce(first).mockResolvedValueOnce([quote]);
    await open();
    expect(authedRequest.mock.calls[1][0]).toContain("&offset=12");
    expect(wrapper.findAll("article")).toHaveLength(12);
    expect(wrapper.get('[role="status"]').text()).toContain("13 of 13");
    await wrapper.get("button").trigger("click");
    expect(wrapper.findAll("article")).toHaveLength(13);
    for (const term of ["PHOTORECEPTORS", "respond", "Retina", "unknown"]) {
      await wrapper.get("input").setValue(term);
      await vi.advanceTimersByTimeAsync(110);
      if (term !== "unknown") {
        expect(wrapper.findAll("article")).toHaveLength(1);
        expect(wrapper.text()).toContain(quote.selected_text);
      }
    }
    expect(wrapper.text()).toContain("No matching highlights");
    await wrapper.get("input").trigger("keydown", { key: "Escape" });
    expect(wrapper.findAll("article")).toHaveLength(12);
  });

  it("links notes through their highlight, prefers a direct paragraph, and keeps unlinked notes readable", async () => {
    const note = {
      id: "n1",
      content: "Compare cones",
      highlight: quote,
      created_at: quote.created_at,
    };
    authedRequest.mockResolvedValueOnce([
      note,
      { ...note, id: "n2", paragraph: quote.paragraph, paragraph_id: "p-2" },
      { ...note, id: "n3", highlight: null, content: "Personal note" },
    ]);
    await open({ notes: true });
    expect(authedRequest.mock.calls[0][0]).toMatch(
      /^notes\?.*highlight:highlights.*sections!section_id/
    );
    expect(wrapper.text()).toContain("Personal note");
    expect(
      wrapper
        .findAllComponents(RouterLinkStub)
        .map((link) => link.props("to").hash)
    ).toEqual(["#p-1", "#p-2"]);
  });

  it("shows a safe retry, without presenting a failed load as an empty notebook", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    authedRequest
      .mockRejectedValueOnce(new Error("API Error 500"))
      .mockResolvedValueOnce([quote]);
    await open();
    expect(wrapper.text()).toContain("Couldn’t load");
    expect(wrapper.text()).not.toMatch(/API Error|No highlights yet/);
    await wrapper.get("button").trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain(quote.selected_text);
  });

  it("stops reading the old student's pages and never mixes accounts", async () => {
    let finish;
    authedRequest.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    await open();
    user.value = { id: "student-2" };
    await flushPromises();
    finish([quote]);
    await flushPromises();
    expect(authedRequest).toHaveBeenCalledTimes(2);
    expect(authedRequest.mock.calls[1][0]).toContain("user_id=eq.student-2");
    expect(wrapper.text()).toContain("No highlights yet");
    expect(wrapper.text()).not.toContain(quote.selected_text);
  });
});
