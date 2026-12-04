// @vitest-environment node
/*
 * OPENBRAIN-78: Stuart's Retina notes of 2-3 Dec, text and figures. The
 * migration runs against rows shaped like production's, twice, and against
 * rows an author has since edited.
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { creditsForModule } from "@/helper/chapterCredits";
import { figureFor } from "@/composables/chapterTransform.mjs";

const harness = process.env.HISTORY_SQL_HARNESS;
const sql = readFileSync(
  "supabase/migrations/20261205780100_retina_round9_text_figures.sql",
  "utf8"
);

const FOVEA = "b0173343-657f-409f-b4bc-c4518baaefdd";
const DALTON = "1dd1d2ae-f64f-4d19-8ead-f1a343bcae09";
const PUPIL = "ba809667-6a09-5748-8376-d897571dcea4";
const OTHER = "11111111-1111-1111-1111-111111111111";
const ORIGINALS = "/publicAssets/images/the-retina/originals/";
const CITED =
  'vascular cells<sup class="citation-ref" data-ref="5">5<span aria-hidden="true">,</span></sup><sup class="citation-ref" data-ref="7">7</sup>. It is sometimes said that the the retina is organized in an ‘upside down’ or inverted manner.';
const FILMS = {
  animationNormalVision: "normal-vision-cow.mp4",
  animationCataracts: "cataracts-cow.mp4",
  animationDiabeticRetinopathy: "diabetic-retinopathy-cow.mp4",
  animationAgeRelatedMacularDegeneration: "macular-degeneration-cow.mp4",
  animationRetinitisPigmentosa: "retinitis-pigmentosa-cow.mp4",
};

async function seed() {
  const { PGlite } = createRequire(import.meta.url)(harness);
  const db = new PGlite();
  await db.exec(`
    create table paragraphs(id uuid primary key, content jsonb, animation_id uuid,
      has_animation boolean default false, animation_trigger text, updated_at timestamptz);
    create table animations(id uuid primary key default gen_random_uuid(),
      animation_key text not null unique, title text not null, media_type text not null,
      image_file_url text, interaction_type text not null, component_name text,
      config jsonb, scientific_domain text, load_priority text, updated_at timestamptz);
    create table sections(id uuid primary key, box_card jsonb, updated_at timestamptz);
    create table modules(id uuid primary key default gen_random_uuid(), slug text unique,
      credits jsonb, updated_at timestamptz);
  `);
  await db.query("insert into paragraphs(id, content) values ($1, $2)", [
    FOVEA,
    {
      keep: "author",
      blocks: [
        { type: "text", content: CITED },
        {
          type: "image",
          src: `${ORIGINALS}fovea.webp`,
          alt: "Keep alt",
          closed: false,
        },
      ],
    },
  ]);
  await db.query("insert into paragraphs(id, content) values ($1, $2)", [
    DALTON,
    { blocks: [{ type: "text", content: "One of the first accounts" }] },
  ]);
  await db.query("insert into paragraphs(id, content) values ($1, $2)", [
    OTHER,
    { blocks: [{ type: "text", content: "or inverted manner." }] },
  ]);
  for (const key of [...Object.keys(FILMS), "animationGlaucoma"])
    await db.query(
      "insert into animations(animation_key, title, media_type, interaction_type, config) values ($1, $1, 'video', 'video_flip', $2)",
      [
        key,
        {
          flip: true,
          figureNumber: 30,
          ...(key === "animationGlaucoma"
            ? { videoSrc: `${ORIGINALS}glaucoma-cow.mp4` }
            : {}),
        },
      ]
    );
  await db.query("insert into sections(id, box_card) values ($1, $2)", [
    PUPIL,
    {
      enabled: true,
      image: {
        alt: "Keep alt",
        src: "/keep.webp",
        video: `${ORIGINALS}eye-dilate-slow.mp4`,
      },
    },
  ]);
  await db.query(
    "insert into modules(slug, credits) values ('the-retina', $1), ('other', $2)",
    [
      { funding: { text: "Keep funding." }, acknowledgements: [] },
      { acknowledgements: [] },
    ]
  );
  return db;
}

const tables = ["paragraphs", "animations", "sections", "modules"];
const snapshot = (db) =>
  Promise.all(
    tables.map(
      async (t) => (await db.query(`select * from ${t} order by id`)).rows
    )
  );
const one = async (db, query, args) => (await db.query(query, args)).rows[0];

describe.skipIf(!harness || !existsSync(harness))(
  "Retina round 9 text and figures migration",
  () => {
    it("adds the text, legend, portrait, films, loop and acknowledgements, and replays unchanged", async () => {
      const db = await seed();
      try {
        await db.exec(sql);

        const fovea = (
          await one(db, "select * from paragraphs where id=$1", [FOVEA])
        ).content;
        expect(fovea.keep).toBe("author");
        // The citation markup is untouched, and the new end follows it.
        expect(fovea.blocks[0].content.startsWith(CITED)).toBe(true);
        expect(fovea.blocks[0].content).toMatch(
          /inverted manner\. This is true for the entire retina except for the fovea – .*‘pushed aside’.*before reaching the cones\.$/
        );
        expect(fovea.blocks[1]).toEqual({
          type: "image",
          src: `${ORIGINALS}fovea.webp`,
          alt: "Keep alt",
          closed: false,
          title: "The fovea",
          caption:
            "In the fovea the other retinal layers are pushed aside, so light reaches the cones without passing through them.",
        });

        const portrait = await one(
          db,
          "select * from animations where animation_key='animationRetinaJohnDalton'"
        );
        expect(portrait.config.images).toHaveLength(1);
        expect(portrait.config.caption).toMatch(/public domain/);
        expect(existsSync(`public${portrait.config.images[0].src}`)).toBe(true);
        const dalton = await one(db, "select * from paragraphs where id=$1", [
          DALTON,
        ]);
        expect(dalton).toMatchObject({
          animation_id: portrait.id,
          has_animation: true,
          animation_trigger: "auto",
        });
        // The reader's figure object for that row.
        expect(
          figureFor({ ...dalton, animation_key: portrait.animation_key })
        ).toMatchObject({ id: "animationRetinaJohnDalton" });

        for (const [key, file] of Object.entries(FILMS)) {
          const row = await one(
            db,
            "select config from animations where animation_key=$1",
            [key]
          );
          expect(row.config).toEqual({
            flip: true,
            figureNumber: 30,
            videoSrc: ORIGINALS + file,
          });
          expect(existsSync(`public${row.config.videoSrc}`)).toBe(true);
        }
        expect(
          (
            await one(
              db,
              "select config from animations where animation_key='animationGlaucoma'"
            )
          ).config.videoSrc
        ).toBe(`${ORIGINALS}glaucoma-cow.mp4`);

        const card = (
          await one(db, "select box_card from sections where id=$1", [PUPIL])
        ).box_card;
        expect(card).toEqual({
          enabled: true,
          image: {
            alt: "Keep alt",
            src: "/keep.webp",
            video: `${ORIGINALS}eye-dilate-slower.mp4`,
          },
        });
        expect(existsSync(`public${card.image.video}`)).toBe(true);

        const retina = await one(
          db,
          "select slug, credits from modules where slug='the-retina'"
        );
        expect(retina.credits.funding).toEqual({ text: "Keep funding." });
        // The reader shows what the migration stored: the 2023 chapter's
        // paragraph, whole.
        const [thanks, ...more] = creditsForModule(retina).acknowledgements;
        expect(more).toEqual([]);
        expect(thanks).toMatch(
          /^AK and ST acknowledge support from the Canada Research Chairs program and the Sloan Research Fellowships program\. .* Maureen and Jay Neitz for providing videos\.$/
        );

        // Nothing else moved.
        expect(
          await one(db, "select * from paragraphs where id=$1", [OTHER])
        ).toMatchObject({ updated_at: null, animation_id: null });
        expect(
          (await one(db, "select * from modules where slug='other'")).credits
        ).toEqual({ acknowledgements: [] });

        const after = await snapshot(db);
        await db.exec(sql);
        expect(await snapshot(db)).toEqual(after);
      } finally {
        await db.close();
      }
    });

    it("keeps what an author has since written", async () => {
      const db = await seed();
      try {
        await db.query(
          `update paragraphs set content = jsonb_set(jsonb_set(content, '{blocks,0,content}', '"Rewritten, the rest is ‘pushed aside’ here."'), '{blocks,1,caption}', '"Stuart’s legend."') where id=$1`,
          [FOVEA]
        );
        await db.query("update paragraphs set animation_id=$2 where id=$1", [
          DALTON,
          OTHER,
        ]);
        await db.query(
          `update animations set config = config || '{"videoSrc":"/author.mp4"}' where animation_key='animationCataracts'`
        );
        await db.query(
          `update modules set credits = '{"acknowledgements":["Stuart’s thanks."]}' where slug='the-retina'`
        );
        await db.exec(sql);
        const fovea = (
          await one(db, "select content from paragraphs where id=$1", [FOVEA])
        ).content;
        expect(fovea.blocks[0].content).toBe(
          "Rewritten, the rest is ‘pushed aside’ here."
        );
        expect(fovea.blocks[1].caption).toBe("Stuart’s legend.");
        expect(fovea.blocks[1].title).toBeUndefined();
        expect(
          (
            await one(db, "select animation_id from paragraphs where id=$1", [
              DALTON,
            ])
          ).animation_id
        ).toBe(OTHER);
        expect(
          (
            await one(
              db,
              "select config from animations where animation_key='animationCataracts'"
            )
          ).config.videoSrc
        ).toBe("/author.mp4");
        expect(
          (await one(db, "select credits from modules where slug='the-retina'"))
            .credits.acknowledgements
        ).toEqual(["Stuart’s thanks."]);
      } finally {
        await db.close();
      }
    });

    it.each([
      [
        "a paragraph that no longer ends as it did",
        `update paragraphs set content = jsonb_set(content, '{blocks,0,content}', '"A different ending."') where id='${FOVEA}'`,
        "fovea paragraph drift",
      ],
      [
        "another film on the title card",
        `update sections set box_card = jsonb_set(box_card, '{image,video}', '"/author.mp4"') where id='${PUPIL}'`,
        "pupil loop drift",
      ],
      [
        "a missing figure",
        "delete from animations where animation_key='animationCataracts'",
        "missing figure",
      ],
    ])("stops, changing nothing, on %s", async (_name, change, message) => {
      const db = await seed();
      try {
        await db.exec(change);
        const before = await snapshot(db);
        await expect(db.exec(sql)).rejects.toThrow(message);
        expect(await snapshot(db)).toEqual(before);
      } finally {
        await db.close();
      }
    });
  }
);
