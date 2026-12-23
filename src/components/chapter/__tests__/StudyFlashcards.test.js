import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { ref, computed } from "vue";
import StudyFlashcards from "@/components/chapter/sidebar/StudyFlashcards.vue";

const state = vi.hoisted(() => ({ api: null }));
vi.mock("@/composables/useFlashcardStudy", () => ({
  useFlashcardStudy: () => state.api,
}));

function api(overrides = {}) {
  const isFlipped = ref(false);
  return {
    currentCard: ref({ id: "c1", front: "Q one", back: "A one" }),
    isFlipped,
    loading: ref(false),
    error: ref(null),
    progress: computed(() => ({ current: 1, total: 3 })),
    viewState: ref("studying"),
    sessionSummary: ref(null),
    reviewPending: ref(false),
    saveFailed: ref(false),
    summaryFailed: ref(false),
    ending: ref(false),
    reviewed: ref(0),
    openDeck: vi.fn(),
    flipCard: vi.fn(() => (isFlipped.value = !isFlipped.value)),
    finish: vi.fn(),
    respond: vi.fn(),
    ...overrides,
  };
}
beforeEach(() => {
  state.api = api();
});

describe("StudyFlashcards", () => {
  it("shows the front, with rating locked until the flip", () => {
    const w = mount(StudyFlashcards, { props: { moduleId: "m" } });
    expect(w.text()).toContain("Q one");
    expect(w.text()).toContain("Flip the card to rate it");
    expect(
      w.findAll(".rate").every((b) => b.attributes("disabled") !== undefined)
    ).toBe(true);
  });

  it("rates Again / Hard / Good / Easy as 1 to 4 once flipped", async () => {
    state.api.isFlipped.value = true;
    const w = mount(StudyFlashcards, { props: { moduleId: "m" } });
    expect(w.findAll(".rate").map((b) => b.text())).toEqual([
      "Again",
      "Hard",
      "Good",
      "Easy",
    ]);
    await w.get('[data-testid="rate-3"]').trigger("click");
    expect(state.api.respond).toHaveBeenCalledWith(3);
    expect(w.text()).toContain("A one");
  });

  it("Next question moves on with no rating, flipping first if needed", async () => {
    const w = mount(StudyFlashcards, { props: { moduleId: "m" } });
    await w.get(".nav-row .primary").trigger("click");
    expect(state.api.flipCard).toHaveBeenCalled();
    expect(state.api.respond).toHaveBeenCalledWith(null);
  });

  it("says plainly when the chapter has no flashcards", async () => {
    state.api = api({ viewState: ref("empty") });
    const w = mount(StudyFlashcards, { props: { moduleId: "m" } });
    await flushPromises();
    expect(w.get('[data-testid="no-cards"]').text()).toBe(
      "This chapter has no flashcards yet."
    );
  });
});
