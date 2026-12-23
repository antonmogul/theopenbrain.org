// @vitest-environment node
// OPENBRAIN-215: the Guru's arrow (Attention, Figure 1) stays in the pane until
// the next figure, as the still image it replaced did.
//
//   HISTORY_SQL_HARNESS=/path/to/@electric-sql/pglite/dist/index.cjs \
//     npx vitest run src/__tests__/attentionGuruStays.sql.test.js
import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeFigureHold } from "@/helper/figureHold.mjs";

const require = createRequire(import.meta.url);
const harness = process.env.HISTORY_SQL_HARNESS;
const sql = readFileSync(
  "supabase/migrations/20261223110000_attn_guru_figure_stays.sql",
  "utf8"
);

describe("the Guru figure's stay, OPENBRAIN-215", () => {
  it("asks for a hold the reader understands, on the widget record only", () => {
    expect(normalizeFigureHold("next")).toBe("next");
    expect(sql).toMatch(/'\{"hold":"next"\}'::jsonb/);
    expect(sql).toMatch(/animation_key = 'animationAttentionV2Fig1'/);
    expect(sql).toMatch(/media_type = 'widget'/);
    expect(sql).toMatch(/m\.slug = 'attention-and-working-memory'/);
  });
});

const schema = `
create table public.modules (id uuid primary key default gen_random_uuid(), slug text unique not null);
create table public.sections (id uuid primary key default gen_random_uuid(),
  module_id uuid references public.modules(id), slug text not null);
create table public.animations (id uuid primary key default gen_random_uuid(),
  animation_key text unique not null, media_type text);
create table public.paragraphs (id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.sections(id), animation_id uuid references public.animations(id),
  label text unique not null, content jsonb not null, updated_at timestamptz default now());
`;

async function makeDb(figOneKind = "widget") {
  const { PGlite } = require(harness);
  const db = new PGlite();
  await db.exec(schema);
  await db.exec(`
    insert into modules(slug) values ('attention-and-working-memory'), ('the-retina');
    insert into sections(module_id, slug) select id, 'intro-' || slug from modules;
    insert into animations(animation_key, media_type) values
      ('animationAttentionV2Fig1', '${figOneKind}'), ('animationAttentionV2Fig2', 'image');
    insert into paragraphs(section_id, animation_id, label, content)
      select s.id, a.id, 'fig1', '{"blocks":[]}'::jsonb from sections s, animations a
       where s.slug = 'intro-attention-and-working-memory' and a.animation_key = 'animationAttentionV2Fig1';
    insert into paragraphs(section_id, animation_id, label, content)
      select s.id, a.id, 'fig1-chosen', '{"blocks":[],"animationFlags":{"hold":0.5,"room":1}}'::jsonb from sections s, animations a
       where s.slug = 'intro-attention-and-working-memory' and a.animation_key = 'animationAttentionV2Fig1';
    insert into paragraphs(section_id, animation_id, label, content)
      select s.id, a.id, 'fig2', '{"blocks":[]}'::jsonb from sections s, animations a
       where s.slug = 'intro-attention-and-working-memory' and a.animation_key = 'animationAttentionV2Fig2';
    insert into paragraphs(section_id, animation_id, label, content)
      select s.id, a.id, 'other-chapter', '{"blocks":[]}'::jsonb from sections s, animations a
       where s.slug = 'intro-the-retina' and a.animation_key = 'animationAttentionV2Fig1';
    insert into paragraphs(section_id, label, content)
      select s.id, 'plain', '{"blocks":[]}'::jsonb from sections s
       where s.slug = 'intro-attention-and-working-memory';`);
  return db;
}
const flags = async (db) =>
  Object.fromEntries(
    (
      await db.query(
        "select label, content->'animationFlags' f, updated_at from paragraphs"
      )
    ).rows.map((r) => [r.label, r])
  );

describe.skipIf(!harness || !existsSync(harness))(
  "the Guru figure's stay, applied",
  () => {
    it("holds Figure 1 until the next figure, once, and touches nothing else", async () => {
      const db = await makeDb();
      await db.exec(sql);
      const first = await flags(db);
      expect(first.fig1.f).toEqual({ hold: "next" });
      // an author's own choice is kept, with its room
      expect(first["fig1-chosen"].f).toEqual({ hold: 0.5, room: 1 });
      expect(first.fig2.f).toBeNull();
      expect(first["other-chapter"].f).toBeNull();
      expect(first.plain.f).toBeNull();
      await db.exec(sql); // a second push changes nothing
      const second = await flags(db);
      expect(second.fig1.updated_at).toEqual(first.fig1.updated_at);
    });

    it("leaves Figure 1 alone while it is still the picture", async () => {
      const db = await makeDb("image");
      await db.exec(sql);
      expect((await flags(db)).fig1.f).toBeNull();
    });
  }
);
