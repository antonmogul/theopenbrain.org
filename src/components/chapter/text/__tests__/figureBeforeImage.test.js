// A paragraph's own figure is drawn before its picture, as the pane shows
// them, so figure numbers read in order on a phone (OPENBRAIN-79). The
// sub-subsection that is a single paragraph was missed then, which put the
// Retina's Starburst picture (Fig 21) above Direction selectivity (Fig 20)
// once that widget had a number (OPENBRAIN-81).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const PLACES = [
  ["SectionComp.vue", "paragraph"],
  ["SubSection.vue", "subParagraph"],
  ["SubSubSection.vue", "subSubParagraph"],
  ["SubSubSection.vue", "subSubSection"],
];

describe("inline figure before inline image", () => {
  it.each(PLACES)("%s: %s", (file, row) => {
    const source = readFileSync(`src/components/chapter/text/${file}`, "utf8");
    const template = source.slice(0, source.indexOf("<script"));
    const figure = template.lastIndexOf(
      `:animation-id="inlineFigureFor(${row})"`
    );
    const image = template.search(
      new RegExp(`<InlineImages\\s+:paragraph="${row}"`)
    );
    expect(figure).toBeGreaterThan(-1);
    expect(image).toBeGreaterThan(-1);
    expect(figure).toBeLessThan(image);
  });
});
