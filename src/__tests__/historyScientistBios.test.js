import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// History's scientist bios (hover pictures, as in the Retina): every span the
// migration writes must point at a portrait that ships in public/, carry a
// credited text, and appear once per person.
const sql = readFileSync(
  resolve(
    process.cwd(),
    "supabase/migrations/20261216150000_history_scientist_bios.sql"
  ),
  "utf8"
);
// Spans in the new content only (the guard repeats the old content, which has none).
const spans = [
  ...sql.matchAll(
    /<span id='([a-z0-9-]+)' class='hoverImg' tabindex=\\"0\\" data-hover-src=\\"([^"\\]+)\\" data-hover-alt=\\"([^"\\]+)\\" data-hover-text=\\"([^"\\]+)\\">([^<]+)<\/span>/g
  ),
].map(([, id, src, alt, text, name]) => ({ id, src, alt, text, name }));

describe("History scientist bios migration", () => {
  it("adds one span per person", () => {
    expect(spans.length).toBe(53);
    expect(new Set(spans.map((s) => s.id)).size).toBe(spans.length);
  });

  it("points every span at a portrait in public/", () => {
    for (const { id, src } of spans) {
      expect(src).toBe(`/publicAssets/images/foundations/people/${id}.jpg`);
      expect(existsSync(resolve(process.cwd(), "public" + src))).toBe(true);
    }
  });

  it("credits Wikipedia in every bio and keeps it short", () => {
    for (const { text } of spans) {
      expect(text).toContain("Source: Wikipedia.");
      expect(text.length).toBeLessThan(700);
    }
  });

  it("guards each update on the content it replaces", () => {
    const updates = sql.match(/update public\.paragraphs/g) || [];
    const guards = sql.match(/if n <> 1 then raise exception/g) || [];
    expect(updates.length).toBeGreaterThan(0);
    expect(guards.length).toBe(updates.length);
  });
});
