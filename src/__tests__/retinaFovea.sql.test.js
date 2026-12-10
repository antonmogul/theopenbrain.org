import { beforePhoneReview } from "../../scripts/lib/retina-phone-review.mjs";
// @vitest-environment node
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, it, expect } from "vitest";
const sql = readFileSync(
  "supabase/migrations/20261203570000_retina_fovea_box.sql",
  "utf8"
);
const html = beforePhoneReview(
  readFileSync("src/widgets/uploads/retina-extinction-grid.html", "utf8")
);
it("publishes the exact author upload", () =>
  expect(sql.split("$widget$")[1]).toBe(html));
describe.skipIf(!process.env.HISTORY_SQL_HARNESS)("fovea migration", () => {
  it("inserts after Figure 6, replays without overwriting author edits, and preserves other rows", async () => {
    const { PGlite } = createRequire(import.meta.url)(
      process.env.HISTORY_SQL_HARNESS
    );
    const db = new PGlite();
    try {
      await db.exec(`CREATE TABLE modules(id uuid,slug text);
    CREATE TABLE widget_uploads(slug text primary key,title text,html text,ramp text,status text);
    CREATE TABLE sections(id uuid primary key,module_id uuid,slug text,title text,parent_section_id uuid,anchor_paragraph_id uuid,order_index int,rail boolean,box_treatment text,box_card jsonb);
    CREATE TABLE paragraphs(id uuid primary key,section_id uuid,order_index int,content jsonb);
    INSERT INTO modules VALUES('00000000-0000-4000-8000-000000000000','the-retina');
    INSERT INTO paragraphs VALUES('c8b845f1-30b8-45b8-8dce-dd8ec14d1ab7','af170006-e4c6-441a-af6b-37cb9200f4da',10,'{"blocks":[{"type":"image","figureNumber":6}]}');`);
      await db.exec(sql);
      expect(
        (await db.query("select html from widget_uploads")).rows[0].html
      ).toBe(html);
      expect(
        (await db.query("select anchor_paragraph_id from sections")).rows[0]
          .anchor_paragraph_id
      ).toBe("c8b845f1-30b8-45b8-8dce-dd8ec14d1ab7");
      await db.exec(
        "update widget_uploads set html='author edit'; update sections set title='author title';"
      );
      await db.exec(sql);
      expect((await db.query("select html from widget_uploads")).rows).toEqual([
        { html: "author edit" },
      ]);
      expect((await db.query("select title from sections")).rows).toEqual([
        { title: "author title" },
      ]);
      expect(
        (await db.query("select count(*)::int as n from paragraphs")).rows[0].n
      ).toBe(2);
    } finally {
      await db.close();
    }
  }, 30000);
});
