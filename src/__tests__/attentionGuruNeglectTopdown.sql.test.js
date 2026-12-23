// @vitest-environment node
/** OPENBRAIN-215: the three Attention uploads (hemispatial neglect, bottom-up
 * vs top-down, the Guru's arrow) and the content migration that follows them.
 * HISTORY_SQL_HARNESS=/absolute/path/to/@electric-sql/pglite npm test --
 * --pool=forks src/__tests__/attentionGuruNeglectTopdown.sql.test.js (the SQL
 * run is skipped without it; the file checks always run).
 */
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_WIDGET_BYTES, staticChecks } from "@/widgets/uploaded/widgetHost";
import { UPLOADED_WIDGETS } from "@/widgets/uploads/index.js";

const require = createRequire(import.meta.url);
const harness = process.env.HISTORY_SQL_HARNESS;
const read = (path) => readFileSync(path, "utf8");
const htmlIn = (text) =>
  text.slice(text.indexOf("$w$") + "$w$".length, text.lastIndexOf("$w$"));

const UPLOADS = [
  ["attn-hemispatial-neglect", "20261223100000_attn_hemispatial_neglect"],
  ["attn-top-down-bottom-up", "20261223100100_attn_top_down_bottom_up"],
  ["attn-guru-arrow", "20261223100200_attn_guru_arrow"],
].map(([slug, name]) => ({
  slug,
  file: read(`src/widgets/uploads/${slug}.html`),
  sql: read(`supabase/migrations/${name}.sql`),
}));
const content = read(
  "supabase/migrations/20261223100300_attn_designs_content.sql"
);

describe("Attention uploads, OPENBRAIN-215", () => {
  it.each(UPLOADS.map((u) => [u.slug, u]))(
    "%s: the migration carries the file as it is, and says its size and hash",
    (slug, { file, sql }) => {
      expect(htmlIn(sql)).toBe(file);
      expect(sql).toContain(
        `-- ${Buffer.byteLength(file, "utf8")} bytes, sha256 ${createHash("sha256").update(file).digest("hex")}`
      );
    }
  );

  it.each(UPLOADS.map((u) => [u.slug, u]))(
    "%s: is one idempotent insert, published, in the Learning ramp, under 2 MB",
    (slug, { file, sql }) => {
      const statements = sql
        .split("\n")
        .filter((line) =>
          /^(insert|update|delete|alter|create|drop)\b/i.test(line)
        );
      expect(statements).toEqual([
        "insert into public.widget_uploads (slug, title, description, author, ramp, html, status)",
      ]);
      expect(sql).toContain(`'${slug}',`);
      expect(sql).toContain("'lear',");
      expect(sql).toContain("'published'");
      expect(sql).toContain("set html = excluded.html, updated_at = now()");
      expect(sql).toContain(
        "where public.widget_uploads.html is distinct from excluded.html"
      );
      expect(Buffer.byteLength(file, "utf8")).toBeLessThan(2 * 1024 * 1024);
      expect(Buffer.byteLength(file, "utf8")).toBeLessThan(MAX_WIDGET_BYTES);
      expect(staticChecks(file).filter((c) => !c.ok)).toEqual([]);
    }
  );

  it("each upload is listed for the Attention chapter, by Malpeso Studio", () => {
    for (const { slug } of UPLOADS) {
      const entry = UPLOADED_WIDGETS.find((w) => w.slug === slug);
      expect(entry, slug).toMatchObject({
        ramp: "lear",
        chapter: "attention-and-working-memory",
        author: "Design: Malpeso Studio",
      });
    }
  });

  it("the title and description in the migration are the ones in the list", () => {
    for (const { slug, sql } of UPLOADS) {
      const entry = UPLOADED_WIDGETS.find((w) => w.slug === slug);
      expect(sql).toContain(`$t$${entry.title}$t$`);
      expect(sql).toContain(`$t$${entry.description}$t$`);
    }
  });

  it("the two toggles carry the designer's text with the two typos fixed", () => {
    const neglect = UPLOADS[0].file;
    const topdown = UPLOADS[1].file;
    expect(neglect).not.toMatch(/pariental/i);
    expect(neglect).toContain("Undamaged parietal lobe");
    expect(neglect).toContain("Damaged parietal lobe");
    expect(topdown).not.toContain("signal originate");
    expect(topdown).toContain("Top-down signals originate in frontal cortex");
    for (const html of [neglect, topdown]) {
      expect(html).toContain('aria-pressed="true"');
      expect(html).toContain('aria-pressed="false"');
      expect(html).toContain("focus-visible");
    }
  });

  it("the Guru's widget is the picture only: no title, a pause control, reduced motion handled", () => {
    const guru = UPLOADS[2].file;
    expect(guru).not.toMatch(/<h1/);
    expect(guru).toContain('id="ctl"');
    expect(guru).toContain("Pause the arrow animation");
    expect(guru).toContain("OB.reducedMotion");
    expect(guru).toContain("IntersectionObserver");
    // Figma's arrow motion: +361.3 right, -156.7 up, 0.326 rad, 3.718 degrees
    expect(guru).toContain("translate(361.3px, -156.7px) rotate(0.326rad)");
    expect(guru).toContain("rotate(3.718deg)");
  });
});

describe("the content migration, OPENBRAIN-215", () => {
  it("names the two blocks and the Guru record, and waits for the Guru upload", () => {
    expect(content).toContain("upload:attn-hemispatial-neglect");
    expect(content).toContain("upload:attn-top-down-bottom-up");
    expect(content).toContain("'Design: Malpeso Studio · Build: to come'");
    expect(content).toContain("'\"Design: Malpeso Studio\"'::jsonb");
    expect(content).toContain("animation_key = 'animationAttentionV2Fig1'");
    expect(content).toContain("raise exception 'OPENBRAIN-215");
    expect(content).toContain("'upload:attn-guru-arrow'");
    // the JPEG stays reachable as the poster, and the figure shell lets go
    expect(content).toContain("'poster'");
    expect(content).toContain("image_file_url = null");
    expect(content).toMatch(/- 'placeholder' - 'draft' - 'images'/);
  });
});

const schema = `
create table public.modules (id uuid primary key default gen_random_uuid(), slug text unique not null);
create table public.sections (id uuid primary key default gen_random_uuid(),
  module_id uuid references public.modules(id), slug text not null, order_index int not null);
create table public.paragraphs (id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.sections(id), content jsonb not null,
  order_index int not null, updated_at timestamptz default now(), unique(section_id, order_index));
create table public.animations (id uuid primary key default gen_random_uuid(),
  animation_key text unique not null, title text, media_type text, interaction_type text,
  component_name text, image_file_url text, config jsonb, updated_at timestamptz default now());
create table public.widget_uploads (id uuid primary key default gen_random_uuid(), slug text unique not null,
  title text not null, description text, author text, ramp text, html text not null,
  status text not null default 'draft', updated_at timestamptz default now());
`;
const block = (widgetId, credit) => ({
  type: "widget",
  kind: "inline",
  title: "T",
  blurb: "B",
  credit,
  widgetId,
  placementId: widgetId.replace("upload:", "attention-"),
});
const BUILD = "Design: Malpeso Studio · Build: to come";

async function makeDb() {
  const { PGlite } = require(harness);
  const db = new PGlite();
  await db.exec(schema);
  const q = (v) => JSON.stringify(v).replace(/'/g, "''");
  await db.exec(`
    insert into modules(slug) values ('attention-and-working-memory'), ('the-retina');
    insert into sections(module_id, slug, order_index)
      select id, 'disease', 1 from modules where slug = 'attention-and-working-memory';
    insert into sections(module_id, slug, order_index)
      select id, 'elsewhere', 1 from modules where slug = 'the-retina';
    insert into paragraphs(section_id, order_index, content)
      select id, 0, '${q({ blocks: [{ type: "text", content: "x" }, block("upload:attn-hemispatial-neglect", BUILD), block("upload:attn-top-down-bottom-up", BUILD)] })}'::jsonb
        from sections where slug = 'disease';
    insert into paragraphs(section_id, order_index, content)
      select id, 1, '${q({ blocks: [block("upload:attn-cocktail-party", BUILD)] })}'::jsonb
        from sections where slug = 'disease';
    insert into paragraphs(section_id, order_index, content)
      select id, 0, '${q({ blocks: [block("upload:attn-hemispatial-neglect", BUILD)] })}'::jsonb
        from sections where slug = 'elsewhere';
    insert into animations(animation_key, title, media_type, interaction_type, component_name, image_file_url, config)
      values ('animationAttentionV2Fig1', 'The guru and princes by Nandalal Bose', 'image', 'static_image',
        'IllustrationPlaceholder', '/publicAssets/images/attention/fig01-guru-and-princes-nandalal-bose.jpeg',
        '${q({ placeholder: true, figureNumber: 1, diagramType: "diagram", draft: true, caption: "The guru and princes by Nandalal Bose.", images: [{ src: "/x.jpeg", alt: "A painting." }] })}'::jsonb),
        ('animationAttentionV2Fig2', 'Two', 'image', 'static_image', 'IllustrationPlaceholder', '/two.png',
        '${q({ placeholder: true, figureNumber: 2, draft: true })}'::jsonb);`);
  return db;
}

describe.skipIf(!harness || !existsSync(harness))(
  "Attention designs (SQL)",
  () => {
    it("publishes the three uploads, once each", async () => {
      const db = await makeDb();
      for (const { sql, file, slug } of UPLOADS) {
        await db.exec(sql);
        const stamp = async () =>
          (
            await db.query(
              "select updated_at t from widget_uploads where slug = $1",
              [slug]
            )
          ).rows[0].t;
        const first = await stamp();
        await db.exec(sql);
        expect(await stamp()).toEqual(first);
        const { rows } = await db.query(
          "select status, ramp, html from widget_uploads where slug = $1",
          [slug]
        );
        expect(rows[0]).toMatchObject({ status: "published", ramp: "lear" });
        expect(rows[0].html).toBe(file);
      }
    });

    it("refuses to point Figure 1 at an upload that is not there", async () => {
      const db = await makeDb();
      await expect(db.exec(content)).rejects.toThrow(/OPENBRAIN-215/);
    });

    it("drops the build promise from the two blocks and turns Figure 1 into the widget, once", async () => {
      const db = await makeDb();
      for (const { sql } of UPLOADS) await db.exec(sql);
      const snapshot = async () => ({
        p: (
          await db.query(
            "select id, content, updated_at from paragraphs order by id"
          )
        ).rows,
        a: (
          await db.query(
            "select animation_key, media_type, image_file_url, config, updated_at from animations order by animation_key"
          )
        ).rows,
      });
      await db.exec(content);
      const first = await snapshot();
      await db.exec(content); // a second push changes nothing
      expect(await snapshot()).toEqual(first);

      const { rows } = await db.query(
        `select s.slug, p.order_index, p.content->'blocks' b from paragraphs p
           join sections s on s.id = p.section_id order by s.slug, p.order_index`
      );
      const credits = (r) => r.b.map((x) => x.credit ?? null);
      expect(credits(rows[0])).toEqual([
        null,
        "Design: Malpeso Studio",
        "Design: Malpeso Studio",
      ]);
      // another widget's credit, and another chapter, are not touched
      expect(credits(rows[1])).toEqual([BUILD]);
      expect(credits(rows[2])).toEqual([BUILD]);
      // the block is otherwise as it was
      expect(rows[0].b[1]).toMatchObject({
        widgetId: "upload:attn-hemispatial-neglect",
        kind: "inline",
        title: "T",
      });

      const fig = first.a.find(
        (a) => a.animation_key === "animationAttentionV2Fig1"
      );
      expect(fig).toMatchObject({ media_type: "widget", image_file_url: null });
      expect(fig.config).toEqual({
        figureNumber: 1,
        caption: "The guru and princes by Nandalal Bose.",
        widgetId: "upload:attn-guru-arrow",
        poster:
          "/publicAssets/images/attention/fig01-guru-and-princes-nandalal-bose.jpeg",
        posterAlt:
          "A painting: a guru and five princes, one aiming a bow at a bird in a tree.",
      });
      // the other figures keep their draft flags and artwork
      const two = first.a.find(
        (a) => a.animation_key === "animationAttentionV2Fig2"
      );
      expect(two).toMatchObject({
        media_type: "image",
        image_file_url: "/two.png",
      });
      expect(two.config.draft).toBe(true);
    });
  }
);
