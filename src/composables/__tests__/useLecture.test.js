import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";

// A lecture opened by its link (OPENBRAIN-59): loading by token, and the
// per-slide note autosave.
vi.mock("@/services/api/client", () => ({
  apiRequest: vi.fn(),
  authedRequest: vi.fn(),
  isApiConfigured: () => true,
}));

import { SAVE_DELAY_MS, noteErrorMessage, useLecture } from "../useLecture";

const TOKEN = "a".repeat(32);
const lecture = (notes = []) => ({
  id: "sess-1",
  title: "Retina, week 3",
  held_on: "2026-12-03",
  deck_title: "Retina",
  slides: [
    { id: "s1", label: "One", layout: "section", props: { title: "One" } },
    { id: "s2", label: "Two", layout: "section", props: { title: "Two" } },
  ],
  notes,
});

function apiError(status, body = "{}") {
  return Object.assign(new Error(`API Error ${status}`), {
    status,
    response: body,
  });
}

let scopes = [];
let load;
let save;
function open(token = TOKEN) {
  const t = ref(token);
  const scope = effectScope();
  scopes.push(scope);
  // Through the variables, so a test can swap what the server says.
  const l = scope.run(() =>
    useLecture(() => t.value, {
      load: (...args) => load(...args),
      save: (...args) => save(...args),
    })
  );
  return { l, t, scope };
}
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  load = vi.fn(async () => lecture());
  save = vi.fn(async () => ({}));
});
afterEach(() => {
  scopes.forEach((s) => s.stop());
  scopes = [];
  vi.useRealTimers();
});

describe("loading", () => {
  it("asks for the lecture by its token and takes the reader's own notes", async () => {
    load = vi.fn(async () =>
      lecture([{ slide_id: "s2", content: "Mine", updated_at: "x" }])
    );
    const { l } = open();
    expect(l.status.value).toBe("loading");
    await settle();
    expect(load).toHaveBeenCalledWith(`rpc/get_lecture?p_token=${TOKEN}`);
    expect(l.status.value).toBe("ready");
    expect(l.lecture.value).toEqual({
      id: "sess-1",
      title: "Retina, week 3",
      heldOn: "2026-12-03",
      deckTitle: "Retina",
    });
    expect(l.entries.value.map((e) => e.id)).toEqual(["s1", "s2"]);
    expect(l.notes.s2).toBe("Mine");
    expect(l.saveState.s2).toBe("saved");
  });

  it("says a malformed link isn't available without asking", async () => {
    const { l } = open("not-a-token");
    await settle();
    expect(l.status.value).toBe("unavailable");
    expect(load).not.toHaveBeenCalled();
  });

  it("never falls back: an unknown token, or the function not pushed yet, is unavailable", async () => {
    load = vi.fn(async () => null);
    const a = open();
    await settle();
    expect(a.l.status.value).toBe("unavailable");

    load = vi.fn(async () => {
      throw apiError(404, '{"code":"PGRST202"}');
    });
    const b = open();
    await settle();
    expect(b.l.status.value).toBe("unavailable");
  });

  it("is an error to retry when the network fails", async () => {
    load = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const { l } = open();
    await settle();
    expect(l.status.value).toBe("error");
    load = vi.fn(async () => lecture());
    l.retry();
    await settle();
    expect(l.status.value).toBe("ready");
  });

  it("brings the notes in after signing in without losing what is being typed", async () => {
    const { l } = open();
    await settle();
    l.setNote("s1", "Half a thou");
    load = vi.fn(async () =>
      lecture([
        { slide_id: "s1", content: "Older, from the server" },
        { slide_id: "s2", content: "From another device" },
      ])
    );
    await l.reload();
    expect(l.status.value).toBe("ready");
    expect(l.notes.s1).toBe("Half a thou");
    expect(l.notes.s2).toBe("From another device");
  });
});

describe("notes", () => {
  it("saves a note once, a moment after the last keystroke", async () => {
    const { l } = open();
    await settle();
    l.setNote("s1", "R");
    l.setNote("s1", "Ro");
    l.setNote("s1", "Rods");
    expect(l.saveState.s1).toBe("pending");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS - 1);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("rpc/save_lecture_note", {
      method: "POST",
      body: JSON.stringify({
        p_token: TOKEN,
        p_slide_id: "s1",
        p_content: "Rods",
      }),
    });
    await settle();
    expect(l.saveState.s1).toBe("saved");
  });

  it("flushes what is waiting, each slide's own note", async () => {
    const { l } = open();
    await settle();
    l.setNote("s1", "One");
    l.setNote("s2", "Two");
    await l.flush();
    expect(save).toHaveBeenCalledTimes(2);
    expect(l.saveState.s1).toBe("saved");
    expect(l.saveState.s2).toBe("saved");
    // Nothing more goes when the timers would have fired.
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS * 2);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("sends the latest text when more was typed while a save was out", async () => {
    let release;
    save = vi.fn(
      () =>
        new Promise((resolve) => {
          release = resolve;
        })
    );
    const { l } = open();
    await settle();
    l.setNote("s1", "First");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(l.saveState.s1).toBe("saving");
    l.setNote("s1", "First, then more");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    // One request per slide at a time.
    expect(save).toHaveBeenCalledTimes(1);
    release({});
    await settle();
    expect(save).toHaveBeenCalledTimes(2);
    expect(JSON.parse(save.mock.calls[1][1].body).p_content).toBe(
      "First, then more"
    );
    release({});
    await settle();
    expect(l.saveState.s1).toBe("saved");
  });

  it("keeps the text and says so when a save fails, and can retry", async () => {
    save = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const { l } = open();
    await settle();
    l.setNote("s1", "Keep me");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(l.saveState.s1).toBe("error");
    expect(l.saveError.s1).toBe("Not saved. Check your connection.");
    expect(l.notes.s1).toBe("Keep me");
    save = vi.fn(async () => ({}));
    await l.retryNote("s1");
    expect(l.saveState.s1).toBe("saved");
    expect(l.saveError.s1).toBeUndefined();
  });

  it("does not send a note that is what the server already has", async () => {
    load = vi.fn(async () => lecture([{ slide_id: "s1", content: "Same" }]));
    const { l } = open();
    await settle();
    l.setNote("s1", "Same!");
    l.setNote("s1", "Same");
    await l.flush();
    expect(save).not.toHaveBeenCalled();
    expect(l.saveState.s1).toBe("saved");
  });

  it("sends an emptied note, which removes it", async () => {
    load = vi.fn(async () => lecture([{ slide_id: "s1", content: "Gone" }]));
    const { l } = open();
    await settle();
    l.setNote("s1", "");
    await l.flush();
    expect(JSON.parse(save.mock.calls[0][1].body).p_content).toBe("");
    expect(l.saveState.s1).toBe("saved");
  });

  it("saves what is waiting when the page goes away", async () => {
    const { l, scope } = open();
    await settle();
    l.setNote("s2", "Last words");
    scope.stop();
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("explains refusals in words", () => {
    expect(noteErrorMessage(apiError(400, "note_too_long"))).toMatch(
      /too long/
    );
    expect(noteErrorMessage(apiError(400, "lecture_not_found"))).toMatch(
      /no longer available/
    );
    expect(noteErrorMessage(apiError(400, "slide_not_found"))).toMatch(
      /no longer part/
    );
    expect(noteErrorMessage(apiError(403, '{"code":"42501"}'))).toMatch(
      /Sign in again/
    );
  });
});
