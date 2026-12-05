// @vitest-environment node
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { beforeLinks } from "./helpers/retinaWidgetsDb.mjs";
const require = createRequire(import.meta.url);
const harness = process.env.HISTORY_SQL_HARNESS;
const sql = readFileSync(
  "supabase/migrations/20261205790200_retinabox_links.sql",
  "utf8"
);
const html = readFileSync("src/widgets/uploads/retina-retinabox.html", "utf8");
const md5 = (text) => createHash("md5").update(text).digest("hex");
// The upload as 066200 left it, which is what production holds.
const prior = beforeLinks(html);
const block = sql.split("$ob79links$")[1];

it("appends exactly the marked block, and the result is the file", () => {
  expect(md5(prior)).toBe("e2767dd6a3d55b78baab37012ad2412d");
  expect(sql).toContain(`'${md5(prior)}', '${md5(html)}'`);
  expect(prior.split("</head>")).toHaveLength(2);
  expect(prior.replace("</head>", block)).toBe(html);
  expect(block.startsWith("<!-- Open Brain book (OPENBRAIN-79):")).toBe(true);
});

it("acts only where the host opens links, and leaves the author's code alone", () => {
  expect(block).toContain('typeof window.OB.open === "function"');
  // One comment, one style, one script: nothing of the author's is inside.
  expect(block.match(/<(style|script)>/g)).toEqual(["<style>", "<script>"]);
  expect(html.split(block)).toHaveLength(2);
});

describe.skipIf(!harness || !existsSync(harness))(
  "RetINaBox links migration",
  () => {
    it("updates only the reviewed upload, replays safely and rejects author drift", async () => {
      const { PGlite } = require(harness);
      const db = new PGlite();
      try {
        await db.exec(
          "create table widget_uploads(slug text primary key, html text, updated_at timestamptz)"
        );
        await db.query(
          "insert into widget_uploads values('retina-retinabox',$1,null),('other','<head></head>',null)",
          [prior]
        );
        await db.exec(sql);
        const rows = (
          await db.query("select * from widget_uploads order by slug")
        ).rows;
        expect(rows.map((r) => r.html)).toEqual(["<head></head>", html]);
        expect(rows[0].updated_at).toBeNull();
        await db.exec(sql);
        expect(
          (await db.query("select * from widget_uploads order by slug")).rows
        ).toEqual(rows);
        await db.exec(
          "update widget_uploads set html=html || '<!-- author edit -->' where slug='retina-retinabox'"
        );
        await expect(db.exec(sql)).rejects.toThrow(/changed since reviewed/);
        expect(
          (
            await db.query(
              "select html from widget_uploads where slug='retina-retinabox'"
            )
          ).rows[0].html
        ).toBe(`${html}<!-- author edit -->`);
      } finally {
        await db.close();
      }
    });
  }
);
