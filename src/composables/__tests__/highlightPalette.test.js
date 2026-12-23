import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import {
  HIGHLIGHT_COLORS,
  HIGHLIGHT_FILL,
  HIGHLIGHT_FILL_HOVER,
  HIGHLIGHT_HEX,
  mixWithWhite,
} from "@/composables/useHighlights";

// The board's five (Study panel v3, Figma 3688:6138), in its order.
const BOARD = ["#9386d6", "#e4d460", "#6e9ad9", "#e590c6", "#85ba7a"];
// Keys saved highlights already carry: they must keep resolving.
const SAVED_KEYS = ["yellow", "green", "blue", "pink", "purple"];

const lum = (hex) => {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const INK = "#0a0a0a"; // --color-ink, the text on a mark
const NIGHT = "#1c1c1c"; // the panel's night ground

describe("highlight palette", () => {
  it("is the board's five colours, in the board's order", () => {
    expect(HIGHLIGHT_COLORS.map((c) => c.hex)).toEqual(BOARD);
  });

  it("keeps every stored key, so no saved highlight needs a migration", () => {
    expect([...HIGHLIGHT_COLORS.map((c) => c.value)].sort()).toEqual(
      [...SAVED_KEYS].sort()
    );
    // purple became Violet; each other key keeps its hue
    expect(HIGHLIGHT_HEX.purple).toBe("#9386d6");
    expect(HIGHLIGHT_HEX.yellow).toBe("#e4d460");
  });

  it("derives the text marks from the same hex (one source of truth)", () => {
    for (const { value, hex } of HIGHLIGHT_COLORS) {
      expect(HIGHLIGHT_FILL[value]).toBe(mixWithWhite(hex, 0.6));
      expect(HIGHLIGHT_FILL_HOVER[value]).toBe(hex);
    }
  });

  it("keeps the text on a mark at AA, at rest and under the pointer (light)", () => {
    for (const { value, hex } of HIGHLIGHT_COLORS) {
      expect(ratio(INK, HIGHLIGHT_FILL[value]), value).toBeGreaterThanOrEqual(
        4.5
      );
      expect(ratio(INK, hex), value).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps every swatch visible on the night panel (3:1 for UI) and ink readable on the chosen one", () => {
    for (const { value, hex } of HIGHLIGHT_COLORS) {
      expect(ratio(hex, NIGHT), value).toBeGreaterThanOrEqual(3);
      // a chosen dot in night sits on #1c1c1c; black ink on the swatch (a
      // selected pill, a mark opened in the reader) stays AA
      expect(ratio("#0a0a0a", hex), value).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("is not repeated anywhere else in src: the old hexes are gone", () => {
    const OLD = ["#fcd34d", "#86efac", "#93c5fd", "#f9a8d4", "#c4b5fd"];
    const hits = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const file = path.join(dir, name);
        if (statSync(file).isDirectory()) {
          if (name !== "__tests__" && name !== "source") walk(file);
        } else if (/\.(vue|js|mjs|css)$/.test(name)) {
          const text = readFileSync(file, "utf8").toLowerCase();
          // LabPanel paints its own, unrelated, Tailwind shades.
          if (
            !file.endsWith("LabPanel.vue") &&
            OLD.some((h) => text.includes(h))
          )
            hits.push(file);
        }
      }
    };
    walk(path.join(process.cwd(), "src"));
    expect(hits).toEqual([]);
  });
});
