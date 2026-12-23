import { describe, expect, it } from "vitest";
import {
  chapterNumberOf,
  hashtagsIn,
  placeLabel,
  sectionLabelOf,
} from "@/helper/notebookPlace";

const chapter = {
  sections: [
    {
      id: "a",
      title: "A",
      paragraphs: [
        { id: "p1" },
        { subSection: [{ paragraphs: [{ id: "p2" }] }] },
      ],
    },
    { id: "b", title: "B", paragraphs: [{ id: "p3" }] },
    { id: "box-x", title: "Box", kind: "box", paragraphs: [{ id: "p4" }] },
  ],
};

describe("notebook place", () => {
  it("names the section a paragraph is in, at any depth", () => {
    expect(sectionLabelOf(chapter, "p1")).toBe("1");
    expect(sectionLabelOf(chapter, "p2")).toBe("1");
    expect(sectionLabelOf(chapter, "p3")).toBe("2");
    expect(sectionLabelOf(chapter, "nope")).toBe("");
  });
  it("prints chapter.section, or the box's letter alone", () => {
    expect(placeLabel(chapter, "p3", 1)).toBe("1.2");
    expect(placeLabel(chapter, "p3", "")).toBe("2");
    expect(placeLabel(chapter, "p4", 1)).toBe("A");
  });
  it("reads the chapter number from the reader's address", () => {
    expect(chapterNumberOf("/chapter/2/the-retina")).toBe("2");
    expect(chapterNumberOf("/chapters")).toBe("");
  });
  it("finds #tags in a note, once each", () => {
    expect(hashtagsIn("Check #exam and #review, #exam again")).toEqual([
      "exam",
      "review",
    ]);
    expect(hashtagsIn("no tags, issue #")).toEqual([]);
  });
});
