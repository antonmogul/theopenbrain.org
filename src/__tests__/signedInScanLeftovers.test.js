// OPENBRAIN-74: three things the 4 Dec re-scan of the signed-in pages found
// outside the student pages.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { contrastRatio } from "@/helper/contrast";

const read = (path) => readFileSync(resolve(process.cwd(), path), "utf8");
const rule = (source, selector) => {
  const at = source.indexOf(`\n${selector} {`);
  if (at < 0) throw new Error(`no rule "${selector}"`);
  return source.slice(at, source.indexOf("}", at));
};
const colourOf = (body) =>
  /\n {2}color:([^;]+);/.exec(body)?.[1].replace(/\s+/g, "") ?? "";

describe("sign-in panel", () => {
  it("labels and prompts on the dark panel read at AA", () => {
    const form = read("src/components/Navigation/AuthForm.vue");
    const [, r, g, b] = /rgb\((\d+),(\d+),(\d+)\)/.exec(
      colourOf(rule(form, ".af-panel .text-light"))
    );
    const hex =
      "#" +
      [r, g, b].map((n) => Number(n).toString(16).padStart(2, "0")).join("");
    // The panel is bg-dark, the ink token: #0a0a0a.
    expect(contrastRatio(hex, "#0a0a0a")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("professor dashboard", () => {
  it("its eyebrow is the shared one's colour, the accent deepened with ink", () => {
    const shared = colourOf(
      rule(read("src/styles/dashboard-sections.css"), ".eyebrow-mono")
    );
    const own = colourOf(
      rule(read("src/views/ProfessorDashboardView.vue"), ".eyebrow-mono")
    );
    expect(shared).toBe(
      "color-mix(insrgb,rgb(var(--color-accent))55%,rgb(var(--color-ink)))"
    );
    expect(own).toBe(shared);
  });
});

describe("chapter editor preview", () => {
  it("a citation number does not show the hand or the reader's hover", () => {
    const preview = read("src/components/chapterEditor/BlockPreview.vue");
    const end = preview.indexOf("cursor: inherit;");
    expect(end).toBeGreaterThan(0);
    const selectors = preview.slice(preview.lastIndexOf("*/", end), end);
    for (const selector of [
      ".bp-prose :deep(.citation-ref),",
      ".bp-prose :deep(sup),",
      ".bp-prose :deep(.citation-ref:hover),",
      ".bp-prose :deep(sup:hover) {",
    ]) {
      expect(selectors).toContain(selector);
    }
    const body = preview.slice(end, preview.indexOf("}", end));
    expect(body).toContain("background: none;");
    // The global hover turns the number white: on paper it would vanish.
    expect(body).toContain("color: var(--preview-accent);");
    expect(preview.replace(/\s/g, "")).toContain(
      "--preview-accent:color-mix(insrgb,rgb(var(--color-accent))55%,rgb(var(--color-ink)))"
    );
  });
});

describe("chapter editor under a finger", () => {
  const coarse = (source) =>
    source.slice(source.lastIndexOf("@media (pointer: coarse)"));

  it("block and section tools and the Stays select are 32px", () => {
    const block = coarse(read("src/views/ChapterEditorView.vue"));
    const rules = block.slice(0, block.indexOf("\n}\n"));
    for (const selector of [
      ".ce-tools button",
      ".ce-sec-tools button",
      ".ce-tools .ce-hold select",
    ]) {
      expect(rules).toContain(selector);
    }
    expect(rules.match(/min-height: 32px/g)).toHaveLength(2);
  });

  it("a figure's image tools, the authors' tools and the library's show-more are 32px", () => {
    const figure = coarse(
      read("src/components/chapterEditor/FigureSettings.vue")
    );
    expect(figure).toContain(".fs-tools button");
    expect(figure).toContain("height: 32px;");
    const details = read("src/components/chapterEditor/ChapterDetails.vue");
    const authors = details.slice(details.indexOf("@media (pointer: coarse)"));
    expect(authors).toContain(".cd-author button");
    expect(authors).toContain("height: 32px;");
    const picker = coarse(read("src/components/chapterEditor/MediaPicker.vue"));
    expect(picker).toContain(".mp-more");
    expect(picker).toContain("min-height: 32px;");
  });

  it("the insert plus answers to presses around its 22px circle", () => {
    const block = coarse(read("src/components/chapterEditor/InsertMenu.vue"));
    expect(block).toContain(".im-plus::after");
    expect(block).toContain("inset: -6px;");
  });
});
