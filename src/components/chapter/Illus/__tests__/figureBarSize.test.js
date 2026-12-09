/*
 * One size for a figure's row (OPENBRAIN-82; Maura, 8 Dec: "Can we make
 * 'FIG 01', the caption and 'LEGEND' the same text size?"). The label, the
 * title and the legend's control are drawn by five components (the image
 * shell and its dialog heading, the heading of figures with no toolbar, a
 * figure widget's own row, a rail plate's row and its dialog heading); all
 * of them take --figure-bar-size, which index.css sets once.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postcss from "postcss";
import { describe, expect, it } from "vitest";

const read = (p) =>
  readFileSync(resolve(__dirname, "../../../../..", p), "utf8");
const styleOf = (sfc) =>
  [...sfc.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
    .map(([, css]) => css)
    .join("\n");

/* Each row's parts, by the class that draws them. */
const ROWS = {
  "src/components/chapter/Illus/IllustrationPlaceholder.vue": [
    "fig-label",
    "fig-name",
    "fig-legend-btn",
    "fs-label",
    "fs-name",
  ],
  "src/components/chapter/Illus/FigureHeading.vue": [
    "figure-heading__label",
    "figure-heading__title",
  ],
  "src/widgets/figures/shared/FigureBar.vue": [
    "fbar-fig",
    "fbar-title",
    "fbar-legend-btn",
  ],
  "src/components/chapter/text/RailFigure.vue": [
    "rf-label",
    "rf-name",
    "rf-details summary",
    "rf-fs-label",
    "rf-fs-name",
  ],
};

/* Every font size a rule gives one of the parts, as { part: [values] }. */
function sizesOf(file, parts) {
  const found = Object.fromEntries(parts.map((part) => [part, []]));
  postcss.parse(styleOf(read(file))).walkRules((rule) => {
    for (const selector of rule.selectors) {
      // The rule is about the part when the part ends its selector.
      const part = parts.find((name) =>
        new RegExp(`\\.${name}(\\[[^\\]]*\\])?$`).test(selector.trim())
      );
      if (!part) continue;
      rule.walkDecls(/^font(-size)?$/, (decl) => found[part].push(decl.value));
    }
  });
  return found;
}

describe("a figure's row is one size", () => {
  it("index.css names the size once, as a UI size", () => {
    const css = read("src/index.css");
    expect(css.match(/--figure-bar-size:/g)).toHaveLength(1);
    expect(css).toMatch(/--figure-bar-size: var\(--ui-size-11\);/);
  });

  for (const [file, parts] of Object.entries(ROWS))
    it(`${file.split("/").pop()}: the label, the title and the legend's control take it`, () => {
      const sizes = sizesOf(file, parts);
      for (const part of parts) {
        expect(sizes[part].length, `${part} has a size`).toBeGreaterThan(0);
        for (const value of sizes[part])
          expect(value, part).toMatch(/var\(--figure-bar-size\b/);
      }
    });
});
