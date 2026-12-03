// A held lecture is permanent (OPENBRAIN-65): which lectures count as held
// for the dialog, and what the database's refusal reads as.
import { describe, expect, it } from "vitest";
import {
  HELD_LECTURE_MESSAGE,
  lectureErrorMessage,
  lectureHeld,
  todayIso,
} from "../useLectureSessions";

describe("lectureHeld", () => {
  const TODAY = "2026-12-03";
  it("is true from the lecture's own day on", () => {
    expect(lectureHeld({ held_on: "2026-12-02" }, TODAY)).toBe(true);
    expect(lectureHeld({ held_on: "2026-12-03" }, TODAY)).toBe(true);
    expect(lectureHeld({ held_on: "2026-12-04" }, TODAY)).toBe(false);
    expect(lectureHeld({ held_on: "2027-01-01" }, TODAY)).toBe(false);
  });

  it("reads a timestamp as its calendar day", () => {
    expect(lectureHeld({ held_on: "2026-12-03T00:00:00+00:00" }, TODAY)).toBe(
      true
    );
    expect(lectureHeld({ held_on: "2026-12-04T00:00:00+00:00" }, TODAY)).toBe(
      false
    );
  });

  it("is false for a lecture with no usable date, so nothing is hidden by mistake", () => {
    for (const session of [
      null,
      undefined,
      {},
      { held_on: "" },
      { held_on: "soon" },
    ])
      expect(lectureHeld(session, TODAY)).toBe(false);
  });

  it("compares with the browser's own date by default", () => {
    expect(lectureHeld({ held_on: todayIso() })).toBe(true);
    expect(lectureHeld({ held_on: "2999-01-01" })).toBe(false);
  });
});

describe("lectureErrorMessage", () => {
  it("names the rule when the database refuses a held lecture", () => {
    const refused = Object.assign(new Error("HTTP 400"), {
      status: 400,
      response:
        '{"code":"P0001","details":"Held on 2026-12-03.","hint":"A held lecture can\'t be deleted or moved: students\' notes belong to it.","message":"lecture_held"}',
    });
    expect(
      lectureErrorMessage(refused, "The lecture couldn't be deleted.")
    ).toBe(HELD_LECTURE_MESSAGE);
    expect(HELD_LECTURE_MESSAGE).toBe(
      "Held lectures can't be deleted or moved, because students' notes belong to them."
    );
  });

  it("keeps the other refusals as they were", () => {
    expect(lectureErrorMessage({ status: 403 })).toMatch(
      /Only the deck's owner/
    );
    expect(lectureErrorMessage(new Error("boom"), "Fallback.")).toBe(
      "Fallback."
    );
  });
});
