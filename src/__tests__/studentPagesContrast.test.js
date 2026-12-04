// OPENBRAIN-74: the 4 Dec re-scan of the signed-in pages found text on the
// student pages under WCAG AA (4.5:1) and controls under 32px for a finger.
// These hold the colours each rule now names to AA on the ground it sits on,
// and the touch sizes to the pattern the dashboards use.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { contrastRatio } from "@/helper/contrast";

const read = (path) => readFileSync(resolve(process.cwd(), path), "utf8");
/** The body of the first rule whose selector is exactly `selector`. */
const rule = (source, selector) => {
  const at = source.indexOf(`\n${selector} {`);
  if (at < 0) throw new Error(`no rule "${selector}"`);
  return source.slice(at, source.indexOf("}", at));
};
const hexOf = (text) => /#[0-9a-f]{6}\b/i.exec(text)?.[0];
const rgbHex = (text) => {
  const m = /rgb\((\d+), (\d+), (\d+)\)/.exec(text);
  return m
    ? "#" +
        m
          .slice(1)
          .map((n) => Number(n).toString(16).padStart(2, "0"))
          .join("")
    : undefined;
};
const declared = (body, property) =>
  new RegExp(`\\n  ${property}:([^;]+);`).exec(body)?.[1] ?? "";

const AA = 4.5;

describe("student pages: text reads at AA", () => {
  const card = read("src/components/student/CourseCard.vue");

  it("course card: the professor's name and the chapter action on white", () => {
    for (const selector of [".course-professor", ".module-action"]) {
      const ink = hexOf(declared(rule(card, selector), "color"));
      expect(contrastRatio(ink, "#ffffff"), selector).toBeGreaterThanOrEqual(
        AA
      );
    }
  });

  it("course card: the progress badge on its own tint", () => {
    const badge = rule(card, ".progress-badge");
    expect(
      contrastRatio(
        hexOf(declared(badge, "color")),
        hexOf(declared(badge, "background"))
      )
    ).toBeGreaterThanOrEqual(AA);
  });

  it("course card: the enrolled date is the mute grey at full strength", () => {
    expect(declared(rule(card, ".enrolled-date"), "color").trim()).toBe(
      "rgb(var(--color-mute))"
    );
  });

  it("quiz card: white on the Start button, resting and hovered", () => {
    const quiz = read("src/components/quiz/QuizCard.vue");
    for (const selector of [".start-btn", ".start-btn:hover"]) {
      const ground = hexOf(declared(rule(quiz, selector), "background"));
      expect(contrastRatio("#ffffff", ground), selector).toBeGreaterThanOrEqual(
        AA
      );
    }
  });

  it("enrol page: white on its buttons, and the badge on its dark tint", () => {
    const enrol = read("src/views/EnrollView.vue");
    for (const selector of [
      ".enroll-btn",
      ".enroll-btn:hover:not(:disabled)",
      ".primary-btn",
      ".primary-btn:hover",
    ]) {
      const ground = rgbHex(declared(rule(enrol, selector), "background"));
      expect(contrastRatio("#ffffff", ground), selector).toBeGreaterThanOrEqual(
        AA
      );
    }
    // The badge's tint is 15% of the blue over the page's #1a2332 card:
    // #1f2a3b as the browser paints it.
    const badge = rgbHex(declared(rule(enrol, ".course-badge"), "color"));
    expect(contrastRatio(badge, "#1f2a3b")).toBeGreaterThanOrEqual(AA);
  });

  it("flashcards due: amber text is mixed with ink, never amber on amber", () => {
    const banner = rule(
      read("src/views/StudentDashboardView.vue"),
      ".due-banner"
    );
    const colour = /\n {2}color:([^;]+);/.exec(banner)[1].replace(/\s+/g, "");
    expect(colour).toBe(
      "color-mix(insrgb,rgb(var(--color-warn))55%,rgb(var(--color-ink)))"
    );
  });

  it("flashcard: the flip hint is not dimmed with opacity", () => {
    const flash = read("src/components/flashcard/FlashcardCard.vue");
    expect(rule(flash, ".flip-hint")).not.toMatch(/opacity:/);
    expect(flash).not.toMatch(/\.flip-hint \{\s*opacity/);
  });

  it("flashcard deck: the keyboard hints use the mute token", () => {
    const hints = rule(read("src/views/FlashcardView.vue"), ".keyboard-hints");
    expect(declared(hints, "color").trim()).toBe("rgb(var(--color-mute))");
  });

  it("lab: the output's placeholder lines are a grey that reads on the dark pane", () => {
    const output = read("src/components/lab/CodeOutput.vue");
    expect(output).not.toContain("text-gray-500 italic");
    // Tailwind's gray-400 on the pane's gray-900.
    expect(contrastRatio("#9ca3af", "#111827")).toBeGreaterThanOrEqual(AA);
  });
});

describe("student pages: controls are 32px under a finger", () => {
  const coarse = (source) =>
    source.slice(source.indexOf("@media (pointer: coarse)"));

  it.each([
    ["src/components/student/CourseCard.vue", ".module-action"],
    ["src/components/flashcard/FlashcardGuide.vue", ".fg-dismiss"],
    ["src/views/LabView.vue", ".lab-header button"],
    ["src/views/LabView.vue", ".tab-bar button"],
  ])("%s %s", (path, selector) => {
    const block = coarse(read(path));
    expect(block).toContain(selector);
    expect(block).toMatch(/min-height: 32px/);
  });
});
