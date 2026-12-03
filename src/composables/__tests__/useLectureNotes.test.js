import { beforeEach, describe, expect, it, vi } from "vitest";

// The reader's lecture notes for a chapter (OPENBRAIN-59).
const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("@/services/api/client", () => ({
  apiRequest: vi.fn(),
  getSession,
}));

import { resetLectureNotesProbe, useLectureNotes } from "../useLectureNotes";

const rows = [{ id: "n1", content: "Rods", paragraph_id: "p1" }];

beforeEach(() => {
  resetLectureNotesProbe();
  getSession.mockReturnValue({ access_token: "t" });
});

describe("useLectureNotes", () => {
  it("asks for the signed-in reader's notes on one chapter", async () => {
    const request = vi.fn(async () => rows);
    const { lectureNotes, fetchLectureNotes } = useLectureNotes({ request });
    await fetchLectureNotes("the-retina");
    expect(request).toHaveBeenCalledWith(
      "rpc/my_lecture_notes?p_module_slug=the-retina"
    );
    expect(lectureNotes.value).toEqual(rows);
  });

  it("asks nothing for a reader who isn't signed in, or without a chapter", async () => {
    const request = vi.fn(async () => rows);
    const { lectureNotes, fetchLectureNotes } = useLectureNotes({ request });
    getSession.mockReturnValue(null);
    await fetchLectureNotes("the-retina");
    getSession.mockReturnValue({ access_token: "t" });
    await fetchLectureNotes("");
    expect(request).not.toHaveBeenCalled();
    expect(lectureNotes.value).toEqual([]);
  });

  it("asks once per page load while the function isn't pushed yet, and stays quiet", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const request = vi.fn(async () => {
      throw Object.assign(new Error("404"), {
        status: 404,
        response: '{"code":"PGRST202"}',
      });
    });
    const a = useLectureNotes({ request });
    await a.fetchLectureNotes("the-retina");
    await a.fetchLectureNotes("stress");
    const b = useLectureNotes({ request });
    await b.fetchLectureNotes("the-retina");
    expect(request).toHaveBeenCalledTimes(1);
    expect(a.lectureNotes.value).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("has no notes after any other failure, and tries again next time", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const request = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("500"), { status: 500 }))
      .mockResolvedValueOnce(rows);
    const { lectureNotes, fetchLectureNotes } = useLectureNotes({ request });
    await fetchLectureNotes("the-retina");
    expect(lectureNotes.value).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    await fetchLectureNotes("the-retina");
    expect(lectureNotes.value).toEqual(rows);
    warn.mockRestore();
  });

  it("drops a slow answer for a chapter the reader has left", async () => {
    let release;
    const request = vi
      .fn()
      .mockImplementationOnce(() => new Promise((r) => (release = r)))
      .mockResolvedValueOnce([]);
    const { lectureNotes, fetchLectureNotes, clearLectureNotes } =
      useLectureNotes({ request });
    const first = fetchLectureNotes("the-retina");
    clearLectureNotes();
    release(rows);
    await first;
    expect(lectureNotes.value).toEqual([]);
  });
});
