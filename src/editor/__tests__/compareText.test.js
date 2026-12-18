import { describe, expect, it } from "vitest";
import { compareText } from "../compareText";

describe("chapter conflict comparison", () => {
  it.each([
    ["The visual pathway.", "The retinal pathway.", "visual", "retinal"],
    ["A cell", "A red cell", "", "red "],
    ["Two words", "Two", " words", ""],
    ["  α\nβ", "  α\nγ", "β", "γ"],
    ["Inside 👁️.", "Inside 👁️.", "", ""],
    ["", "New", "", "New"],
    [
      "A red and blue cone",
      "A green and violet cone",
      "red and blue",
      "green and violet",
    ],
  ])(
    "compares %s and %s without losing words",
    (saved, draft, changedA, changedB) => {
      const [a, b] = compareText(saved, draft);
      expect(a.change).toBe(changedA);
      expect(b.change).toBe(changedB);
      expect(a.before + a.change + a.after).toBe(saved);
      expect(b.before + b.change + b.after).toBe(draft);
    }
  );
});
