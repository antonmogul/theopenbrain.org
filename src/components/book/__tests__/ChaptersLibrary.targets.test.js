// @vitest-environment node
// OPENBRAIN-74: on a touch screen the small links on /chapters ("Sign in" in
// the band, "Creator console", the Storybook link in the foot) are at least
// 32px to press. They were 26px. A stylesheet rule, so it is read here; the
// measured heights are in the pull request.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(__dirname, "../ChaptersLibrary.vue"), "utf8")
  .split("<style scoped>")[1]
  .replace(/\/\*[\s\S]*?\*\//g, "");

describe("/chapters tap targets", () => {
  it("gives the band's links and the foot's link 32px on a coarse pointer", () => {
    const [, block] =
      css.match(/@media \(pointer: coarse\) \{([\s\S]*?\n {2}\})\s*\}/) || [];
    expect(block, "a coarse-pointer rule").toBeTruthy();
    const [, selectors, rules] = block.match(/([^{]+)\{([^}]+)\}/);
    expect(selectors.split(",").map((s) => s.trim())).toEqual([
      ".band__link",
      ".library-foot a",
    ]);
    expect(rules).toMatch(/min-height: 32px;/);
    // An inline box ignores min-height.
    expect(rules).toMatch(/display: inline-flex;/);
  });
});
