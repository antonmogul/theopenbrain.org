// The dashboards' dates are day first and never a bare numeric date, which
// reads as 11/20 or 20/11 depending on the machine (OPENBRAIN-72, X6).
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { relativeLong, relativeShort } from "@/utils/format";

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
