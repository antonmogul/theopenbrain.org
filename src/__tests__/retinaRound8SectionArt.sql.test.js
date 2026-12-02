// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/retinaStuartSectionArt.json";

const harness = process.env.HISTORY_SQL_HARNESS;
const sql = readFileSync(
  "supabase/migrations/20261202050000_retina_bipolar_section_art.sql",
  "utf8"
);
const slug = "bipolar-cells-diversify-photoreceptor-signals";
const section = fixture.sections.find((s) => s.slug === slug);
async function seed() {
  const { PGlite } = createRequire(import.meta.url)(harness);
  const db = new PGlite();
  await db.exec(`create table modules(id uuid,slug text,status text);
    create table sections(id uuid,module_id uuid,slug text,art jsonb,updated_at timestamptz);`);
  await db.query("insert into modules values($1,'the-retina','published')", [
    fixture.module.id,
  ]);
  for (const s of fixture.sections)
    await db.query("insert into sections values($1,$2,$3,$4,null)", [
      s.id,
      fixture.module.id,
      s.slug,
      { ...s.art, credit: "author credit" },
    ]);
  return db;
}
const rows = async (db) =>
  (await db.query("select * from sections order by id")).rows;
describe.skipIf(!harness || !existsSync(harness))(
  "Round 8 Bipolar cells art",
  () => {
    it("replaces only its placeholder, preserves metadata and replays unchanged", async () => {
      const db = await seed();
      try {
        const before = await rows(db);
        await db.exec(sql);
        const after = await rows(db);
        expect(
          after.filter(
            (row, i) => JSON.stringify(row) !== JSON.stringify(before[i])
          )
        ).toHaveLength(1);
        expect(after.find((s) => s.id === section.id).art).toEqual({
          src: "/publicAssets/images/the-retina/sections/bipolar-dacey-2022.webp",
          alt: "Retinal bipolar cells, Dacey 2022",
          position: "50% 50%",
          credit: "author credit",
        });
        await db.exec(sql);
        expect(await rows(db)).toEqual(after);
      } finally {
        await db.close();
      }
    });
    it.each(["src", "alt", "position", "placeholder"])(
      "refuses author drift in %s without changing any rows",
      async (key) => {
        const db = await seed();
        try {
          await db.query(
            "update sections set art=jsonb_set(art,$1,$2) where id=$3",
            [
              [key],
              JSON.stringify(key === "placeholder" ? false : "author edit"),
              section.id,
            ]
          );
          const before = await rows(db);
          await expect(db.exec(sql)).rejects.toThrow(
            "bipolar section art drift"
          );
          expect(await rows(db)).toEqual(before);
        } finally {
          await db.close();
        }
      }
    );
  }
);

it("ships a pixel-only fundus WebP without EXIF, XMP or ICC metadata", () => {
  const bytes = readFileSync(
    "public/publicAssets/images/the-retina/sections/fundus-left-eye.webp"
  );
  expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
  const chunks = [];
  for (let offset = 12; offset + 8 <= bytes.length;) {
    chunks.push(bytes.toString("ascii", offset, offset + 4));
    const size = bytes.readUInt32LE(offset + 4);
    offset += 8 + size + (size % 2);
  }
  expect(chunks.some((chunk) => ["EXIF", "XMP ", "ICCP"].includes(chunk))).toBe(
    false
  );
});
