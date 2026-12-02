// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import changes from "./fixtures/retinaOriginalImages.json";
import inventory from "../../scripts/figures/retina-original-images.json";

const harness = process.env.HISTORY_SQL_HARNESS;
const sql = readFileSync(
  "supabase/migrations/20261202040000_retina_original_images.sql",
  "utf8"
);
const column = (c) =>
  c.column || (c.table === "paragraphs" ? "content" : "config");
async function seed() {
  const { PGlite } = createRequire(import.meta.url)(harness);
  const db = new PGlite();
  await db.exec(`create table paragraphs(id uuid primary key,content jsonb,updated_at timestamptz);
    create table animations(id uuid primary key,config jsonb,updated_at timestamptz);
    create table sections(id uuid primary key,box_card jsonb,updated_at timestamptz);`);
  for (const c of changes) {
    if (c.key === "fit") continue;
    const value = { authorMetadata: "keep" };
    if (c.table === "paragraphs") {
      value.blocks = [
        { type: "text", content: "Author-edited prose and citations" },
      ];
      if (!c.append)
        value.blocks.push({
          type: "image",
          src: c.before,
          alt: "Keep alt",
          caption: "Keep legend",
        });
    } else if (c.path)
      value.image = { video: c.before, alt: "Keep alt", src: "/keep.webp" };
    else if (c.before !== undefined) value[c.key] = c.before;
    await db.query(`insert into ${c.table}(id,${column(c)}) values ($1,$2)`, [
      c.id,
      value,
    ]);
  }
  for (const table of ["paragraphs", "animations", "sections"])
    await db.query(
      `insert into ${table}(id,${table === "paragraphs" ? "content" : table === "sections" ? "box_card" : "config"}) values ('11111111-1111-1111-1111-111111111111','{"otherChapter":true}')`
    );
  return db;
}
async function snapshot(db) {
  return Promise.all(
    ["paragraphs", "animations", "sections"].map(
      async (table) =>
        (await db.query(`select * from ${table} order by id`)).rows
    )
  );
}
describe.skipIf(!harness || !existsSync(harness))(
  "Retina original image migration",
  () => {
    it("restores every requested source, preserves prose, alt, legends and other chapters, and replays unchanged", async () => {
      const db = await seed();
      try {
        await db.exec(sql);
        for (const c of changes) {
          const row = (
            await db.query(`select * from ${c.table} where id=$1`, [c.id])
          ).rows[0];
          const value = row[column(c)];
          expect(value.authorMetadata).toBe("keep");
          if (c.append) expect(value.blocks.at(-1)).toEqual(c.append);
          else {
            let actual = value;
            for (const key of c.path || [c.key]) actual = actual[key];
            expect(actual).toEqual(c.after);
          }
          if (c.table === "paragraphs") {
            expect(value.blocks[0].content).toBe(
              "Author-edited prose and citations"
            );
            if (!c.append)
              expect(value.blocks[1]).toMatchObject({
                alt: "Keep alt",
                caption: "Keep legend",
              });
          }
        }
        const after = await snapshot(db);
        for (const rows of after)
          expect(rows.find((r) => r.id.startsWith("11111111"))).toMatchObject({
            updated_at: null,
          });
        await db.exec(sql);
        expect(await snapshot(db)).toEqual(after);
      } finally {
        await db.close();
      }
    });
    it.each(["src", "fit", "images", "videoSrc", "video", "fovea"])(
      "rejects author drift in %s atomically",
      async (key) => {
        const db = await seed();
        try {
          const c = changes.find((c) => c.key === key);
          if (c.append)
            await db.query(
              'update paragraphs set content=jsonb_set(content,\'{blocks}\',content->\'blocks\' || \'[{"type":"image","src":"/author.webp"}]\'::jsonb) where id=$1',
              [c.id]
            );
          else
            await db.query(
              `update ${c.table} set ${column(c)}=jsonb_set(${column(c)},$1,'"author change"'::jsonb) where id=$2`,
              [c.path || [c.key], c.id]
            );
          const before = await snapshot(db);
          await expect(db.exec(sql)).rejects.toThrow("drift");
          expect(await snapshot(db)).toEqual(before);
        } finally {
          await db.close();
        }
      }
    );
  }
);
it("ships every replacement file", () => {
  for (const c of changes) {
    if (c.key === "fit") continue;
    const sources = c.append
      ? [c.append.src]
      : c.key === "images"
        ? c.after.map((i) => i.src)
        : [c.after];
    for (const src of sources) expect(existsSync(`public${src}`)).toBe(true);
  }
});

it("keeps the nine restored WebPs byte-for-byte identical to the original site", () => {
  const originals = inventory.filter(
    (i) => i.kind === "inline" && i.key !== "RodBySchultze"
  );
  expect(originals).toHaveLength(9);
  for (const image of originals)
    expect(
      createHash("sha256")
        .update(readFileSync(`public${image.currentSource}`))
        .digest("hex")
    ).toBe(image.sha256);
});
