import { afterEach, describe, expect, it, vi } from "vitest";
import {
  draftKey,
  clearChapterDrafts,
  readDraft,
  storeDraft,
  insertAnchor,
  restoreTarget,
} from "../chapterDraft";

const key = draftKey("one", "the-retina");
const rows = ["a", "b", "c"].map((id) => ({
  id,
  content: { blocks: [{ type: "text", content: id }] },
}));
const copy = {
  sectionId: "s",
  id: "a",
  original: JSON.stringify(rows[0].content.blocks),
  text: "local",
  blocks: [{ type: "text", content: "local" }],
};
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("chapter block recovery", () => {
  it("scopes a copy to the signed-in author, chapter and tab", () => {
    expect(storeDraft(draftKey(null, "m"), copy)).toBe(false);
    expect(storeDraft(key, copy)).toBe(true);
    expect(readDraft(key)).toEqual(copy);
    expect(localStorage.getItem(key)).toBeNull();
    expect(readDraft(draftKey("two", "the-retina"))).toBeNull();
    expect(readDraft(draftKey("one", "history"))).toBeNull();
    storeDraft(draftKey("one", "history"), copy);
    storeDraft(draftKey("one-more", "the-retina"), copy);
    sessionStorage.setItem("other", "unrelated");
    clearChapterDrafts("one");
    expect(readDraft(key)).toBeNull();
    expect(readDraft(draftKey("one", "history"))).toBeNull();
    expect(readDraft(draftKey("one-more", "the-retina"))).toEqual(copy);
    expect(sessionStorage.getItem("other")).toBe("unrelated");
  });
  it("refuses to apply an old copy over changed or deleted text", () => {
    expect(restoreTarget(copy, rows)).toEqual({ id: "a" });
    expect(restoreTarget(copy, rows.slice(1))).toBeNull();
    expect(
      restoreTarget(copy, [{ ...rows[0], content: { blocks: [] } }])
    ).toBeNull();
  });
  it("relocates only an insert still between the original neighbours", () => {
    const draft = { sectionId: "s", kind: "quote", ...insertAnchor(rows, 1) };
    expect(restoreTarget(draft, [rows[2], ...rows.slice(0, 2)])).toEqual({
      sectionId: "s",
      kind: "quote",
      index: 2,
    });
    expect(restoreTarget(draft, [rows[0], rows[2], rows[1]])).toBeNull();
    expect(restoreTarget(draft, [rows[0]])).toBeNull();
    expect(restoreTarget({ ...draft, ...insertAnchor([], 0) }, []).index).toBe(
      0
    );
    expect(
      restoreTarget({ ...draft, ...insertAnchor(rows, 3) }, rows).index
    ).toBe(3);
  });
  it("preserves plain text if the draft cannot reopen safely", () => {
    for (const blocks of [
      null,
      [{ type: "list", items: "oops" }],
      [{ type: "list", items: [{}] }],
    ]) {
      storeDraft(key, { ...copy, blocks });
      expect(readDraft(key)).toEqual({ ...copy, blocks: null });
    }
  });
  it("falls back to fresh plain text on quota errors instead of showing a stale copy", () => {
    storeDraft(key, copy);
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new Error("Quota");
    });
    expect(storeDraft(key, { ...copy, text: "new words" })).toBe(false);
    expect(readDraft(key)).toEqual({
      sectionId: "s",
      blocks: null,
      text: "new words",
    });
  });
  it("tolerates invalid data and unavailable storage", () => {
    sessionStorage.setItem(key, "invalid");
    expect(readDraft(key)).toBeNull();
    vi.stubGlobal("sessionStorage", null);
    expect(readDraft(key)).toBeNull();
    expect(storeDraft(key, copy)).toBe(false);
    expect(() => clearChapterDrafts("one")).not.toThrow();
  });
});
