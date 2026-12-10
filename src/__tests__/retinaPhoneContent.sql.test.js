// @vitest-environment node
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import data from "./fixtures/retinaPhoneContent.json";

// The dated fixture projects only changed columns; these sentinel keys
// exercise preservation of prose and editor metadata without copying a chapter.
data.paragraphs = data.paragraphs.map((p) => ({
  ...p,
  content: {
    blocks: [{ type: "text", content: "Preserved author prose" }],
    keep: "Editor metadata",
    ...p.content,
  },
}));

const harness = process.env.HISTORY_SQL_HARNESS;
const sql = readFileSync(
  "supabase/migrations/20261210080100_retina_phone_content.sql",
  "utf8"
);
async function fresh() {
  const { PGlite } = createRequire(import.meta.url)(harness);
  const db = new PGlite();
  await db.exec(`
    create table modules(id uuid primary key, slug text, credits jsonb, updated_at timestamptz);
    create table sections(id uuid primary key, module_id uuid, slug text);
    create table animations(id uuid primary key, animation_key text);
    create table paragraphs(id uuid primary key, section_id uuid, order_index int, animation_id uuid, content jsonb, updated_at timestamptz);
  `);
  await db.query("insert into modules values ($1,$2,$3,null)", [
    data.module.id,
    data.module.slug,
    data.module.credits,
  ]);
  for (const s of data.sections)
    await db.query("insert into sections values ($1,$2,$3)", [
      s.id,
      s.module_id,
      s.slug,
    ]);
  for (const a of data.animations)
    await db.query("insert into animations values ($1,$2)", [
      a.id,
      a.animation_key,
    ]);
  for (const p of data.paragraphs)
    await db.query("insert into paragraphs values ($1,$2,$3,$4,$5,null)", [
      p.id,
      p.section_id,
      p.order_index,
      p.animation_id,
      p.content,
    ]);
  return db;
}
const rows = async (db) =>
  (await db.query("select * from paragraphs order by id")).rows;
const fovea = "b0173343-657f-409f-b4bc-c4518baaefdd";
const hidden = "08333789-23e1-4864-bb75-de07fc3447d4";
const legend =
  "In the fovea, all neuron types other than cone photoreceptors are pushed aside, so that light directly reaches cones without passing through other retinal layers.";

describe.skipIf(!harness || !existsSync(harness))(
  "Retina phone content in isolated Postgres",
  () => {
    it("changes only the requested keys and replays without touching rows", async () => {
      const db = await fresh();
      try {
        await db.exec(sql);
        const after = await rows(db);
        for (const original of data.paragraphs) {
          const p = after.find((p) => p.id === original.id);
          const expected = structuredClone(original);
          const move = data.moves.find((m) => m[0] === p.id);
          if (move)
            expected.content.animationFlags = {
              ...expected.content.animationFlags,
              inlineAfter: move[2],
            };
          if (p.id === hidden)
            expected.content.animationFlags = {
              ...expected.content.animationFlags,
              inlineHidden: true,
            };
          if (p.id === fovea)
            expected.content.blocks.find((b) => b.type === "image").caption =
              legend;
          const { updated_at, ...content } = p;
          expect(content).toEqual(expected);
        }
        const credits = (await db.query("select credits from modules")).rows[0]
          .credits;
        expect(credits).toEqual(
          JSON.parse(
            JSON.stringify(data.module.credits).replaceAll(
              "Vision Health Research Network",
              "Vision Science Research Network"
            )
          )
        );
        await db.exec(sql);
        expect(await rows(db)).toEqual(after);
      } finally {
        await db.close();
      }
    });

    it("keeps a creator's placement and legend, and refuses changed or occupied targets", async () => {
      const db = await fresh();
      try {
        const [one, two, three, four] = data.moves;
        await db.query(
          "update paragraphs set content = jsonb_set(content, '{animationFlags}', '{\"inlineAfter\":\"authors-choice\"}') where id=$1",
          [one[0]]
        );
        await db.query("update paragraphs set animation_id=null where id=$1", [
          two[0],
        ]);
        await db.query("update paragraphs set animation_id=$1 where id=$2", [
          data.animations[0].id,
          three[2],
        ]);
        await db.query(
          "update sections set slug='box-protected' where id=(select section_id from paragraphs where id=$1)",
          [four[0]]
        );
        await db.query(
          "update paragraphs set content=jsonb_set(content,'{blocks,0,caption}','\"Author legend\"') where id=$1",
          [fovea]
        );
        const before = await rows(db);
        await db.exec(sql);
        const after = await rows(db);
        for (const id of [one[0], two[0], three[0], four[0], fovea])
          expect(after.find((p) => p.id === id)).toEqual(
            before.find((p) => p.id === id)
          );
      } finally {
        await db.close();
      }
    });

    it("does nothing in another chapter", async () => {
      const db = await fresh();
      try {
        await db.exec("update modules set slug='other'");
        const before = await rows(db);
        await db.exec(sql);
        expect(await rows(db)).toEqual(before);
      } finally {
        await db.close();
      }
    });
  }
);
