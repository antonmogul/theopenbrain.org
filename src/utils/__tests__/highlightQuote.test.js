// OPENBRAIN-67: the creator overview's "Trending highlights" read a column
// that does not exist and listed five empty quotes.
import { describe, expect, it } from "vitest";
import { highlightQuote } from "@/utils/format";

describe("highlightQuote", () => {
  it("quotes the passage from the highlights column", () => {
    expect(
      highlightQuote({ selected_text: "Rods support dim-light vision" })
    ).toBe("“Rods support dim-light vision”");
  });

  it("cuts a long passage and says so", () => {
    const quote = highlightQuote({ selected_text: "a".repeat(200) });
    expect(quote).toBe(`“${"a".repeat(80)}…”`);
  });

  it("returns nothing rather than a pair of empty quotes", () => {
    expect(highlightQuote({})).toBe("");
    expect(highlightQuote({ selected_text: "   " })).toBe("");
    expect(highlightQuote(null)).toBe("");
  });
});
