import { beforePhoneReview } from "../../scripts/lib/retina-phone-review.mjs";
// @vitest-environment node
import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { atRailParts } from "./helpers/retinaWidgetsDb.mjs";
const require = createRequire(import.meta.url);
const harness = process.env.HISTORY_SQL_HARNESS;
const sql = readFileSync(
  "supabase/migrations/20261202030000_retina_rail_widget_fit.sql",
  "utf8"
);
const html = beforePhoneReview(
  readFileSync("src/widgets/uploads/retina-color-vision.html", "utf8")
);
const prior = readFileSync(
  "supabase/migrations/20261127079800_retina_colour_rail_parts.sql",
  "utf8"
).split("$html$")[1];
it("publishes exactly the file and changes only its marked layout block", () => {
  expect(sql.split("$html$")[1]).toBe(html);
  expect(atRailParts(html)).toBe(prior);
});
describe.skipIf(!harness || !existsSync(harness))(
  "Retina widget fit migration",
  () => {
    it("updates only the reviewed upload, replays safely and rejects author drift", async () => {
      const { PGlite } = require(harness);
      const db = new PGlite();
      try {
        await db.exec(
          "create table widget_uploads(slug text primary key, html text, updated_at timestamptz)"
        );
        await db.query(
          "insert into widget_uploads values('retina-color-vision',$1,null),('other','unchanged',null)",
          [prior]
        );
        await db.exec(sql);
        const rows = (
          await db.query("select * from widget_uploads order by slug")
        ).rows;
        expect(rows.map((r) => r.html)).toEqual(["unchanged", html]);
        await db.exec(sql);
        expect(
          (await db.query("select * from widget_uploads order by slug")).rows
        ).toEqual(rows);
        await db.exec(
          "update widget_uploads set html='author edit' where slug='retina-color-vision'"
        );
        await expect(db.exec(sql)).rejects.toThrow(/changed since reviewed/);
        expect(
          (
            await db.query(
              "select html from widget_uploads where slug='retina-color-vision'"
            )
          ).rows[0].html
        ).toBe("author edit");
      } finally {
        await db.close();
      }
    });
  }
);
