// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import fixture from "../stories/retinaFullReaderData.json";

const harness = process.env.HISTORY_SQL_HARNESS;
const sql = readFileSync(
  "supabase/migrations/20261210070100_retina_phone_box_cards.sql",
  "utf8"
);
const hint = "For this test, hold your phone at arm’s length in landscape.";
const card = {
  image: { src: "/cover.webp", alt: "Authored cover" },
  quote: "",
};

it("previews the two card settings in the published-reader story", () => {
  const box = (slug) => fixture.sections.find((s) => s.slug === slug).box_card;
  expect(box("box-colour-vision").darken).toBe(false);
  expect(box("box-blind-spot").phoneHint).toBe(hint);
});

describe.skipIf(!harness || !existsSync(harness))("phone box card SQL", () => {
  it("changes only missing keys on Retina boxes, preserving edits and replaying unchanged", async () => {
    const { PGlite } = createRequire(import.meta.url)(harness);
    const db = new PGlite();
    try {
      await db.exec(`
        create table modules(id int, slug text);
        create table sections(id int, module_id int, slug text, box_card jsonb, updated_at timestamptz);
        insert into modules values (1, 'the-retina'), (2, 'other');
      `);
      for (const [id, module, slug, data] of [
        [1, 1, "box-colour-vision", card],
        [2, 1, "box-blind-spot", card],
        [3, 2, "box-colour-vision", card],
        [4, 1, "box-colour-vision", { ...card, darken: true }],
        [5, 1, "box-blind-spot", { ...card, phoneHint: "Author's edit" }],
        [6, 1, "box-fovea", card],
        [7, 1, "box-blind-spot", null],
      ])
        await db.query("insert into sections values ($1,$2,$3,$4,null)", [
          id,
          module,
          slug,
          data,
        ]);
      const all = async () =>
        (await db.query("select * from sections order by id")).rows;
      const before = await all();
      await db.exec(sql);
      const after = await all();
      expect(after[0].box_card).toEqual({ ...card, darken: false });
      expect(after[1].box_card).toEqual({ ...card, phoneHint: hint });
      expect(after.slice(2)).toEqual(before.slice(2));
      await db.exec(sql);
      expect(await all()).toEqual(after);
    } finally {
      await db.close();
    }
  });
});
