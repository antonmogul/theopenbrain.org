// @vitest-environment node
/*
 * OPENBRAIN-81 (Stuart's note 276706c2): the fovea picture and the Direction
 * selectivity widget join the Retina's figure series, so its figures run
 * 1-36 in reading order. The expected order is derived from the exported
 * chapter, not copied from the SQL.
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import data from "./fixtures/retinaFigureRenumberFovea.json";
import { buildSearchIndex } from "../helper/chapterSearch";
import { transformModuleToChapterFormat } from "../composables/chapterTransform.mjs";

const harness = process.env.HISTORY_SQL_HARNESS;
const sql = readFileSync(
  "supabase/migrations/20261209810200_retina_figure_renumber_fovea.sql",
  "utf8"
);
const FOVEA = "/publicAssets/images/the-retina/originals/fovea.webp";
const DIRECTION = "widget-upload:retina-direction-selectivity";
const OTHER_MODULE = "11111111-1111-4111-8111-111111111111";
const OTHER_SECTION = "22222222-2222-4222-8222-222222222222";

const ordered = (rows) =>
  [...rows].sort((a, b) => a.order_index - b.order_index);
const isBox = (section) => section.slug.startsWith("box-");
const paragraphsOf = (section) =>
  ordered(data.paragraphs.filter((p) => p.section_id === section.id));
const imageOf = (p) =>
  (p.content?.blocks || []).find((b) => b.type === "image");
const recordByKey = (key) =>
  data.animations.find((a) => a.animation_key === key);

// Reading order: a record at its first placement, then the paragraph's
// picture. Breakout boxes are not in the series.
const series = [];
for (const section of ordered(data.sections).filter((s) => !isBox(s)))
  for (const p of paragraphsOf(section)) {
    if (p.animation_id && !series.some((f) => f.record === p.animation_id))
      series.push({ record: p.animation_id });
    if (imageOf(p)) series.push({ image: p.id, src: imageOf(p).src });
  }
const numberOfRecord = (id) => series.findIndex((f) => f.record === id) + 1;
const numberOfImage = (id) => series.findIndex((f) => f.image === id) + 1;
const numberToday = (f) =>
  f.record
    ? data.animations.find((a) => a.id === f.record).config.figureNumber
    : imageOf(data.paragraphs.find((p) => p.id === f.image)).figureNumber;

describe("the exported chapter", () => {
  it("has 27 records and 9 pictures in its text, two of them without a number", () => {
    expect(series.filter((f) => f.record)).toHaveLength(27);
    expect(series.filter((f) => f.image)).toHaveLength(9);
    const unnumbered = series.filter((f) => numberToday(f) === undefined);
    expect(unnumbered).toEqual([
      { image: expect.any(String), src: FOVEA },
      { record: recordByKey(DIRECTION).id },
    ]);
    // Today's numbers are 1-34 in this same order, with those two gaps.
    expect(series.map(numberToday).filter(Boolean)).toEqual(
      Array.from({ length: 34 }, (_, i) => i + 1)
    );
  });

  it("puts the fovea fifth and Direction selectivity twentieth", () => {
    expect(series.findIndex((f) => f.src === FOVEA) + 1).toBe(5);
    expect(numberOfRecord(recordByKey(DIRECTION).id)).toBe(20);
    expect(series).toHaveLength(36);
  });

  it("names every moved figure once in the SQL, with today's number and the new one", () => {
    const rows = [
      ...sql.matchAll(/\('([^']+)', (null(?:::int)?|\d+), (\d+)\)/g),
    ].map(([, key, from, to]) => ({
      key,
      from: from.startsWith("null") ? undefined : Number(from),
      to: Number(to),
    }));
    const expected = series
      .map((f, i) => ({
        key: f.record
          ? data.animations.find((a) => a.id === f.record).animation_key
          : f.src,
        from: numberToday(f),
        to: i + 1,
      }))
      .filter((row) => row.from !== row.to);
    const byKey = (a, b) => a.key.localeCompare(b.key);
    expect(rows.sort(byKey)).toEqual(expected.sort(byKey));
    expect(rows).toHaveLength(32);
  });
});

async function freshDb() {
  const { PGlite } = createRequire(import.meta.url)(harness);
  const db = new PGlite();
  await db.exec(`
    create table modules(id uuid primary key, slug text);
    create table sections(id uuid primary key, module_id uuid, slug text, order_index int, animation_id uuid);
    create table paragraphs(id uuid primary key, section_id uuid, order_index int, animation_id uuid, content jsonb, updated_at timestamptz);
    create table animations(id uuid primary key, animation_key text, title text, config jsonb, updated_at timestamptz);
  `);
  await db.query("insert into modules values ($1, $2), ($3, 'other')", [
    data.module.id,
    data.module.slug,
    OTHER_MODULE,
  ]);
  for (const s of data.sections)
    await db.query(
      "insert into sections(id, module_id, slug, order_index) values ($1, $2, $3, $4)",
      [s.id, data.module.id, s.slug, s.order_index]
    );
  await db.query(
    "insert into sections(id, module_id, slug, order_index) values ($1, $2, 'other-section', 0)",
    [OTHER_SECTION, OTHER_MODULE]
  );
  for (const a of data.animations)
    await db.query(
      "insert into animations(id, animation_key, title, config) values ($1, $2, $3, $4)",
      [a.id, a.animation_key, a.title, a.config]
    );
  for (const p of data.paragraphs)
    await db.query(
      "insert into paragraphs(id, section_id, order_index, animation_id, content) values ($1, $2, $3, $4, $5)",
      [p.id, p.section_id, p.order_index, p.animation_id, p.content]
    );
  return db;
}
const rows = async (db, table) =>
  (await db.query(`select * from ${table} order by id`)).rows;
const setBlock = (db, p, extra) =>
  db.query("update paragraphs set content = $1 where id = $2", [
    {
      ...p.content,
      blocks: p.content.blocks.map((b) =>
        b.type === "image" ? { ...b, ...extra } : b
      ),
    },
    p.id,
  ]);
const paragraphWith = (src) =>
  data.paragraphs.find((p) => imageOf(p)?.src === src);

describe.skipIf(!harness || !existsSync(harness))(
  "Retina renumbering for the fovea in isolated Postgres",
  () => {
    it("numbers records and pictures 1-36 in reading order, keeps everything else, and replays unchanged", async () => {
      const db = await freshDb();
      try {
        const animationsBefore = await rows(db, "animations");
        const paragraphsBefore = await rows(db, "paragraphs");
        const sectionsBefore = await rows(db, "sections");
        await db.exec(sql);
        const animations = await rows(db, "animations");
        const after = await rows(db, "paragraphs");

        const numbers = series.map((f) =>
          f.record
            ? animations.find((a) => a.id === f.record).config.figureNumber
            : imageOf(after.find((p) => p.id === f.image)).figureNumber
        );
        expect(numbers).toEqual(Array.from({ length: 36 }, (_, i) => i + 1));

        for (const a of animations) {
          const original = animationsBefore.find((b) => b.id === a.id);
          const n = numberOfRecord(a.id);
          // John Dalton's portrait, in a box, is not a numbered figure.
          if (!n) expect(a).toEqual(original);
          else if (n === original.config.figureNumber)
            expect(a).toEqual(original);
          else {
            expect(a.config).toEqual({ ...original.config, figureNumber: n });
            expect(a.updated_at).not.toBeNull();
          }
        }
        for (const p of after) {
          const original = paragraphsBefore.find((b) => b.id === p.id);
          const n = numberOfImage(p.id);
          if (!n) {
            expect(p).toEqual(original);
            continue;
          }
          expect(p.updated_at).not.toBeNull();
          const { blocks, ...rest } = p.content;
          const { blocks: originalBlocks, ...originalRest } = original.content;
          expect(rest).toEqual(originalRest);
          expect(blocks).toHaveLength(originalBlocks.length);
          blocks.forEach((block, i) => {
            if (block.type !== "image")
              return expect(block).toEqual(originalBlocks[i]);
            const { figureNumber, ...kept } = block;
            const { figureNumber: _was, ...originalKept } = originalBlocks[i];
            expect(kept).toEqual(originalKept);
            expect(figureNumber).toBe(n);
          });
        }
        expect(await rows(db, "sections")).toEqual(sectionsBefore);

        await db.exec(sql);
        expect(await rows(db, "animations")).toEqual(animations);
        expect(await rows(db, "paragraphs")).toEqual(after);

        // The reader's own helpers see the fovea as a numbered figure.
        const tree = transformModuleToChapterFormat({
          ...data.module,
          sections: ordered(data.sections).map((s) => ({
            ...s,
            title: s.slug,
            paragraphs: ordered(after.filter((p) => p.section_id === s.id)),
          })),
        });
        const index = buildSearchIndex(tree, { figures: [] });
        const tagged = (tag) =>
          index.filter((e) => e.kind === "figure" && e.tag === tag);
        expect(tagged("Fig 05")).toHaveLength(1);
        expect(tagged("Fig 05")[0].title).toBe("The fovea");
        expect(tagged("Fig 36")).toHaveLength(1);
      } finally {
        await db.close();
      }
    });

    it("keeps a creator's number on a record and on a picture", async () => {
      const db = await freshDb();
      try {
        const synaptic = recordByKey(
          "widget-upload:retina-synaptic-architecture"
        );
        const opponency = recordByKey("animationColorOpponency");
        const direction = recordByKey(DIRECTION);
        const setNumber = (record, json) =>
          db.query(
            "update animations set config = jsonb_set(config, '{figureNumber}', $1::jsonb) where id = $2",
            [json, record.id]
          );
        await setNumber(synaptic, "99");
        await setNumber(opponency, '"18"');
        await setNumber(direction, '"19b"');
        const fovea = paragraphWith(FOVEA);
        const cajal = paragraphWith(
          "/publicAssets/images/the-retina/originals/ramonYCajal.webp"
        );
        await setBlock(db, fovea, { figureNumber: "A" });
        await setBlock(db, cajal, { figureNumber: 40 });
        await db.exec(sql);
        const animations = await rows(db, "animations");
        const numberOf = (record) =>
          animations.find((a) => a.id === record.id).config.figureNumber;
        expect(numberOf(synaptic)).toBe(99);
        expect(numberOf(opponency)).toBe("18");
        expect(numberOf(direction)).toBe("19b");
        const after = await rows(db, "paragraphs");
        const imageAfter = (p) => imageOf(after.find((r) => r.id === p.id));
        expect(imageAfter(fovea).figureNumber).toBe("A");
        expect(imageAfter(cajal).figureNumber).toBe(40);
        // Its neighbours still move.
        expect(numberOf(recordByKey("animationLatteralOrganization"))).toBe(6);
        expect(numberOf(recordByKey("animationRetinitisPigmentosa"))).toBe(35);
      } finally {
        await db.close();
      }
    });

    it("leaves the same picture in a box or another chapter, and a record another chapter shows", async () => {
      const db = await freshDb();
      try {
        const box = data.sections.find(isBox);
        const copy = { blocks: [{ type: "image", src: FOVEA }] };
        const numbered = {
          blocks: [
            {
              type: "image",
              src: "/publicAssets/images/the-retina/originals/waveLength.webp",
              figureNumber: 9,
            },
          ],
        };
        await db.query(
          `insert into paragraphs(id, section_id, order_index, content) values
             (gen_random_uuid(), $1, 90, $3), (gen_random_uuid(), $2, 0, $3),
             (gen_random_uuid(), $1, 91, $4), (gen_random_uuid(), $2, 1, $4)`,
          [box.id, OTHER_SECTION, copy, numbered]
        );
        const shared = recordByKey("animationEyeMovements");
        await db.query(
          "insert into paragraphs(id, section_id, order_index, animation_id, content) values (gen_random_uuid(), $1, 2, $2, '{}')",
          [OTHER_SECTION, shared.id]
        );
        await db.exec(sql);
        const added = (await rows(db, "paragraphs")).filter(
          (p) => !data.paragraphs.some((d) => d.id === p.id) && p.content.blocks
        );
        expect(added).toHaveLength(4);
        for (const p of added) {
          expect([copy, numbered]).toContainEqual(p.content);
          expect(p.updated_at).toBeNull();
        }
        const animations = await rows(db, "animations");
        expect(
          animations.find((a) => a.id === shared.id).config.figureNumber
        ).toBe(24);
      } finally {
        await db.close();
      }
    });

    it("does nothing without the Retina module", async () => {
      const db = await freshDb();
      try {
        const before = [
          await rows(db, "animations"),
          await rows(db, "paragraphs"),
        ];
        await db.query("update modules set slug = 'gone' where id = $1", [
          data.module.id,
        ]);
        await db.exec(sql);
        expect([
          await rows(db, "animations"),
          await rows(db, "paragraphs"),
        ]).toEqual(before);
      } finally {
        await db.close();
      }
    });
  }
);
