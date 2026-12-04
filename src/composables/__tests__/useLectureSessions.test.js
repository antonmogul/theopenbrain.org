// A held lecture is permanent (OPENBRAIN-65): which lectures count as held
// for the dialog, and what the database's refusal reads as.
import { describe, expect, it } from "vitest";
import {
  HELD_LECTURE_MESSAGE,
  heldUntilIso,
  homeTodayIso,
  lectureErrorMessage,
  lectureHeld,
  nextWeekdayIso,
  todayIso,
} from "../useLectureSessions";

// A new lecture's date (OPENBRAIN-73). The instants are fixed in UTC, so
// the home date (America/Toronto) is the same wherever the tests run; the
// browser's own date is the machine's, so the tests that need it say so.
describe("homeTodayIso", () => {
  it("is Montreal's calendar day, whatever UTC says", () => {
    // 4 Dec 03:30 UTC is still the evening of 3 Dec in Montreal (UTC-5).
    expect(homeTodayIso(new Date("2026-12-04T03:30:00Z"))).toBe("2026-12-03");
    expect(homeTodayIso(new Date("2026-12-04T05:30:00Z"))).toBe("2026-12-04");
    // Summer time: UTC-4.
    expect(homeTodayIso(new Date("2026-07-01T03:30:00Z"))).toBe("2026-06-30");
    expect(homeTodayIso(new Date("2026-07-01T04:30:00Z"))).toBe("2026-07-01");
  });
});

describe("heldUntilIso", () => {
  it("is the later of the browser's date and Montreal's", () => {
    for (const at of [
      "2026-12-04T03:30:00Z",
      "2026-12-04T12:00:00Z",
      "2026-12-04T23:30:00Z",
    ]) {
      const now = new Date(at);
      const both = [todayIso(now), homeTodayIso(now)].sort();
      expect(heldUntilIso(now)).toBe(both[1]);
    }
  });
});

describe("nextWeekdayIso", () => {
  // Noon UTC: the same calendar day in Montreal and in every zone the
  // tests are likely to run in (UTC-11 to UTC+11).
  const at = (day) => new Date(`${day}T12:00:00Z`);
  it("is tomorrow from Monday to Thursday", () => {
    expect(nextWeekdayIso(at("2026-11-30"))).toBe("2026-12-01"); // Mon → Tue
    expect(nextWeekdayIso(at("2026-12-03"))).toBe("2026-12-04"); // Thu → Fri
  });
  it("skips the weekend", () => {
    expect(nextWeekdayIso(at("2026-12-04"))).toBe("2026-12-07"); // Fri → Mon
    expect(nextWeekdayIso(at("2026-12-05"))).toBe("2026-12-07"); // Sat → Mon
    expect(nextWeekdayIso(at("2026-12-06"))).toBe("2026-12-07"); // Sun → Mon
  });
  it("crosses a month and a year", () => {
    expect(nextWeekdayIso(at("2026-12-31"))).toBe("2027-01-01"); // Thu → Fri
    expect(nextWeekdayIso(at("2027-01-29"))).toBe("2027-02-01"); // Fri → Mon
  });
  it("is never held, by the browser's date or by Montreal's", () => {
    for (const at of [
      "2026-12-04T03:30:00Z",
      "2026-12-04T23:30:00Z",
      "2026-12-05T04:59:00Z",
      "2026-12-06T12:00:00Z",
    ]) {
      const now = new Date(at);
      const day = nextWeekdayIso(now);
      expect(day > todayIso(now)).toBe(true);
      expect(day > homeTodayIso(now)).toBe(true);
      expect(lectureHeld({ held_on: day }, heldUntilIso(now))).toBe(false);
    }
  });
});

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

  it("compares with the later of the browser's date and Montreal's by default", () => {
    expect(lectureHeld({ held_on: todayIso() })).toBe(true);
    expect(lectureHeld({ held_on: homeTodayIso() })).toBe(true);
    expect(lectureHeld({ held_on: heldUntilIso() })).toBe(true);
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
