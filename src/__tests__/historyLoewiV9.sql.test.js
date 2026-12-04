// @vitest-environment node
/** Runs 20261205790100_history_loewi_v9.sql in PGlite (OPENBRAIN-79).
 * HISTORY_SQL_HARNESS=/absolute/path/to/@electric-sql/pglite npm test --
 * --pool=forks src/__tests__/historyLoewiV9.sql.test.js (the SQL run is
 * skipped without it; the file checks always run).
 */
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_WIDGET_BYTES, staticChecks } from "@/widgets/uploaded/widgetHost";
import fixture from "@/stories/historyFullReaderData.json";

const require = createRequire(import.meta.url);
const harness = process.env.HISTORY_SQL_HARNESS;
const read = (path) => readFileSync(path, "utf8");
const htmlIn = (text) =>
  text.slice(text.indexOf("$w$") + "$w$".length, text.lastIndexOf("$w$"));
const sql = read("supabase/migrations/20261205790100_history_loewi_v9.sql");
const file = read("src/widgets/uploads/loewi-vagusstoff.html");
// What the row holds before this migration: v8, live since 27 Nov.
const previous = htmlIn(
  read("supabase/migrations/20261127100100_history_loewi_v8.sql")
);
const V9 = /\/\* v9 \(OPENBRAIN-79[\s\S]*?(?=<\/style>)/;
const block = file.match(V9)?.[0] || "";

describe("Loewi v9 migration", () => {
  it("carries the current file, which is v8 plus one block of the book's rules", () => {
    expect(htmlIn(sql)).toBe(file);
    expect(file.replace(V9, "")).toBe(previous);
    expect(file.match(/<!-- Open Brain book:/g)).toHaveLength(1);
    // Inside the book's block, before the figure.
    expect(file.indexOf(block)).toBeGreaterThan(
      file.indexOf("<!-- Open Brain book:")
    );
    expect(file.indexOf(block)).toBeLessThan(file.indexOf('<div class="fig">'));
    expect(Buffer.byteLength(file)).toBeLessThanOrEqual(MAX_WIDGET_BYTES);
    expect(staticChecks(file).filter((check) => !check.ok)).toEqual([]);
  });

  it("names the file's size and hash, as the fixture does", () => {
    const bytes = Buffer.byteLength(file);
    const sha256 = createHash("sha256").update(file).digest("hex");
    expect(sql).toContain(`-- ${bytes} bytes, sha256 ${sha256}`);
    expect(
      fixture.uploads.find((u) => u.slug === "loewi-vagusstoff")
    ).toMatchObject({ bytes, sha256 });
  });

  it("draws both white play buttons as discs, over the host's square rule (6040783d)", () => {
    // The host squares every button with !important (widgetHost HOST_STYLE):
    // the book's rule must be !important too, and more specific.
    expect(block).toContain(
      "html[data-ob-book] :is(.bigplay,.ib.play){border-radius:50%!important}"
    );
    // Only inside the book: the author's file alone is unchanged.
    for (const line of block.split("\n").filter((l) => l.includes("{")))
      expect(line.startsWith("html[data-ob-book] ")).toBe(true);
  });

  it("draws the big button's triangle as the book's play mark", () => {
    // PlayMark.vue: the triangle is 36.95 of the disc's 100 across and its
    // box is centred 6.175 right of the disc's centre. Here the same path
    // is 16.016 of a 20.18 viewBox, centred 0.805 right of it.
    const size = Number(/\.bigplay svg\{width:([\d.]+)%/.exec(block)[1]);
    const margin = Number(/margin-left:([\d.]+)%!important/.exec(block)[1]);
    expect(block).toContain("html[data-ob-book] .bigplay{padding:0}");
    expect((16.016 / 20.18) * size).toBeCloseTo(36.95, 0);
    expect((0.805 / 20.18) * size + margin / 2).toBeCloseTo(6.175, 0);
  });
});

describe.skipIf(!harness || !existsSync(harness))(
  "Loewi v9 guarded SQL",
  () => {
    it("replaces v8 once, keeps the row's other columns and refuses an edited upload", async () => {
      const { PGlite } = require(harness);
      const db = new PGlite();
      try {
        await db.exec(
          "create table widget_uploads(slug text primary key, html text, title text, updated_at timestamptz default now());"
        );
        await db.query(
          "insert into widget_uploads(slug,html,title) values('loewi-vagusstoff',$1,'Author title'),('other','Unchanged','Other')",
          [previous]
        );
        await db.exec(sql);
        const rows = async () =>
          (await db.query("select * from widget_uploads order by slug")).rows;
        const first = await rows();
        expect(first.find((r) => r.slug === "loewi-vagusstoff")).toMatchObject({
          html: file,
          title: "Author title",
        });
        expect(first.find((r) => r.slug === "other").html).toBe("Unchanged");
        await db.exec(sql);
        expect(await rows()).toEqual(first);
        await db.query(
          "update widget_uploads set html=$1 where slug='loewi-vagusstoff'",
          [previous + "<!-- author edit -->"]
        );
        await expect(db.exec(sql)).rejects.toThrow("expected baseline");
        await db.query(
          "delete from widget_uploads where slug='loewi-vagusstoff'"
        );
        await expect(db.exec(sql)).rejects.toThrow("upload missing");
      } finally {
        await db.close();
      }
    });
  }
);
