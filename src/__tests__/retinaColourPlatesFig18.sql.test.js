// @vitest-environment node
/*
 * OPENBRAIN-81: Stuart's two Retina pictures (emails of 4 and 6 Dec 2026).
 * The Colour vision box opens on his Ishihara-style plates, and Fig 18, the
 * colour-opponency after-image, is his new still. Both are the emailed files
 * byte for byte, at new addresses, and the migration moves a row only while
 * it still names the old file.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import story from "../stories/retinaFullReaderData.json";

const harness = process.env.HISTORY_SQL_HARNESS;
const sql = readFileSync(
  "supabase/migrations/20261209810100_retina_colour_plates_fig18.sql",
  "utf8"
);
const COVER = {
  old: "/publicAssets/images/eyeDots.svg",
  src: "/publicAssets/images/the-retina/boxes/ishihara-style-plates.svg",
  alt: "Ishihara-style colour-blindness plates (illustration, not a diagnostic test)",
  sha256: "8bb9f313046b5a5836beec27ce39b5e0ba3b2811c7059bd3f6930ae09689cf97",
};
const FIGURE = {
  old: "/publicAssets/images/illuImages/animationColorOpponency.png",
  src: "/publicAssets/images/the-retina/figures/colour-opponency.png",
  sha256: "786bbce5b9ec920b601b0d931d21e19dae42cbe83db094887142e17dd066a2cf",
  bytes: 64740,
};
const file = (address) => readFileSync(`public${address}`);
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

describe("the emailed files", () => {
  it("are committed byte for byte, at addresses the migration names", () => {
    expect(sha256(file(COVER.src))).toBe(COVER.sha256);
    expect(sha256(file(FIGURE.src))).toBe(FIGURE.sha256);
    expect(file(FIGURE.src)).toHaveLength(FIGURE.bytes);
    for (const picture of [COVER, FIGURE]) {
      expect(sql).toContain(`'${picture.src}'`);
      expect(sql).toContain(`'${picture.old}'`);
    }
    expect(sql).toContain(`'${COVER.alt}'`);
    expect(sql).toContain(`file_size_bytes = ${FIGURE.bytes}`);
  });

  it("keep the old files until the migration is pushed", () => {
    // Production names the old addresses until then.
    expect(existsSync(`public${COVER.old}`)).toBe(true);
    expect(existsSync(`public${FIGURE.old}`)).toBe(true);
  });

  it("the plates are plain circles on the old 1400 x 980 canvas", () => {
    const svg = file(COVER.src).toString("utf8");
    expect(svg).toMatch(
      /<svg[^>]* width="1400px" height="980px" viewBox="0 0 1400 980"/
    );
    // Nothing to optimise without touching a pixel: no embedded raster.
    expect(svg).not.toMatch(/<image|data:image/);
  });

  it("the still is the old one's size, so the figure's frame does not move", () => {
    const size = (png) => [png.readUInt32BE(16), png.readUInt32BE(20)];
    expect(size(file(FIGURE.src))).toEqual([1373, 1374]);
    expect(size(file(FIGURE.old))).toEqual([1373, 1374]);
  });
});

describe("where the old pictures were named", () => {
  it("the legacy colour plate break shows the new plates and alt text", () => {
    const vue = readFileSync(
      "src/components/chapter/text/BreakSection.vue",
      "utf8"
    );
    expect(vue).toContain(`src="${COVER.src}"`);
    expect(vue).toContain(`alt="${COVER.alt}"`);
    expect(vue).not.toContain(COVER.old);
  });

  it("the Storybook Retina holds what the migration writes", () => {
    const box = story.sections.find((s) => s.slug === "box-colour-vision");
    expect(box.box_card.image).toMatchObject({
      src: COVER.src,
      alt: COVER.alt,
    });
    const figure = story.animations.find(
      (a) => a.animation_key === "animationColorOpponency"
    );
    expect(figure).toMatchObject({
      image_file_url: FIGURE.src,
      file_size_bytes: FIGURE.bytes,
    });
  });
});

// The two live rows as read on 9 Dec 2026 (anonymous GET).
const RETINA = "2e3f5723-3a17-464a-9083-9128d3e3a9ee";
const OTHER = "11111111-1111-4111-8111-111111111111";
const BOX = "f70d870f-11ad-5dff-acfb-63d8f4409b56";
const PARENT = "fa9a9189-d188-47cf-978a-092813998bbc";
const RECORD = "a3cb77ae-4cd4-48c1-bda4-87d9e3d775fd";
const boxCard = {
  image: {
    alt: "Colour-blindness test plates with coloured numbers",
    fit: "contain",
    src: COVER.old,
    position: "50% 50%",
  },
  quote: "",
  enabled: true,
};
const config = {
  caption:
    "Stare at the cross for 30 seconds, then close your eyes or look at a white wall and notice how the colours change.",
  illuImage: true,
  fullHeight: true,
  figureNumber: 18,
};

async function seed() {
  const { PGlite } = createRequire(import.meta.url)(harness);
  const db = new PGlite();
  await db.exec(`
    create table modules(id uuid primary key, slug text);
    create table sections(id uuid primary key, module_id uuid, slug text, title text, box_card jsonb, updated_at timestamptz);
    create table paragraphs(id uuid primary key, section_id uuid, animation_id uuid);
    create table animations(id uuid primary key, animation_key text, title text, image_file_url text, file_size_bytes int, config jsonb, updated_at timestamptz);
  `);
  await db.query(
    "insert into modules values ($1, 'the-retina'), ($2, 'other')",
    [RETINA, OTHER]
  );
  await db.query(
    `insert into sections(id, module_id, slug, title, box_card) values
       ($1, $3, 'amacrine', 'Amacrine and ganglion cells', null),
       ($2, $3, 'box-colour-vision', 'Colour vision', $5),
       (gen_random_uuid(), $3, 'box-blind-spot', 'Blind spot', $5),
       (gen_random_uuid(), $4, 'box-colour-vision', 'Another chapter''s box', $5)`,
    [PARENT, BOX, RETINA, OTHER, boxCard]
  );
  await db.query(
    `insert into animations(id, animation_key, title, image_file_url, file_size_bytes, config) values
       ($1, 'animationColorOpponency', 'Color Opponency', $2, 30720, $3),
       (gen_random_uuid(), 'animationOther', 'Another figure', $2, 30720, $3)`,
    [RECORD, FIGURE.old, config]
  );
  await db.query("insert into paragraphs values (gen_random_uuid(), $1, $2)", [
    PARENT,
    RECORD,
  ]);
  return db;
}
const ORDER = { sections: "module_id, slug", animations: "animation_key" };
const all = async (db, table) =>
  (await db.query(`select * from ${table} order by ${ORDER[table]}`)).rows;
const colourBox = (rows) => rows.find((s) => s.id === BOX);
const opponency = (rows) => rows.find((a) => a.id === RECORD);

describe.skipIf(!harness || !existsSync(harness))(
  "Retina colour plates and Fig 18 migration",
  () => {
    it("moves the two rows to the new files, keeps everything else, and replays unchanged", async () => {
      const db = await seed();
      try {
        const sectionsBefore = await all(db, "sections");
        const animationsBefore = await all(db, "animations");
        await db.exec(sql);
        const sections = await all(db, "sections");
        const animations = await all(db, "animations");

        expect(colourBox(sections).box_card).toEqual({
          ...boxCard,
          image: { ...boxCard.image, src: COVER.src, alt: COVER.alt },
        });
        expect(colourBox(sections).updated_at).not.toBeNull();
        expect(sections.filter((s) => s.id !== BOX)).toEqual(
          sectionsBefore.filter((s) => s.id !== BOX)
        );

        // The record keeps its number, title and legend.
        expect(opponency(animations)).toMatchObject({
          title: "Color Opponency",
          image_file_url: FIGURE.src,
          file_size_bytes: FIGURE.bytes,
          config,
        });
        expect(animations.filter((a) => a.id !== RECORD)).toEqual(
          animationsBefore.filter((a) => a.id !== RECORD)
        );

        await db.exec(sql);
        expect(await all(db, "sections")).toEqual(sections);
        expect(await all(db, "animations")).toEqual(animations);
      } finally {
        await db.close();
      }
    });

    it("keeps a cover and a figure a creator has changed since", async () => {
      const db = await seed();
      try {
        const own = { ...boxCard, image: { src: "/own.webp", alt: "Own" } };
        await db.query("update sections set box_card = $1 where id = $2", [
          own,
          BOX,
        ]);
        await db.query(
          "update animations set image_file_url = '/own.png' where id = $1",
          [RECORD]
        );
        await db.exec(sql);
        expect(colourBox(await all(db, "sections"))).toMatchObject({
          box_card: own,
          updated_at: null,
        });
        expect(opponency(await all(db, "animations"))).toMatchObject({
          image_file_url: "/own.png",
          file_size_bytes: 30720,
          updated_at: null,
        });
      } finally {
        await db.close();
      }
    });

    it("leaves a record the Retina does not show, and a box with no card", async () => {
      const db = await seed();
      try {
        await db.exec("delete from paragraphs");
        await db.query("update sections set box_card = null where id = $1", [
          BOX,
        ]);
        await db.exec(sql);
        expect(colourBox(await all(db, "sections")).box_card).toBeNull();
        expect(opponency(await all(db, "animations")).image_file_url).toBe(
          FIGURE.old
        );
      } finally {
        await db.close();
      }
    });

    it("does nothing without the Retina module", async () => {
      const db = await seed();
      try {
        await db.query("update modules set slug = 'gone' where id = $1", [
          RETINA,
        ]);
        const before = [await all(db, "sections"), await all(db, "animations")];
        await db.exec(sql);
        expect([
          await all(db, "sections"),
          await all(db, "animations"),
        ]).toEqual(before);
      } finally {
        await db.close();
      }
    });
  }
);
