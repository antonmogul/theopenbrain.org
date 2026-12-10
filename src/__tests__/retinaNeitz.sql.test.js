// @vitest-environment node
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import data from "./fixtures/retinaFigureRenumberFovea.json";

const harness = process.env.HISTORY_SQL_HARNESS;
const sql = readFileSync(
  "supabase/migrations/20261210080200_retina_neitz_myopia.sql",
  "utf8"
);
const previous = readFileSync(
  "supabase/migrations/20261209810200_retina_figure_renumber_fovea.sql",
  "utf8"
);
const EYE = "44abc9e0-eda6-4eca-b335-0d2301e26b14";
const BOX = "fc086d5b-c4ee-5fd3-8299-93edd1876b72";
const ANCHOR = "8db9c849-1cbf-4217-a4cd-d0da1597705e";
const FILM = "02080000-0000-4000-8000-000000000002";
const PLACEMENT = "02080000-0000-4000-8000-000000000003";
const rows = async (db, table) =>
  (await db.query(`select * from ${table} order by id`)).rows;

async function fresh() {
  const { PGlite } = createRequire(import.meta.url)(harness);
  const db = new PGlite();
  await db.exec(`
    create table modules(id uuid primary key, slug text);
    create table animations(id uuid primary key, animation_key text unique not null, title text not null,
      config jsonb not null, media_type text, interaction_type text, video_file_url text, component_name text, file_size_bytes int, updated_at timestamptz);
    create table sections(id uuid primary key, module_id uuid references modules, slug text, order_index int,
      animation_id uuid references animations, parent_section_id uuid, anchor_paragraph_id uuid);
    create table paragraphs(id uuid primary key, section_id uuid references sections, order_index int,
      animation_id uuid references animations, content jsonb not null, has_animation boolean,
      animation_trigger text, is_subsection_header boolean, subsection_level int, updated_at timestamptz,
      unique(section_id,order_index));
  `);
  await db.query("insert into modules values ($1,$2)", [
    data.module.id,
    data.module.slug,
  ]);
  for (const a of data.animations)
    await db.query(
      "insert into animations(id,animation_key,title,config) values ($1,$2,$3,$4)",
      [a.id, a.animation_key, a.title, a.config]
    );
  for (const s of data.sections)
    await db.query(
      "insert into sections(id,module_id,slug,order_index) values ($1,$2,$3,$4)",
      [s.id, data.module.id, s.slug, s.order_index]
    );
  for (const p of data.paragraphs)
    await db.query(
      "insert into paragraphs(id,section_id,order_index,animation_id,content) values ($1,$2,$3,$4,$5)",
      [p.id, p.section_id, p.order_index, p.animation_id, p.content]
    );
  // Live box placement verified by anonymous GET, 10 December 2026. The
  // earlier numbering fixture deliberately excludes all breakout boxes.
  await db.query(
    "insert into sections(id,module_id,slug,parent_section_id,anchor_paragraph_id) values ($1,$2,'box-refractive-errors',$3,$4)",
    [BOX, data.module.id, EYE, ANCHOR]
  );
  await db.exec(previous);
  return db;
}

it("restores the exact 2023 Neitz film from repository commit 90d22380", () => {
  const film = readFileSync(
    "public/publicAssets/videos/retina/neitz-myopia.mp4"
  );
  expect(film.length).toBe(19730120);
  expect(createHash("sha256").update(film).digest("hex")).toBe(
    "80ddf69dd5816d2ce1979d5762950efc7de9e4e03b553c277ca457252cf350b6"
  );
  expect(
    existsSync("public/publicAssets/videos/retina/neitz-myopia.webp")
  ).toBe(true);
});

describe.skipIf(!harness || !existsSync(harness))(
  "Neitz placement and renumbering in isolated Postgres",
  () => {
    it("inserts Fig 4 after the box, numbers 1-37 in order, preserves prose/boxes and replays", async () => {
      const db = await fresh();
      try {
        const before = await rows(db, "paragraphs");
        const sections = await rows(db, "sections");
        await db.exec(sql);
        const paragraphs = await rows(db, "paragraphs");
        const animations = await rows(db, "animations");
        const film = animations.find((a) => a.id === FILM);
        expect(film.video_file_url).toBe(
          "/publicAssets/videos/retina/neitz-myopia.mp4"
        );
        expect(film.config.images[0]).toMatchObject({
          video: "/publicAssets/videos/retina/neitz-myopia.mp4",
          play: "player",
        });
        expect(paragraphs.find((p) => p.id === PLACEMENT)).toMatchObject({
          section_id: EYE,
          order_index: 2,
          animation_trigger: "auto",
          content: { blocks: [], animationFlags: { room: 1, hold: "next" } },
        });
        expect(await rows(db, "sections")).toEqual(sections);
        const series = [];
        const seen = new Set();
        for (const s of sections
          .filter((s) => !s.slug.startsWith("box-"))
          .sort((a, b) => a.order_index - b.order_index))
          for (const p of paragraphs
            .filter((p) => p.section_id === s.id)
            .sort((a, b) => a.order_index - b.order_index)) {
            if (p.animation_id && !seen.has(p.animation_id)) {
              seen.add(p.animation_id);
              series.push(
                animations.find((a) => a.id === p.animation_id).config
                  .figureNumber
              );
            }
            for (const b of p.content.blocks || [])
              if (b.type === "image") series.push(b.figureNumber);
          }
        expect(series).toEqual(Array.from({ length: 37 }, (_, i) => i + 1));
        for (const p of before) {
          const next = paragraphs.find((n) => n.id === p.id);
          expect(next.animation_id).toBe(p.animation_id);
          expect(next.content.blocks.filter((b) => b.type !== "image")).toEqual(
            p.content.blocks.filter((b) => b.type !== "image")
          );
        }
        await db.exec(sql);
        expect(await rows(db, "paragraphs")).toEqual(paragraphs);
        expect(await rows(db, "animations")).toEqual(animations);
      } finally {
        await db.close();
      }
    });

    it("keeps creator numbers and skips figures shared with another chapter", async () => {
      const db = await fresh();
      try {
        const [author, shared] = data.animations.filter(
          (a) => a.config.figureNumber >= 5
        );
        await db.query(
          "update animations set config=jsonb_set(config,'{figureNumber}','99') where id=$1",
          [author.id]
        );
        await db.query(
          "insert into modules values ('11111111-1111-4111-8111-111111111111','other')"
        );
        await db.query(
          "insert into sections(id,module_id,slug,animation_id) values ('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','other',$1)",
          [shared.id]
        );
        const before = await rows(db, "animations");
        await db.exec(sql);
        const after = await rows(db, "animations");
        for (const id of [author.id, shared.id])
          expect(after.find((a) => a.id === id)).toEqual(
            before.find((a) => a.id === id)
          );
      } finally {
        await db.close();
      }
    });

    it("aborts before writing when an author has occupied the new paragraph position", async () => {
      const db = await fresh();
      try {
        await db.query(
          "insert into paragraphs(id,section_id,order_index,content) values ('33333333-3333-4333-8333-333333333333',$1,2,'{\"blocks\":[]}')",
          [EYE]
        );
        const before = await rows(db, "animations");
        await expect(db.exec(sql)).rejects.toThrow("destination changed");
        expect(await rows(db, "animations")).toEqual(before);
      } finally {
        await db.close();
      }
    });
  }
);
