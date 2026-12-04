// @vitest-environment node
/*
 * OPENBRAIN-78 (3d0ae811): the Counting photons chart takes the pane's
 * ground. One flag on its figure record, written only while it has none.
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const harness = process.env.HISTORY_SQL_HARNESS;
const sql = readFileSync(
  "supabase/migrations/20261205780300_retina_round9_counting_photons_ground.sql",
  "utf8"
);
const config = { images: [{ src: "/keep.webp" }], figureNumber: 10 };

async function seed(extra = {}) {
  const { PGlite } = createRequire(import.meta.url)(harness);
  const db = new PGlite();
  await db.exec(
    "create table animations(animation_key text primary key, config jsonb, updated_at timestamptz)"
  );
  await db.query(
    "insert into animations(animation_key, config) values ('animationRetinaCountingPhotons', $1), ('animationOther', $2)",
    [{ ...config, ...extra }, config]
  );
  return db;
}
const rows = async (db) =>
  (await db.query("select * from animations order by animation_key")).rows;

describe.skipIf(!harness || !existsSync(harness))(
  "Retina round 9 Counting photons ground migration",
  () => {
    it("sets the flag on that figure only, and replays unchanged", async () => {
      const db = await seed();
      try {
        await db.exec(sql);
        const after = await rows(db);
        expect(after[0]).toMatchObject({
          animation_key: "animationOther",
          config,
          updated_at: null,
        });
        expect(after[1].config).toEqual({ ...config, paperBlend: true });
        await db.exec(sql);
        expect(await rows(db)).toEqual(after);
      } finally {
        await db.close();
      }
    });

    it("keeps an author's own value", async () => {
      const db = await seed({ paperBlend: false });
      try {
        await db.exec(sql);
        const [, photons] = await rows(db);
        expect(photons.config.paperBlend).toBe(false);
        expect(photons.updated_at).toBeNull();
      } finally {
        await db.close();
      }
    });

    it("stops when the figure is gone", async () => {
      const db = await seed();
      try {
        await db.exec(
          "delete from animations where animation_key = 'animationRetinaCountingPhotons'"
        );
        await expect(db.exec(sql)).rejects.toThrow("missing figure");
      } finally {
        await db.close();
      }
    });
  }
);
