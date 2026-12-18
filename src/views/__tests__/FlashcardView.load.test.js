// OPENBRAIN-73: a deck that doesn't load says so in plain words, with a way
// to try again. The server's reply never reaches the page.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";

const state = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("vue-router", () => ({
  useRoute: () => ({ params: { moduleId: "module-1" } }),
  useRouter: () => ({ push: state.push }),
}));
vi.mock("@/composables/useAuth", () => ({
  useAuth: () => ({
    user: ref({ id: "student-1" }),
    isAuthenticated: ref(true),
  }),
}));
vi.mock("@/services/api/client", () => ({ authedRequest: vi.fn() }));
import { authedRequest } from "@/services/api/client";
import FlashcardView from "../FlashcardView.vue";

const serverError = () =>
  Object.assign(new Error('API Error 500: {"code":"XX000"}'), { status: 500 });
const deck = async (endpoint, options) => {
  if (options?.method === "POST") return [{ id: "session-1" }];
  if (endpoint.startsWith("flashcards?") && endpoint.endsWith("&offset=0"))
    return [{ id: "card-1", front: "Rod", back: "Dim light" }];
  return [];
};

let wrapper;
const open = async () => {
  wrapper = mount(FlashcardView, {
    global: {
      stubs: {
        FlashcardCard: true,
        FlashcardRating: true,
        FlashcardStats: true,
        FlashcardGuide: true,
      },
    },
  });
  await flushPromises();
  return wrapper;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => wrapper?.unmount());

it("shows elapsed study time and clears the clock on leaving", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  try {
    authedRequest.mockImplementation(deck);
    await open();
    await vi.advanceTimersByTimeAsync(63000);
    expect(wrapper.get(".session-timer").text()).toBe("1:03");
    wrapper.unmount();
    wrapper = null;
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

describe("FlashcardView, when the deck doesn't load", () => {
  it("says so without the server's reply", async () => {
    authedRequest.mockRejectedValue(serverError());
    await open();

    const error = wrapper.get('[data-testid="flashcards-load-error"]');
    expect(error.get('[role="alert"]').text()).toBe(
      "We couldn't load the flashcardsCheck your connection and try again."
    );
    expect(wrapper.text()).not.toMatch(/API Error|XX000/);
    expect(wrapper.find(".study-container").exists()).toBe(false);
  });

  it("loads the deck from Try again", async () => {
    authedRequest.mockRejectedValue(serverError());
    await open();

    authedRequest.mockImplementation(deck);
    await wrapper.get('[data-testid="flashcards-reload"]').trigger("click");
    await flushPromises();

    expect(wrapper.find('[data-testid="flashcards-load-error"]').exists()).toBe(
      false
    );
    expect(wrapper.find(".study-container").exists()).toBe(true);
  });

  it("stays on the message while a second go fails too", async () => {
    authedRequest.mockRejectedValue(serverError());
    await open();
    await wrapper.get('[data-testid="flashcards-reload"]').trigger("click");
    await flushPromises();

    expect(wrapper.find('[data-testid="flashcards-load-error"]').exists()).toBe(
      true
    );
  });

  it("offers the way back to the dashboard", async () => {
    authedRequest.mockRejectedValue(serverError());
    await open();
    const back = wrapper
      .findAll("button")
      .find((b) => b.text() === "Back to my dashboard");
    await back.trigger("click");
    expect(state.push).toHaveBeenCalledWith("/student");
  });

  it("says a chapter has no deck, and writes nothing", async () => {
    authedRequest.mockResolvedValue([]);
    await open();

    expect(wrapper.find(".empty-container").exists()).toBe(true);
    expect(wrapper.find('[data-testid="flashcards-load-error"]').exists()).toBe(
      false
    );
    expect(
      authedRequest.mock.calls.filter(([, o]) => o?.method === "POST")
    ).toEqual([]);
  });
});
