/*
 * One ramp table (OPENBRAIN-157). RAMP_HEX in helper/chapterTheme.js is the
 * five subject ramps as hex with their `on` ink; brand.css paints the same
 * values as --color-chapter{,-deep,-soft,-pale,-on,-ground}, the widget kit
 * hands them to uploaded widgets as --ob-*, and a breakout box in the
 * chapter's colour reads its ground and ink from the tokens. This holds
 * them equal, so a ramp can't change in one place and not the others.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { extractTokens } from "../../../scripts/tokens/extract.mjs";
import {
  AA_TEXT,
  DARK_GROUNDS_HEX,
  INK_HEX,
  PAGE_HEX,
  PAPER_HEX,
  RAMPS,
  RAMP_HEX,
  rampFigureLabel,
  rampGround,
  rampLink,
} from "@/helper/chapterTheme";
import { contrastRatio, mixHex } from "@/helper/contrast";
import { widgetTokens } from "@/widgets/uploaded/widgetHost";

const read = (p) => readFileSync(resolve(__dirname, "../../..", p), "utf8");
const tokens = extractTokens(
  read("src/styles/brand.css"),
  read("src/index.css")
);
const up = (hex) => hex.toUpperCase();

describe("RAMP_HEX, the one ramp table", () => {
  it("names the five ramps, each with the four Figma steps and an `on` ink", () => {
    expect(Object.keys(RAMP_HEX)).toEqual([...RAMPS]);
    for (const ramp of RAMPS) {
      expect(Object.keys(RAMP_HEX[ramp]).sort()).toEqual([
        "deep",
        "main",
        "on",
        "pale",
        "soft",
      ]);
      for (const v of Object.values(RAMP_HEX[ramp]))
        expect(v).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
    expect(Object.isFrozen(RAMP_HEX)).toBe(true);
  });

  it("matches brand.css step for step, ink and ground included", () => {
    for (const ramp of RAMPS) {
      const css = tokens.chapter[ramp];
      const hex = RAMP_HEX[ramp];
      expect(css.chapter, ramp).toBe(up(hex.main));
      expect(css["chapter-deep"], ramp).toBe(up(hex.deep));
      expect(css["chapter-soft"], ramp).toBe(up(hex.soft));
      expect(css["chapter-pale"], ramp).toBe(up(hex.pale));
      expect(css["chapter-on"], ramp).toBe(up(hex.on));
      expect(css["chapter-ground"], ramp).toBe(up(hex[rampGround(ramp)]));
    }
  });

  it("grounds a text panel on the main step, or the deep one where main can't carry its ink at AA (move, 4.44:1)", () => {
    expect(rampGround("move")).toBe("deep");
    for (const ramp of ["fund", "perc", "lear", "deve"])
      expect(rampGround(ramp), ramp).toBe("main");
    expect(rampGround("nope")).toBe(rampGround("fund"));
    for (const ramp of RAMPS) {
      const ratio = contrastRatio(
        RAMP_HEX[ramp][rampGround(ramp)],
        RAMP_HEX[ramp].on
      );
      expect(ratio, ramp).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });

  it("colours a link in the text with the step that reads on paper at AA, and with no step where none does (OPENBRAIN-91)", () => {
    expect(rampLink("fund")).toBe("main");
    expect(rampLink("move")).toBe("deep");
    expect(rampLink("lear")).toBe("deep");
    // Teal and amber: 2.74:1 and 2.83:1 at their deep step.
    expect(rampLink("perc")).toBe(null);
    expect(rampLink("deve")).toBe(null);
    expect(rampLink("nope")).toBe(null);
    expect(up(PAPER_HEX)).toBe(tokens.color.light.paper);
    for (const ramp of RAMPS) {
      const step = rampLink(ramp);
      if (step)
        expect(
          contrastRatio(RAMP_HEX[ramp][step], PAPER_HEX),
          ramp
        ).toBeGreaterThanOrEqual(AA_TEXT);
    }
  });

  it("index.css gives each ramp the --reader-link that rampLink names, on light paper only", () => {
    const css = read("src/index.css").replace(/\/\*[\s\S]*?\*\//g, "");
    const TOKEN = { main: "--color-chapter", deep: "--color-chapter-deep" };
    const found = {};
    for (const [, selectors, token] of css.matchAll(
      /([^{}]+)\{\s*--reader-link:\s*var\((--color-chapter(?:-deep)?)\);\s*\}/g
    ))
      for (const selector of selectors.split(",")) {
        const [, ramp] = selector.match(/\[data-chapter="(\w+)"\]/) || [];
        expect(selector, "a ramp, light theme").toMatch(
          /^\s*:root\[data-chapter="\w+"\]:not\(\[data-theme="dark"\]\)\s*$/
        );
        found[ramp] = token;
      }
    const expected = {};
    for (const ramp of RAMPS)
      if (rampLink(ramp)) expected[ramp] = TOKEN[rampLink(ramp)];
    expect(found).toEqual(expected);
    // The links themselves fall back to the accent where there is none.
    expect(css).toMatch(
      /\.citation-ref \{\s*color: rgb\(var\(--reader-link, var\(--color-accent\)\)\);/
    );
    expect(read("src/components/chapter/text/ReferenceList.vue")).toMatch(
      /\.ref-list__source:visited \{\s*color: rgb\(var\(--reader-link, var\(--color-accent\)\)\);/
    );
  });

  // OPENBRAIN-74: the book's contents name each part in its colour on the
  // dark surface, in small type. The main step can't carry that (fund
  // 3.64:1, move 3.84:1); the soft step does for every ramp.
  it("names a part on the dark surface in the soft step, which reads at AA for every ramp", () => {
    const dark = tokens.color.light["dark-surface"];
    expect(contrastRatio(RAMP_HEX.fund.main, dark)).toBeLessThan(AA_TEXT);
    expect(contrastRatio(RAMP_HEX.move.main, dark)).toBeLessThan(AA_TEXT);
    for (const ramp of RAMPS)
      expect(
        contrastRatio(RAMP_HEX[ramp].soft, dark),
        ramp
      ).toBeGreaterThanOrEqual(AA_TEXT);
    const css = read("src/components/book/BookContents.vue").replace(
      /\/\*[\s\S]*?\*\//g,
      ""
    );
    expect(css).toMatch(
      /\.bc__part-head \{[^}]*color: rgb\(var\(--color-chapter-soft\)\);/
    );
  });

  // OPENBRAIN-82 (Maura, 8 Dec): "FIG 01" is in the chapter's colour, in
  // 11px type, on the dark pane, on paper and in every breakout box.
  describe("a figure's label", () => {
    const light = tokens.color.light;
    const deepWithInk = (ramp, share) =>
      mixHex(RAMP_HEX[ramp].deep, INK_HEX, share / 100);

    it("measures against the grounds brand.css paints", () => {
      expect(up(INK_HEX)).toBe(light.ink);
      expect(up(PAGE_HEX)).toBe(light.bg);
      expect(up(PAPER_HEX)).toBe(light.paper);
      for (const [name, hex] of Object.entries(DARK_GROUNDS_HEX))
        expect(up(hex), name).toBe(light[name]);
    });

    it("is the soft step on every dark ground, which reads at AA where the main one can't", () => {
      expect(
        contrastRatio(RAMP_HEX.fund.main, DARK_GROUNDS_HEX["figure-ground"])
      ).toBeLessThan(AA_TEXT);
      for (const ramp of RAMPS) {
        expect(rampFigureLabel(ramp).dark, ramp).toBe("soft");
        for (const [name, ground] of Object.entries(DARK_GROUNDS_HEX))
          expect(
            contrastRatio(RAMP_HEX[ramp].soft, ground),
            `${ramp} on ${name}`
          ).toBeGreaterThanOrEqual(AA_TEXT);
      }
    });

    it("is the deep step on paper and on a pale box, with only as much ink as AA takes", () => {
      expect(RAMPS.map((ramp) => rampFigureLabel(ramp).paper)).toEqual([
        100, 70, 100, 100, 70,
      ]);
      expect(RAMPS.map((ramp) => rampFigureLabel(ramp).pale)).toEqual([
        95, 65, 75, 95, 65,
      ]);
      expect(rampFigureLabel("nope")).toBe(null);
      for (const ramp of RAMPS) {
        const { paper, pale } = rampFigureLabel(ramp);
        const grounds = {
          paper: [PAPER_HEX, PAGE_HEX],
          pale: [RAMP_HEX[ramp].pale],
        };
        for (const [name, share] of Object.entries({ paper, pale })) {
          for (const ground of grounds[name])
            expect(
              contrastRatio(deepWithInk(ramp, share), ground),
              `${ramp} ${name}`
            ).toBeGreaterThanOrEqual(AA_TEXT);
          // No more ink than it takes: the next lighter step misses.
          if (share < 100)
            expect(
              Math.min(
                ...grounds[name].map((ground) =>
                  contrastRatio(deepWithInk(ramp, share + 5), ground)
                )
              ),
              `${ramp} ${name}, one step lighter`
            ).toBeLessThan(AA_TEXT);
        }
      }
    });

    const css = read("src/index.css")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\s+/g, " ")
      .replace(/\( /g, "(")
      .replace(/ \)/g, ")");
    const declared = (selector, name) => {
      const at = css.indexOf(`${selector} {`);
      expect(at, selector).toBeGreaterThan(-1);
      const block = css.slice(at, css.indexOf("}", at));
      const [, value] = block.match(new RegExp(`${name}: ([^;]+);`)) || [];
      return value;
    };
    const deepAt = (share) =>
      share === 100
        ? "rgb(var(--color-chapter-deep))"
        : `color-mix(in srgb, rgb(var(--color-chapter-deep)) ${share}%, rgb(var(--color-ink)))`;

    it("index.css carries those answers, ramp by ramp", () => {
      expect(declared(":root[data-chapter]", "--figure-label-dark")).toBe(
        "rgb(var(--color-chapter-soft))"
      );
      for (const ramp of RAMPS) {
        const selector = `:root[data-chapter="${ramp}"]`;
        const { paper, pale } = rampFigureLabel(ramp);
        expect(declared(selector, "--figure-label-paper"), ramp).toBe(
          deepAt(paper)
        );
        expect(declared(selector, "--figure-label-pale"), ramp).toBe(
          deepAt(pale)
        );
      }
      // Each ground hands its own to the label.
      expect(declared(".figure-pane--dark", "--figure-label")).toBe(
        "var(--figure-label-dark)"
      );
      expect(declared(".figure-pane--paper", "--figure-label")).toBe(
        "var(--figure-label-paper)"
      );
    });

    it("with no ramp is the accent, lightened on dark and darkened on light until it reads", () => {
      expect(declared(":root", "--figure-label-dark")).toBe(
        "color-mix(in srgb, rgb(var(--color-accent)) 70%, #fff)"
      );
      expect(declared(":root", "--figure-label-paper")).toBe(
        "color-mix(in srgb, rgb(var(--color-accent)) 55%, rgb(var(--color-ink)))"
      );
      expect(declared(":root", "--figure-label-pale")).toBe(
        "var(--figure-label-paper)"
      );
      const onDark = mixHex(light.accent, "#ffffff", 0.7);
      for (const [name, ground] of Object.entries(DARK_GROUNDS_HEX))
        expect(contrastRatio(onDark, ground), name).toBeGreaterThanOrEqual(
          AA_TEXT
        );
      const onLight = mixHex(light.accent, INK_HEX, 0.55);
      // Without a ramp a pale box stands on the neutral ramp's pale step.
      for (const ground of [PAPER_HEX, PAGE_HEX, RAMP_HEX.fund.pale])
        expect(contrastRatio(onLight, ground), ground).toBeGreaterThanOrEqual(
          AA_TEXT
        );
    });

    it("a breakout box hands the label its ground's step, and keeps the ink on the chapter's own colour", () => {
      const box = read("src/components/chapter/text/BreakoutBox.vue")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\s+/g, " ");
      const label = (treatment) => {
        const selector = treatment
          ? `.bx-after[data-treatment="${treatment}"] {`
          : ".bx-pause, .bx-after {";
        const at = box.indexOf(selector);
        expect(at, selector).toBeGreaterThan(-1);
        return box
          .slice(at, box.indexOf("}", at))
          .match(/--bx-fig-label: ([^;]+);/)[1];
      };
      expect(label("")).toBe("var(--figure-label-pale)");
      expect(label("dark")).toBe("var(--figure-label-dark)");
      expect(label("plate")).toBe("var(--figure-label-dark)");
      expect(label("chapter")).toBe(
        "rgb(var(--color-chapter-on, 255 255 255))"
      );
    });
  });

  it("is what the widget kit hands uploaded widgets, plate included", () => {
    for (const ramp of RAMPS) {
      const t = widgetTokens(ramp);
      expect(t["--ob-accent"], ramp).toBe(RAMP_HEX[ramp].main);
      expect(t["--ob-accent-deep"], ramp).toBe(RAMP_HEX[ramp].deep);
      expect(t["--ob-on-accent"], ramp).toBe(RAMP_HEX[ramp].on);
    }
    expect(up(widgetTokens("fund")["--ob-plate"])).toBe(
      tokens.color.light["dark-surface"]
    );
    expect(up(widgetTokens("fund")["--ob-plate-2"])).toBe(
      tokens.color.light["dark-surface-2"]
    );
  });
});

describe("contrastRatio (WCAG 2)", () => {
  it("is 21 for black on white, 1 for a colour on itself, and symmetric", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBe(21);
    expect(contrastRatio("#fff", "#000")).toBe(21);
    expect(contrastRatio("#8D4CF6", "#8D4CF6")).toBe(1);
    expect(contrastRatio("#8D4CF6", "#ffffff")).toBe(
      contrastRatio("#ffffff", "#8D4CF6")
    );
  });

  it("gives the measured ratios the treatments were chosen on", () => {
    expect(contrastRatio("#8D4CF6", "#ffffff")).toBeCloseTo(4.67, 2);
    expect(contrastRatio("#1A72F2", "#ffffff")).toBeCloseTo(4.44, 2);
    expect(contrastRatio("#0E61C4", "#ffffff")).toBeCloseTo(5.96, 2);
    expect(contrastRatio("#39D8BA", "#1c1c1c")).toBeCloseTo(9.5, 1);
    expect(contrastRatio("#2A2A2A", "#ffffff")).toBeCloseTo(14.35, 2);
  });

  it("refuses anything that isn't a hex colour", () => {
    expect(() => contrastRatio("red", "#fff")).toThrow(/hex/);
    expect(() => contrastRatio("#12345", "#fff")).toThrow(/hex/);
  });
});
