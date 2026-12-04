// @vitest-environment node
/*
 * OPENBRAIN-78: Stuart's Retina notes of 2-3 Dec, how long three things
 * stay in the pane. The migration writes placement flags; the reader's
 * transform must then carry them to the page.
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { transformParagraph } from "@/composables/chapterTransform.mjs";

const harness = process.env.HISTORY_SQL_HARNESS;
const sql = readFileSync(
  "supabase/migrations/20261205780200_retina_round9_figure_timing.sql",
  "utf8"
);

const RP = "25c06831-36f4-463e-bc44-1e315a7ba388";
const NORMAL = "8b3cb725-e2ec-40ec-84da-9fcbfdaf7bfb";
const SEVEN = "d7a851b1-578c-4c8b-bd25-100f0aa5ddb7";
const OTHER = "11111111-1111-1111-1111-111111111111";
const blocks = [{ type: "text", content: "Kept." }];

async function seed(flags = {}) {
  const { PGlite } = createRequire(import.meta.url)(harness);
  const db = new PGlite();
  await db.exec(
    "create table paragraphs(id uuid primary key, content jsonb, animation_id uuid, updated_at timestamptz)"
  );
  for (const id of [RP, NORMAL, SEVEN, OTHER])
    await db.query("insert into paragraphs(id, content) values ($1, $2)", [
      id,
      { blocks, ...(flags[id] ? { animationFlags: flags[id] } : {}) },
    ]);
  return db;
}
const rows = async (db) =>
  Object.fromEntries(
    (await db.query("select * from paragraphs order by id")).rows.map((r) => [
      r.id,
      r,
    ])
  );

describe.skipIf(!harness || !existsSync(harness))(
  "Retina round 9 figure timing migration",
  () => {
    it("writes the three flags, keeps everything else and replays unchanged", async () => {
      const db = await seed({ [NORMAL]: { stage: "Kept" } });
      try {
        await db.exec(sql);
        const after = await rows(db);
        expect(after[RP].content).toEqual({
          blocks,
          animationFlags: { hold: "next" },
        });
        expect(after[NORMAL].content).toEqual({
          blocks,
          animationFlags: { stage: "Kept", room: 0.25 },
        });
        expect(after[SEVEN].content).toEqual({
          blocks,
          animationFlags: { room: 0.25 },
        });
        expect(after[OTHER]).toMatchObject({
          content: { blocks },
          updated_at: null,
        });

        // What the reader makes of them: the film's hold and room on its
        // figure, and room on the paragraph that has no figure.
        const figure = (id) =>
          transformParagraph({
            ...after[id],
            animation_id: "a",
            animation_key: "animationX",
          }).animation;
        expect(figure(RP).hold).toBe("next");
        expect(figure(NORMAL).room).toBe(0.25);
        expect(transformParagraph(after[SEVEN])).toMatchObject({ room: 0.25 });

        await db.exec(sql);
        expect(await rows(db)).toEqual(after);
      } finally {
        await db.close();
      }
    });

    it("keeps an author's own choice, and treats a null as none", async () => {
      const db = await seed({
        [RP]: { hold: 0 },
        [NORMAL]: { room: 1 },
        [SEVEN]: { room: null },
      });
      try {
        await db.exec(sql);
        const after = await rows(db);
        expect(after[RP].content.animationFlags).toEqual({ hold: 0 });
        expect(after[RP].updated_at).toBeNull();
        expect(after[NORMAL].content.animationFlags).toEqual({ room: 1 });
        expect(after[SEVEN].content.animationFlags).toEqual({ room: 0.25 });
      } finally {
        await db.close();
      }
    });

    it("stops, changing nothing, when a paragraph is gone", async () => {
      const db = await seed();
      try {
        await db.query("delete from paragraphs where id = $1", [SEVEN]);
        const before = await rows(db);
        await expect(db.exec(sql)).rejects.toThrow("missing paragraph");
        expect(await rows(db)).toEqual(before);
      } finally {
        await db.close();
      }
    });
  }
);
