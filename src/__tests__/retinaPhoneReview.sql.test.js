// @vitest-environment node
import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import manifest from "./fixtures/retinaPhoneReview.json";
import fixture from "../stories/retinaFullReaderData.json";
import { beforePhoneReview } from "../../scripts/lib/retina-phone-review.mjs";
const harness = process.env.HISTORY_SQL_HARNESS;
const hash = (kind, value) => createHash(kind).update(value).digest("hex");
const file = (slug) => readFileSync(`src/widgets/uploads/${slug}.html`, "utf8");
const sql = (row) =>
  readFileSync(`supabase/migrations/${row.migration}`, "utf8");

it.skipIf(!harness || !existsSync(harness))(
  "opts colour blocks in without changing copy and guards placement drift",
  async () => {
    const migration = readFileSync(
      "supabase/migrations/20261210090500_retina_colour_phone_fit.sql",
      "utf8"
    );
    const targets = [
      ...migration.matchAll(/'([a-f0-9-]+)'::uuid, '([a-z]+)'/g),
    ];
    expect(targets).toHaveLength(4);
    const { PGlite } = createRequire(import.meta.url)(harness);
    const db = new PGlite();
    try {
      await db.exec(
        "create table paragraphs(id uuid primary key,content jsonb,updated_at timestamptz)"
      );
      for (const [, id, part] of targets)
        await db.query("insert into paragraphs values($1,$2,null)", [
          id,
          {
            author: "Keep",
            blocks: [
              { type: "paragraph", content: "Concurrent copy" },
              { type: "widget", widgetId: "upload:retina-color-vision", part },
            ],
          },
        ]);
      const rows = async () =>
        (await db.query("select * from paragraphs order by id")).rows;
      const before = await rows();
      await db.exec(migration);
      const after = await rows();
      for (let i = 0; i < before.length; i++) {
        const expected = structuredClone(before[i].content);
        expected.blocks[1].phoneFit = "native";
        expect(after[i].content).toEqual(expected);
      }
      await db.exec(migration);
      expect(await rows()).toEqual(after);
      await db.query(
        "update paragraphs set content=jsonb_set(content,'{blocks,1,phoneFit}','\"custom\"') where id=$1",
        [targets[0][1]]
      );
      const edited = await rows();
      await expect(db.exec(migration)).rejects.toThrow(
        "changed since reviewed"
      );
      expect(await rows()).toEqual(edited);
    } finally {
      await db.close();
    }
  },
  30000
);

it("pins each reviewed upload and fixture and changes only one phone block", () => {
  for (const row of manifest) {
    const html = file(row.slug);
    expect(hash("md5", beforePhoneReview(html))).toBe(row.beforeMd5);
    expect(hash("md5", html)).toBe(row.afterMd5);
    expect(sql(row)).toContain(row.beforeMd5);
    expect(sql(row)).toContain(row.afterMd5);
    expect(html.match(/Open Brain book \(OPENBRAIN-209\)/g)).toHaveLength(1);
    expect(fixture.uploads.find((x) => x.slug === row.slug)).toMatchObject({
      bytes: Buffer.byteLength(html),
      sha256: hash("sha256", html),
    });
  }
});

describe.skipIf(!harness || !existsSync(harness))(
  "phone upload migrations",
  () => {
    it.each(manifest)(
      "$slug: exact file, idempotency, metadata, drift and missing-row guards",
      async (row) => {
        const { PGlite } = createRequire(import.meta.url)(harness);
        const db = new PGlite();
        try {
          await db.exec(
            "create table widget_uploads(slug text primary key,html text,title text,status text,updated_at timestamptz)"
          );
          await db.query(
            "insert into widget_uploads values($1,$2,'Author title','draft',null),('other','Keep me','Other','published',null)",
            [row.slug, beforePhoneReview(file(row.slug))]
          );
          await db.exec(sql(row));
          const rows = async () =>
            (await db.query("select * from widget_uploads order by slug")).rows;
          const once = await rows();
          expect(once.find((x) => x.slug === row.slug)).toMatchObject({
            html: file(row.slug),
            title: "Author title",
            status: "draft",
          });
          expect(once.find((x) => x.slug === "other").html).toBe("Keep me");
          await db.exec(sql(row));
          expect(await rows()).toEqual(once);
          await db.query(
            "update widget_uploads set html='Author edit' where slug=$1",
            [row.slug]
          );
          const edited = await rows();
          await expect(db.exec(sql(row))).rejects.toThrow(
            "changed since reviewed"
          );
          expect(await rows()).toEqual(edited);
          await db.query("delete from widget_uploads where slug=$1", [
            row.slug,
          ]);
          await expect(db.exec(sql(row))).rejects.toThrow(
            "changed since reviewed"
          );
        } finally {
          await db.close();
        }
      },
      30000
    );
  }
);
