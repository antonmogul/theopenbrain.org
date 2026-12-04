// @vitest-environment node
/** Runs 20261205790100_history_loewi_v9.sql in PGlite (OPENBRAIN-79).
 * HISTORY_SQL_HARNESS=/absolute/path/to/@electric-sql/pglite npm test --
 * --pool=forks src/__tests__/historyLoewiV9.sql.test.js (the SQL runs are
 * skipped without it; the file checks always run).
 *
 * Maura, 2 Dec: "make the play button background a circle, like the rest of
 * the play buttons in the chapter". Her buttons are discs in her file; the
 * host's HOST_STYLE squares every upload's buttons, so the book block gives
 * hers back.
 */
import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MAX_WIDGET_BYTES,
  buildWidgetDoc,
  staticChecks,
} from "@/widgets/uploaded/widgetHost";

const require = createRequire(import.meta.url);
const harness = process.env.HISTORY_SQL_HARNESS;
const read = (path) => readFileSync(path, "utf8");
const htmlIn = (text) =>
  text.slice(text.indexOf("$w$") + "$w$".length, text.lastIndexOf("$w$"));
const sql = read("supabase/migrations/20261205790100_history_loewi_v9.sql");
const file = read("src/widgets/uploads/loewi-vagusstoff.html");
const previous = htmlIn(
  read("supabase/migrations/20261127100100_history_loewi_v8.sql")
);
const LOEWI_V9_RULE =
  "/* v9 (OPENBRAIN-79): Maura's buttons are discs; the book squares every upload's buttons, so give hers back. */\nhtml[data-ob-book] :is(.bigplay,.ib){border-radius:50%!important}\n";

describe("Loewi v9 migration", () => {
  it("carries the current file, which is v8 plus one book rule", () => {
    expect(htmlIn(sql)).toBe(file);
    expect(file.replace(LOEWI_V9_RULE, "")).toBe(previous);
    const block = file.slice(
      file.indexOf("<!-- Open Brain book:"),
      file.indexOf('<div class="fig">')
    );
    expect(block).toContain(LOEWI_V9_RULE);
    expect(Buffer.byteLength(file)).toBeLessThanOrEqual(MAX_WIDGET_BYTES);
    expect(staticChecks(file).filter((c) => !c.ok)).toEqual([]);
  });

  it("outranks the host's square buttons", () => {
    const doc = buildWidgetDoc(file, {});
    // The host's rule is `button {…!important}` (0,0,1); the book's is
    // `html[data-ob-book] :is(.bigplay,.ib)` (0,2,1), so it wins in any order.
    expect(doc).toMatch(/button,[^{]*\{\s*border-radius:\s*0\s*!important/);
    expect(doc).toContain(
      "html[data-ob-book] :is(.bigplay,.ib){border-radius:50%!important}"
    );
    // Her own rule, unchanged, still says disc.
    expect(file).toMatch(/\.bigplay\{[^}]*border-radius:50%/);
    expect(file).toMatch(/\.ib\{[^}]*border-radius:50%/);
  });
});

describe.skipIf(!harness || !existsSync(harness))(
  "Loewi v9 guarded SQL",
  () => {
    it("replaces v8 once, preserves metadata and refuses later edits", async () => {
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
