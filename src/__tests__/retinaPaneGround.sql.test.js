// @vitest-environment node
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { describe, it, expect } from "vitest";
import {
  beforePaneGround,
  PANE_GROUND_STYLE,
} from "../../scripts/lib/retina-pane-ground.mjs";
import fixture from "../stories/retinaFullReaderData.json";
import { beforePhoneReview } from "../../scripts/lib/retina-phone-review.mjs";
const require = createRequire(import.meta.url);
const harness = process.env.HISTORY_SQL_HARNESS;
const sql = readFileSync(
  "supabase/migrations/20261202060000_retina_pane_ground.sql",
  "utf8"
);
const files = readdirSync("src/widgets/uploads")
  .filter((name) => name.endsWith(".html"))
  .map((name) => ({
    slug: name.slice(0, -5),
    html: readFileSync("src/widgets/uploads/" + name, "utf8"),
  }))
  .filter((row) => row.html.includes(PANE_GROUND_STYLE));
it("gives the entire shared site template the same pane opt-in and pins fixture bytes", () => {
  expect(files).toHaveLength(13);
  for (const row of files) {
    expect(sql).toContain(`'${row.slug}'`);
    expect(row.html.split(PANE_GROUND_STYLE)).toHaveLength(2);
    const entry = fixture.uploads.find((x) => x.slug === row.slug);
    expect(entry.bytes).toBe(Buffer.byteLength(row.html));
    expect(entry.sha256).toBe(
      createHash("sha256").update(row.html).digest("hex")
    );
  }
});
describe.skipIf(!harness || !existsSync(harness))(
  "pane-ground migration",
  () => {
    async function setup() {
      const { PGlite } = require(harness);
      const db = new PGlite();
      await db.exec(
        "create table widget_uploads(slug text primary key, html text, title text, status text, updated_at timestamptz)"
      );
      for (const row of files)
        await db.query(
          "insert into widget_uploads values($1,$2,$1,'published',null)",
          [row.slug, beforePaneGround(row.html)]
        );
      await db.exec(
        "insert into widget_uploads values ('unrelated','Keep me','Other','draft',null)"
      );
      return db;
    }
    it("writes exactly the files, preserves metadata and unrelated edits, and replays without writes", async () => {
      const db = await setup();
      try {
        await db.exec(sql);
        const first = (
          await db.query("select * from widget_uploads order by slug")
        ).rows;
        for (const row of files)
          expect(first.find((x) => x.slug === row.slug).html).toBe(
            beforePhoneReview(row.html)
          );
        expect(first.at(-1)).toMatchObject({
          slug: "unrelated",
          html: "Keep me",
          status: "draft",
        });
        await db.exec(sql);
        expect(
          (await db.query("select * from widget_uploads order by slug")).rows
        ).toEqual(first);
        await db.query(
          "update widget_uploads set html=$1, title='Author title',status='draft' where slug=$2",
          [
            beforePaneGround(files[0].html) + "<!-- author content -->",
            files[0].slug,
          ]
        );
        await db.exec(sql);
        expect(
          (
            await db.query("select * from widget_uploads where slug=$1", [
              files[0].slug,
            ])
          ).rows[0]
        ).toMatchObject({
          html: files[0].html + "<!-- author content -->",
          title: "Author title",
          status: "draft",
        });
      } finally {
        await db.close();
      }
    }, 30000);
    it("aborts atomically if the shared template or opt-in was edited", async () => {
      const db = await setup();
      try {
        await db.query(
          "update widget_uploads set html=replace(html,'--tob-stage: #F3F4F6','--tob-stage: pink') where slug=$1",
          [files.at(-1).slug]
        );
        const before = (
          await db.query("select * from widget_uploads order by slug")
        ).rows;
        await expect(db.exec(sql)).rejects.toThrow("Pane template changed");
        expect(
          (await db.query("select * from widget_uploads order by slug")).rows
        ).toEqual(before);
      } finally {
        await db.close();
      }
    }, 30000);
  }
);
