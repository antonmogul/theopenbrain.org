// The dashboards' dates are day first and never a bare numeric date, which
// reads as 11/20 or 20/11 depending on the machine (OPENBRAIN-72, X6).
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  chatTimestamp,
  dateTime,
  dateTimeWithYear,
  relativeLong,
  relativeShort,
  shortDate,
  timeOfDay,
} from "@/utils/format";

describe("relative dates", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-04T12:00:00"));
  });
  afterEach(() => vi.useRealTimers());

  it("relativeShort counts minutes, hours and days for a week", () => {
    expect(relativeShort("")).toBe("");
    expect(relativeShort("2026-12-04T11:59:40")).toBe("just now");
    expect(relativeShort("2026-12-04T11:15:00")).toBe("45m ago");
    expect(relativeShort("2026-12-04T07:00:00")).toBe("5h ago");
    expect(relativeShort("2026-12-01T12:00:00")).toBe("3d ago");
  });

  it("relativeShort then names the day, month and year", () => {
    expect(relativeShort("2026-11-20T10:00:00")).toBe("20 Nov 2026");
    expect(relativeShort("2026-11-20T10:00:00")).not.toMatch(/\//);
  });

  it("relativeLong reads in words, then day first", () => {
    expect(relativeLong(null)).toBe("Never");
    expect(relativeLong("2026-12-04T11:59:40")).toBe("Just now");
    expect(relativeLong("2026-12-04T11:15:00")).toBe("45 min ago");
    expect(relativeLong("2026-12-04T07:00:00")).toBe("5 hours ago");
    expect(relativeLong("2026-12-03T10:00:00")).toBe("Yesterday");
    expect(relativeLong("2026-11-20T10:00:00")).toBe("20 Nov");
  });

  it("relativeLong adds the year when it is not this one", () => {
    expect(relativeLong("2025-11-20T10:00:00")).toBe("20 Nov 2025");
  });
});

// OPENBRAIN-74: the absolute dates and the chat's timestamps were US order
// ("Nov 5", "Nov 5, 3:04 PM") whatever the machine. Day first, like the rest.
describe("absolute dates", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-04T12:00:00"));
  });
  afterEach(() => vi.useRealTimers());

  it("shortDate is day then month, with the year when asked", () => {
    expect(shortDate("")).toBe("");
    expect(shortDate("2026-11-05T10:00:00")).toBe("5 Nov");
    expect(shortDate("2026-11-05T10:00:00", { withYear: true })).toBe(
      "5 Nov 2026"
    );
    expect(shortDate(new Date("2026-11-05T10:00:00"))).toBe("5 Nov");
  });

  it("dateTime is day, month, then the 24-hour time", () => {
    expect(dateTime(null)).toBe("");
    expect(dateTime("2026-11-05T15:04:00")).toBe("5 Nov, 15:04");
    expect(dateTime("2026-11-05T09:04:00")).toBe("5 Nov, 09:04");
  });

  it("dateTimeWithYear adds the year", () => {
    expect(dateTimeWithYear("")).toBe("");
    expect(dateTimeWithYear("2026-11-05T15:04:00")).toBe("5 Nov 2026, 15:04");
  });

  it("timeOfDay is the 24-hour clock", () => {
    expect(timeOfDay("")).toBe("");
    expect(timeOfDay("2026-12-04T15:04:00")).toBe("15:04");
    expect(timeOfDay("2026-12-04T00:07:00")).toBe("00:07");
  });

  it("chatTimestamp is the time today, the weekday this week, then day first", () => {
    expect(chatTimestamp("")).toBe("");
    expect(chatTimestamp("2026-12-04T09:30:00")).toBe("09:30");
    expect(chatTimestamp("2026-12-01T09:30:00")).toBe("Tue");
    expect(chatTimestamp("2026-11-05T09:30:00")).toBe("5 Nov");
    expect(chatTimestamp("2026-11-05T09:30:00")).not.toMatch(/^Nov/);
  });
});
