import { describe, expect, it } from "vitest";
import { countOf } from "@/utils/format";

// OPENBRAIN-73: "1 students" and "1 modules" on the professor and student pages.
describe("countOf", () => {
  it("uses the singular for exactly one", () => {
    expect(countOf(1, "student")).toBe("1 student");
    expect(countOf(0, "student")).toBe("0 students");
    expect(countOf(12, "chapter")).toBe("12 chapters");
  });

  it("takes a plural that is not the singular plus s", () => {
    expect(countOf(2, "quiz", "quizzes")).toBe("2 quizzes");
    expect(countOf(1, "quiz", "quizzes")).toBe("1 quiz");
  });

  it("reads a missing or text count as a number", () => {
    expect(countOf(undefined, "card")).toBe("0 cards");
    expect(countOf("1", "card")).toBe("1 card");
  });
});
