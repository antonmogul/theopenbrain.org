// @vitest-environment node
/** Isolated execution test for 20261203650000_lecture_sessions.sql and
 * 20261203650100_decks_professors_and_lock.sql (OPENBRAIN-65: lectures, the
 * notes students take on them, professors' own decks and the lock on a deck
 * that has been taught). Run with
 *   HISTORY_SQL_HARNESS=/absolute/path/to/@electric-sql/pglite npx vitest run \
 *     --pool=forks src/__tests__/lectureSessions.sql.test.js
 * It skips when that variable is absent, like the other *.sql.test.js files.
 *
 * It applies the real migrations this one stands on (the initial schema, the
 * RLS lockdown for is_creator()/has_any_role(), the decks migration), then
 * the two lecture migrations, whose closing DO blocks check themselves, on the same
 * Supabase stand-in as decks.sql.test.js: each request runs under SET ROLE
 * with a JWT subject, so RLS, grants and SECURITY DEFINER behave as they do
 * behind PostgREST. Not modelled: PostgREST itself and concurrent writers.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const harness = process.env.HISTORY_SQL_HARNESS;
const migration = (name) =>
  readFileSync(`supabase/migrations/${name}.sql`, "utf8");
const lectures = migration("20261203650000_lecture_sessions");
const lock = migration("20261203650100_decks_professors_and_lock");
const schema = [
  migration("20250101000000_initial_schema").replace(
    /^CREATE EXTENSION .*$/gm,
    ""
  ),
  migration("20260923000000_rls_lockdown_content_and_profiles"),
  migration("20261007010000_decks"),
];
const supabaseStandIn = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

const CAROL = "00000000-0000-0000-0000-00000000000c"; // creator
const BOB = "00000000-0000-0000-0000-00000000000b"; // student
const SUE = "00000000-0000-0000-0000-00000000000d"; // another student
const PAT = "00000000-0000-0000-0000-00000000000e"; // professor
const PAM = "00000000-0000-0000-0000-00000000000f"; // another professor

const VERSION = "00000000-0000-0000-0000-0000000000a1";
const MODULE = "00000000-0000-0000-0000-0000000000a2";
const SECTION = "00000000-0000-0000-0000-0000000000a3";
const PARA = "00000000-0000-0000-0000-0000000000a4";
const GONE = "00000000-0000-0000-0000-0000000000a5"; // no such paragraph

const source = (paragraphId) => ({
  moduleSlug: "the-retina",
  sectionSlug: "photoreceptors",
  paragraphId,
});
const slide = (id, extra = {}) => ({
  id,
  label: `Slide ${id}`,
  notes: `Speaker notes for ${id}`,
  layout: "section",
  props: { title: id },
  ...extra,
});
const SLIDES = [
  slide("intro"),
  slide("rods", { source: source(PARA) }),
  slide("secret", { hidden: true, source: source(PARA) }),
  slide("lost", { source: source(GONE) }),
];

let db;
// Dates around lecture_today(), set by setup(): a lecture already held, one
// held today, and two still to come.
let PAST;
let TODAY;
let SOON;
let LATER;

afterEach(async () => {
  if (db) await db.close();
  db = null;
});

async function setup() {
  const { PGlite } = require(harness);
  db = new PGlite();
  await db.exec(supabaseStandIn);
  for (const sql of schema) await db.exec(sql);
  for (const [id, role] of [
    [CAROL, "creator"],
    [BOB, "student"],
    [SUE, "student"],
    [PAT, "professor"],
    [PAM, "professor"],
  ]) {
    const email = `${id.slice(-1)}-${role}@uni.edu`;
    await db.query("insert into auth.users (id, email) values ($1, $2)", [
      id,
      email,
    ]);
    await db.query(
      "insert into profiles (id, email, full_name, role) values ($1, $2, $3, $4)",
      [id, email, role, role]
    );
  }
  await db.query(
    "insert into content_versions (id, version_number, status, created_by) values ($1, '1.0', 'published', $2)",
    [VERSION, CAROL]
  );
  await db.query(
    `insert into modules (id, content_version_id, title, slug, order_index, status, created_by)
     values ($1, $2, 'The Retina', 'the-retina', 2, 'published', $3)`,
    [MODULE, VERSION, CAROL]
  );
  await db.query(
    `insert into sections (id, module_id, title, slug, order_index)
     values ($1, $2, 'Photoreceptors', 'photoreceptors', 1)`,
    [SECTION, MODULE]
  );
  await db.query(
    `insert into paragraphs (id, section_id, content, order_index)
     values ($1, $2, '{"blocks": []}'::jsonb, 0)`,
    [PARA, SECTION]
  );
  await db.exec(lectures);
  await db.exec(lock);
  const [days] = (
    await db.query(
      `select (public.lecture_today() - 7)::text as past,
              public.lecture_today()::text as today,
              (public.lecture_today() + 7)::text as soon,
              (public.lecture_today() + 14)::text as later`
    )
  ).rows;
  ({ past: PAST, today: TODAY, soon: SOON, later: LATER } = days);
}

// One PostgREST-style request: anon (user null) or a signed-in user.
async function as(user, fn) {
  await db.exec(user ? "set role authenticated" : "set role anon");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [
    user || "",
  ]);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', '', false)");
  }
}
const q = (user, sql, params) =>
  as(user, async () => (await db.query(sql, params)).rows);
// As the owner, past RLS: what the tables hold.
const owner = async (sql, params) => (await db.query(sql, params)).rows;

async function publishedDeck(
  slug = "retina-lecture",
  slides = SLIDES,
  user = CAROL
) {
  const [deck] = await q(
    user,
    `insert into decks (slug, title, kind, slides)
     values ($1, 'Retina lecture', 'talk', $2::jsonb) returning *`,
    [slug, JSON.stringify(slides)]
  );
  await q(user, "select * from public.publish_deck($1, $2)", [
    deck.id,
    deck.version,
  ]);
  return deck;
}
const taughtOn = (user, deckId) =>
  q(user, "select public.deck_taught_on($1)::text as d", [deckId]).then(
    (r) => r[0].d
  );
const createSession = (user, deckId, title, heldOn) =>
  q(user, "select * from public.create_lecture_session($1, $2, $3::date)", [
    deckId,
    title,
    heldOn,
  ]).then((rows) => rows[0]);
const lecture = (user, token) =>
  q(user, "select public.get_lecture($1) as l", [token]).then((r) => r[0].l);
const saveNote = (user, token, slideId, content) =>
  q(user, "select public.save_lecture_note($1, $2, $3) as n", [
    token,
    slideId,
    content,
  ]).then((r) => r[0].n);
const myNotes = (user, moduleSlug = "the-retina") =>
  q(user, "select public.my_lecture_notes($1) as n", [moduleSlug]).then(
    (r) => r[0].n
  );

describe.skipIf(!harness)(
  "lectures, notes, professors' decks and the lock (OPENBRAIN-65) in isolated PGlite",
  () => {
    it("applies with its self-checks and reapplies without touching rows", async () => {
      await setup();
      const deck = await publishedDeck();
      const s = await createSession(CAROL, deck.id, "Week 3", PAST);
      await saveNote(BOB, s.share_token, "rods", "Rods saturate in daylight");
      await db.exec(lectures);
      await db.exec(lock);
      expect(
        await owner("select title, held_on::text from lecture_sessions")
      ).toEqual([{ title: "Week 3", held_on: PAST }]);
      expect(await owner("select content from lecture_notes")).toEqual([
        { content: "Rods saturate in daylight" },
      ]);
      // The decks migration's own policies are gone, not left beside the new.
      expect(
        (
          await owner(
            "select policyname from pg_policies where tablename = 'decks' order by 1"
          )
        ).map((r) => r.policyname)
      ).toEqual(["decks: owners read", "decks: owners write"]);
    }, 60000);

    it("creates a session of a published deck, pointing at the deck", async () => {
      await setup();
      const deck = await publishedDeck();
      const s = await createSession(CAROL, deck.id, "", SOON);
      // An empty title takes the deck's published title.
      expect(s).toMatchObject({
        deck_id: deck.id,
        title: "Retina lecture",
        created_by: CAROL,
      });
      expect(s.share_token).toMatch(/^[0-9a-f]{32}$/);
      expect("revision_id" in s).toBe(false);
      // No date is today, by the book's clock.
      const [dated] = await q(
        CAROL,
        "select held_on::text from public.create_lecture_session($1, 'x', null)",
        [deck.id]
      );
      expect(dated.held_on).toBe(TODAY);

      // A draft, or a deck that was never published, has nothing to teach.
      const [draft] = await q(
        CAROL,
        "insert into decks (slug, title) values ('draft', 'Draft') returning id"
      );
      await expect(createSession(CAROL, draft.id, "x", SOON)).rejects.toThrow(
        /deck_not_published/
      );
      await expect(
        createSession(CAROL, "00000000-0000-0000-0000-0000000000ff", "x", SOON)
      ).rejects.toThrow(/deck_not_published/);
    }, 60000);

    it("leaves a deck editable until the day of its first lecture", async () => {
      await setup();
      const deck = await publishedDeck();
      const soon = await createSession(CAROL, deck.id, "Next week", SOON);
      expect(await taughtOn(CAROL, deck.id)).toBeNull();

      // Edit, publish again, discard: all as before.
      await q(
        CAROL,
        "update decks set slides = $2::jsonb, title = 'Retina, revised', version = version + 1 where id = $1",
        [deck.id, JSON.stringify([slide("new-a"), slide("new-b")])]
      );
      await q(CAROL, "select * from public.publish_deck($1, 2)", [deck.id]);
      // The lecture shows the deck as it is published now.
      expect(
        (await lecture(null, soon.share_token)).slides.map((s) => s.id)
      ).toEqual(["new-a", "new-b"]);
      await q(
        CAROL,
        "update decks set slides = '[]'::jsonb, version = version + 1 where id = $1",
        [deck.id]
      );
      await q(CAROL, "select * from public.discard_deck_changes($1, 3)", [
        deck.id,
      ]);

      // Unpublished before it was held, the link has nothing to show.
      await q(CAROL, "update decks set status = 'draft' where id = $1", [
        deck.id,
      ]);
      expect(await lecture(null, soon.share_token)).toBeNull();
      await expect(
        saveNote(BOB, soon.share_token, "new-a", "x")
      ).rejects.toThrow(/lecture_not_found/);

      // An untaught deck can be deleted; its sessions and their notes go too.
      await q(CAROL, "update decks set status = 'published' where id = $1", [
        deck.id,
      ]);
      await saveNote(BOB, soon.share_token, "new-a", "Early note");
      expect(
        await q(CAROL, "delete from decks where id = $1 returning id", [
          deck.id,
        ])
      ).toHaveLength(1);
      expect(
        await owner(
          "select (select count(*) from lecture_sessions)::int as s, (select count(*) from lecture_notes)::int as n"
        )
      ).toEqual([{ s: 0, n: 0 }]);
    }, 60000);

    it("locks a deck from its first lecture: no edit, publish, discard or delete", async () => {
      await setup();
      for (const [slug, heldOn] of [
        ["held-last-week", PAST],
        ["held-today", TODAY],
      ]) {
        const deck = await publishedDeck(slug);
        const s = await createSession(CAROL, deck.id, "Week 3", heldOn);
        expect(await taughtOn(CAROL, deck.id), slug).toBe(heldOn);

        for (const change of [
          `slides = '[]'::jsonb`,
          `title = 'Renamed'`,
          `version = version + 1`,
          `published_slides = '[]'::jsonb`,
          `published_title = 'Renamed'`,
          `published_version = 9`,
          // The editor's autosave, as it sends it.
          `title = title, slides = '[{"id":"x"}]'::jsonb, version = version + 1`,
        ])
          await expect(
            q(CAROL, `update decks set ${change} where id = $1`, [deck.id]),
            `${slug}: ${change}`
          ).rejects.toThrow(/deck_locked/);
        await expect(
          q(CAROL, "select * from public.publish_deck($1, $2)", [deck.id, 1]),
          slug
        ).rejects.toThrow(/deck_locked/);
        await expect(
          q(CAROL, "select * from public.discard_deck_changes($1, $2)", [
            deck.id,
            1,
          ]),
          slug
        ).rejects.toThrow(/deck_locked/);
        await expect(
          q(CAROL, "delete from decks where id = $1", [deck.id]),
          slug
        ).rejects.toThrow(/deck_locked/);
        // The SQL editor is held to it too.
        await expect(
          owner("update decks set slides = '[]'::jsonb where id = $1", [
            deck.id,
          ]),
          slug
        ).rejects.toThrow(/deck_locked/);
        await expect(
          owner("delete from decks where id = $1", [deck.id]),
          slug
        ).rejects.toThrow(/deck_locked/);

        // Nothing moved, and the lecture shows what was taught.
        expect(
          await owner(
            "select title, version, jsonb_array_length(slides) as n from decks where id = $1",
            [deck.id]
          )
        ).toEqual([{ title: "Retina lecture", version: 1, n: 4 }]);
        expect(
          (await lecture(null, s.share_token)).slides.map((x) => x.id)
        ).toEqual(["intro", "rods", "lost"]);
      }
    }, 60000);

    it("says why: the error names the date and what to do", async () => {
      await setup();
      const deck = await publishedDeck();
      await createSession(CAROL, deck.id, "Week 3", PAST);
      const error = await q(
        CAROL,
        "update decks set title = 'x' where id = $1",
        [deck.id]
      ).catch((e) => e);
      expect(error.message).toBe("deck_locked");
      expect(error.detail).toBe(`Taught on ${PAST}.`);
      expect(error.hint).toBe("Duplicate the deck to make changes.");
    }, 60000);

    it("still lets a locked deck be archived, restored, unpublished, re-linked and taught again", async () => {
      await setup();
      const deck = await publishedDeck();
      const first = await createSession(CAROL, deck.id, "Week 3", PAST);
      await saveNote(BOB, first.share_token, "rods", "Rods saturate");

      // One deck powers several lectures: more sessions are fine.
      const second = await createSession(CAROL, deck.id, "Week 3 again", SOON);
      expect(second.deck_id).toBe(deck.id);

      // What the dashboard and the Share dialog send.
      for (const change of [
        "status = 'archived', pinned = false",
        "status = 'draft'",
        "status = 'published'",
        "share_token = repeat('a', 32)",
        "pinned = true",
        "pinned = false",
        "status = 'draft', pinned = false",
      ])
        expect(
          await q(
            CAROL,
            `update decks set ${change} where id = $1 returning id`,
            [deck.id]
          ),
          change
        ).toHaveLength(1);

      // Unpublished now, yet the lecture that was held stays a record, with
      // its notes; the one still to come waits for the deck to be published.
      expect((await lecture(BOB, first.share_token)).notes).toHaveLength(1);
      await saveNote(BOB, first.share_token, "rods", "Rods saturate, still");
      expect(await lecture(BOB, second.share_token)).toBeNull();

      // Changing the content means a copy, which is free to change.
      const [copy] = await q(
        CAROL,
        `insert into decks (slug, title, kind, slides, status)
         select 'retina-lecture-copy', 'Copy of ' || title, kind, slides, 'draft'
           from decks where id = $1 returning id, version`,
        [deck.id]
      );
      expect(await taughtOn(CAROL, copy.id)).toBeNull();
      await q(
        CAROL,
        "update decks set slides = '[]'::jsonb, version = 2 where id = $1",
        [copy.id]
      );
      await q(CAROL, "select * from public.publish_deck($1, 2)", [copy.id]);
      await q(CAROL, "delete from decks where id = $1", [copy.id]);
    }, 60000);

    it("makes a held lecture permanent: no delete and no new date, the notes stay", async () => {
      await setup();
      const deck = await publishedDeck("pats-deck", SLIDES, PAT);
      const today = await createSession(PAT, deck.id, "Week 3", TODAY);
      const past = await createSession(CAROL, deck.id, "Week 2", PAST);
      await saveNote(BOB, today.share_token, "rods", "Rods saturate");
      await saveNote(SUE, past.share_token, "intro", "Three cone types");

      // Neither the professor who owns the deck nor a creator, and not the
      // SQL editor either (`owner` has no auth.uid() and bypasses RLS).
      const writers = [
        (sql, params) => q(PAT, sql, params),
        (sql, params) => q(CAROL, sql, params),
        owner,
      ];
      for (const write of writers)
        for (const [held, heldOn] of [
          [today, TODAY],
          [past, PAST],
        ]) {
          await expect(
            write("delete from lecture_sessions where id = $1", [held.id])
          ).rejects.toThrow(/lecture_held/);
          // Forward (which would unlock the deck), back, or onto today.
          for (const day of [SOON, LATER, PAST, TODAY].filter(
            (d) => d !== heldOn
          ))
            await expect(
              write("update lecture_sessions set held_on = $2 where id = $1", [
                held.id,
                day,
              ]),
              day
            ).rejects.toThrow(/lecture_held/);
        }
      // By hand, a held lecture can't be handed to another deck either.
      const other = await publishedDeck("other-deck");
      await expect(
        owner("update lecture_sessions set deck_id = $2 where id = $1", [
          today.id,
          other.id,
        ])
      ).rejects.toThrow(/lecture_held/);

      // The error says which day and why.
      const refused = await q(
        PAT,
        "delete from lecture_sessions where id = $1",
        [past.id]
      ).catch((e) => e);
      expect(refused.code).toBe("P0001");
      expect(refused.message).toBe("lecture_held");
      expect(refused.detail).toBe(`Held on ${PAST}.`);
      expect(refused.hint).toMatch(/students' notes belong to it/);

      // Nothing moved: both lectures, both notes, and the deck still locked.
      expect(
        await owner(
          "select title, held_on::text from lecture_sessions where deck_id = $1 order by held_on",
          [deck.id]
        )
      ).toEqual([
        { title: "Week 2", held_on: PAST },
        { title: "Week 3", held_on: TODAY },
      ]);
      expect(
        await owner("select content from lecture_notes order by content")
      ).toEqual([
        { content: "Rods saturate" },
        { content: "Three cone types" },
      ]);
      expect(await taughtOn(PAT, deck.id)).toBe(PAST);
      await expect(
        q(PAT, "delete from decks where id = $1", [deck.id])
      ).rejects.toThrow(/deck_locked/);

      // Its title can still be corrected, and the same date written again
      // (a form that sends every field) is no change.
      expect(
        await q(
          PAT,
          "update lecture_sessions set title = 'Week 3: rods', held_on = $2 where id = $1 returning title, held_on::text",
          [today.id, TODAY]
        )
      ).toEqual([{ title: "Week 3: rods", held_on: TODAY }]);
      expect((await myNotes(BOB))[0]).toMatchObject({
        content: "Rods saturate",
        lecture_title: "Week 3: rods",
        held_on: TODAY,
      });

      // A student's own notes are still theirs to delete, and to clear.
      expect(
        await q(BOB, "delete from lecture_notes returning content")
      ).toEqual([{ content: "Rods saturate" }]);
      await saveNote(SUE, past.share_token, "intro", "   ");
      expect(
        await owner("select count(*)::int as n from lecture_notes")
      ).toEqual([{ n: 0 }]);
    }, 60000);

    it("leaves a lecture that hasn't been held free: rename, move, delete", async () => {
      await setup();
      const deck = await publishedDeck("pats-deck", SLIDES, PAT);
      const soon = await createSession(PAT, deck.id, "Week 4", SOON);
      const later = await createSession(PAT, deck.id, "Week 5", LATER);
      // Notes can be taken before class; they go with a cancelled lecture.
      await saveNote(BOB, later.share_token, "rods", "Before class");

      expect(
        await q(
          PAT,
          "update lecture_sessions set title = 'Week 4 (moved)', held_on = $2 where id = $1 returning title, held_on::text",
          [soon.id, LATER]
        )
      ).toEqual([{ title: "Week 4 (moved)", held_on: LATER }]);
      expect(
        await q(
          PAT,
          "delete from lecture_sessions where id = $1 returning id",
          [later.id]
        )
      ).toHaveLength(1);
      expect(
        await owner("select count(*)::int as n from lecture_notes")
      ).toEqual([{ n: 0 }]);
      expect(await taughtOn(PAT, deck.id)).toBeNull();

      // Moved onto today it is held: from then on it stays, and so does
      // the deck.
      await q(PAT, "update lecture_sessions set held_on = $2 where id = $1", [
        soon.id,
        TODAY,
      ]);
      expect(await taughtOn(PAT, deck.id)).toBe(TODAY);
      for (const sql of [
        "delete from lecture_sessions where id = $1",
        `update lecture_sessions set held_on = '${SOON}' where id = $1`,
      ])
        await expect(q(PAT, sql, [soon.id]), sql).rejects.toThrow(
          /lecture_held/
        );

      // An untaught deck still goes, and takes its future lectures along.
      const untaught = await publishedDeck("untaught", SLIDES, PAT);
      await createSession(PAT, untaught.id, "Next term", LATER);
      await q(PAT, "delete from decks where id = $1", [untaught.id]);
      expect(
        await owner(
          "select count(*)::int as n from lecture_sessions where deck_id = $1",
          [untaught.id]
        )
      ).toEqual([{ n: 0 }]);
    }, 60000);

    it("gives a professor their own decks, and nobody else's", async () => {
      await setup();
      const carols = await publishedDeck("carols-deck");
      const pats = await publishedDeck("pats-deck", SLIDES, PAT);
      expect(
        await owner("select created_by from decks where id = $1", [pats.id])
      ).toEqual([{ created_by: PAT }]);

      // Pat reads and works on their own deck: edit, publish, discard.
      expect(await q(PAT, "select slug from decks")).toEqual([
        { slug: "pats-deck" },
      ]);
      await q(
        PAT,
        "update decks set title = 'Pat''s retina', version = 2 where id = $1",
        [pats.id]
      );
      await q(PAT, "select * from public.publish_deck($1, 2)", [pats.id]);
      await q(
        PAT,
        "update decks set slides = '[]'::jsonb, version = 3 where id = $1",
        [pats.id]
      );
      const [back] = await q(
        PAT,
        "select jsonb_array_length(slides) as n from public.discard_deck_changes($1, 3)",
        [pats.id]
      );
      expect(back.n).toBe(4);
      expect(
        await q(PAT, "select version from deck_revisions order by version")
      ).toEqual([{ version: 1 }, { version: 2 }]);

      // Another professor sees nothing of it and changes nothing.
      expect(await q(PAM, "select * from decks")).toEqual([]);
      expect(await q(PAM, "select * from deck_revisions")).toEqual([]);
      expect(
        await q(PAM, "update decks set title = 'Pam''s now' returning id")
      ).toEqual([]);
      expect(await q(PAM, "delete from decks returning id")).toEqual([]);
      expect(await q(PAM, "delete from deck_revisions returning id")).toEqual(
        []
      );
      for (const sql of [
        "select * from public.publish_deck($1, 4)",
        "select * from public.discard_deck_changes($1, 4)",
      ])
        await expect(q(PAM, sql, [pats.id]), sql).rejects.toThrow(
          /Only the deck's owner or a creator/
        );
      await expect(
        q(
          PAM,
          "insert into deck_revisions (deck_id, version, title, slides) values ($1, 9, 'forged', '[]'::jsonb)",
          [pats.id]
        )
      ).rejects.toThrow(/row-level security/);
      expect(await taughtOn(PAM, pats.id)).toBeNull();
      // Nor a creator's deck.
      expect(
        await q(
          PAT,
          "update decks set title = 'x' where id = $1 returning id",
          [carols.id]
        )
      ).toEqual([]);

      // A deck can't be made for, or handed to, someone else.
      await expect(
        q(
          PAT,
          "insert into decks (slug, title, created_by) values ('for-pam', 'x', $1)",
          [PAM]
        )
      ).rejects.toThrow(/row-level security/);
      await expect(
        q(PAT, "update decks set created_by = $2 where id = $1", [pats.id, PAM])
      ).rejects.toThrow(/row-level security/);

      // Creators still see and change every deck.
      expect(await q(CAROL, "select slug from decks order by slug")).toEqual([
        { slug: "carols-deck" },
        { slug: "pats-deck" },
      ]);
      expect(
        await q(
          CAROL,
          "update decks set kind = 'section' where id = $1 returning id",
          [pats.id]
        )
      ).toHaveLength(1);

      // A professor's own deck locks like any other.
      await createSession(PAT, pats.id, "Pat's class", PAST);
      expect(await taughtOn(PAT, pats.id)).toBe(PAST);
      await expect(
        q(PAT, "update decks set title = 'x' where id = $1", [pats.id])
      ).rejects.toThrow(/deck_locked/);
      await expect(
        q(PAT, "delete from decks where id = $1", [pats.id])
      ).rejects.toThrow(/deck_locked/);
    }, 60000);

    it("keeps students out of decks, and /deck with creators", async () => {
      await setup();
      const pats = await publishedDeck("pats-deck", SLIDES, PAT);

      // A student can't create a deck, read one or change one.
      await expect(
        q(BOB, "insert into decks (slug, title) values ('bobs', 'Bob''s')")
      ).rejects.toThrow(/row-level security/);
      expect(await q(BOB, "select * from decks")).toEqual([]);
      expect(await q(BOB, "select * from deck_revisions")).toEqual([]);
      expect(await q(BOB, "update decks set title = 'x' returning id")).toEqual(
        []
      );
      expect(await q(BOB, "delete from decks returning id")).toEqual([]);
      await expect(
        q(BOB, "select * from public.publish_deck($1, 1)", [pats.id])
      ).rejects.toThrow(/Only the deck's owner or a creator/);
      // Even one that somehow carried their name.
      await owner("update decks set created_by = $2 where id = $1", [
        pats.id,
        BOB,
      ]);
      expect(await q(BOB, "select * from decks")).toEqual([]);
      await owner("update decks set created_by = $2 where id = $1", [
        pats.id,
        PAT,
      ]);
      // Anon has no way in at all.
      for (const sql of [
        "select * from decks",
        "insert into decks (slug, title) values ('anon', 'x')",
        `select public.deck_taught_on('${pats.id}')`,
        `select * from public.publish_deck('${pats.id}', 1)`,
      ])
        await expect(q(null, sql), sql).rejects.toThrow(/permission denied/);

      // /deck is the creators' page: not by the function, not by a PATCH,
      // not on a new row.
      await expect(
        q(PAT, "select public.set_pinned_deck($1)", [pats.id])
      ).rejects.toThrow(/Only creators can change \/deck/);
      await expect(
        q(PAT, "update decks set pinned = true where id = $1", [pats.id])
      ).rejects.toThrow(/Only creators can change \/deck/);
      await expect(
        q(
          PAT,
          "insert into decks (slug, title, pinned) values ('pinned-new', 'x', true)"
        )
      ).rejects.toThrow(/Only creators can change \/deck/);
      await q(CAROL, "select public.set_pinned_deck($1)", [pats.id]);
      // Its owner can still take it off /deck and edit it while it is there.
      await q(PAT, "update decks set kind = 'talk' where id = $1", [pats.id]);
      expect(
        await q(
          PAT,
          "update decks set pinned = false where id = $1 returning pinned",
          [pats.id]
        )
      ).toEqual([{ pinned: false }]);
    }, 60000);

    it("opens a lecture by its token for anyone, without hidden slides or speaker notes", async () => {
      await setup();
      const deck = await publishedDeck("pats-deck", SLIDES, PAT);
      const s = await createSession(PAT, deck.id, "Week 3", PAST);

      const forAnon = await lecture(null, s.share_token);
      expect(forAnon).toMatchObject({
        id: s.id,
        title: "Week 3",
        held_on: PAST,
        deck_title: "Retina lecture",
        notes: [],
      });
      expect(forAnon.slides.map((x) => x.id)).toEqual([
        "intro",
        "rods",
        "lost",
      ]);
      expect(forAnon.slides.some((x) => "notes" in x)).toBe(false);
      expect(forAnon.slides[1].source).toEqual(source(PARA));
      for (const reader of [BOB, PAM])
        expect((await lecture(reader, s.share_token)).slides).toEqual(
          forAnon.slides
        );
      // The deck's teacher, and a creator, keep the speaker notes.
      for (const teacher of [PAT, CAROL])
        expect((await lecture(teacher, s.share_token)).slides[0].notes).toBe(
          "Speaker notes for intro"
        );

      // A bad token is no lecture, never an error and never another one.
      for (const bad of [
        "",
        "nope",
        s.share_token.toUpperCase(),
        `${s.share_token}0`,
        "%",
        "0".repeat(32),
      ])
        expect(await lecture(null, bad), bad).toBeNull();
      await expect(saveNote(BOB, "0".repeat(32), "rods", "x")).rejects.toThrow(
        /lecture_not_found/
      );
    }, 60000);

    it("keeps the tables and the signed-in functions away from anon", async () => {
      await setup();
      const deck = await publishedDeck();
      const s = await createSession(CAROL, deck.id, "Week 3", SOON);
      for (const sql of [
        "select * from lecture_sessions",
        "select * from lecture_notes",
        "delete from lecture_notes",
        "delete from lecture_sessions",
        `select public.save_lecture_note('${s.share_token}', 'rods', 'x')`,
        "select public.my_lecture_notes('the-retina')",
        `select public.create_lecture_session('${deck.id}', 'x', current_date)`,
        `select public.manages_deck('${deck.id}')`,
        `select public.deck_first_taught('${deck.id}')`,
        "select public.lecture_today()",
      ])
        await expect(q(null, sql), sql).rejects.toThrow(/permission denied/);
      // The internal ones are closed to signed-in callers as well.
      for (const sql of [
        `select public.deck_first_taught('${deck.id}')`,
        "select public.lecture_today()",
      ])
        await expect(q(BOB, sql), sql).rejects.toThrow(/permission denied/);
    }, 60000);

    it("lets only a creator, or the professor who owns the deck, manage its sessions", async () => {
      await setup();
      const deck = await publishedDeck("pats-deck", SLIDES, PAT);
      const s = await createSession(PAT, deck.id, "Week 3", SOON);
      expect(s.created_by).toBe(PAT);

      for (const user of [BOB, PAM]) {
        expect(await q(user, "select * from lecture_sessions")).toEqual([]);
        await expect(
          createSession(user, deck.id, "Mine", SOON)
        ).rejects.toThrow(/Only the deck's owner or a creator/);
        expect(
          await q(user, "update lecture_sessions set title = 'x' returning id")
        ).toEqual([]);
        expect(
          await q(user, "delete from lecture_sessions returning id")
        ).toEqual([]);
      }
      // No direct insert for anyone: the function is the only way in.
      for (const user of [BOB, PAM, PAT, CAROL])
        await expect(
          q(
            user,
            "insert into lecture_sessions (deck_id, title, held_on) values ($1, 'x', current_date)",
            [deck.id]
          )
        ).rejects.toThrow(/permission denied/);
      // A student who somehow owned a deck still couldn't.
      await owner("update decks set created_by = $2 where id = $1", [
        deck.id,
        BOB,
      ]);
      await expect(createSession(BOB, deck.id, "Bob's", SOON)).rejects.toThrow(
        /Only the deck's owner or a creator/
      );
      await owner("update decks set created_by = $2 where id = $1", [
        deck.id,
        PAT,
      ]);

      // A creator manages every deck's sessions.
      const carols = await createSession(CAROL, deck.id, "Guest", LATER);
      expect(
        await q(PAT, "select title from lecture_sessions order by held_on")
      ).toEqual([{ title: "Week 3" }, { title: "Guest" }]);
      expect(
        await q(
          CAROL,
          "delete from lecture_sessions where id = $1 returning id",
          [carols.id]
        )
      ).toHaveLength(1);

      // A manager edits the title and the date, nothing else.
      expect(
        await q(
          PAT,
          "update lecture_sessions set title = 'Week 3 (moved)', held_on = $2 where id = $1 returning title, held_on::text",
          [s.id, LATER]
        )
      ).toEqual([{ title: "Week 3 (moved)", held_on: LATER }]);
      for (const column of [
        "share_token = repeat('a', 32)",
        "deck_id = gen_random_uuid()",
        "created_by = null",
      ])
        await expect(
          q(PAT, `update lecture_sessions set ${column} where id = $1`, [s.id]),
          column
        ).rejects.toThrow(/permission denied/);
    }, 60000);

    it("saves one note per reader, session and slide, anchored from the slide itself", async () => {
      await setup();
      const deck = await publishedDeck();
      const s = await createSession(CAROL, deck.id, "Week 3", TODAY);

      await expect(saveNote(null, s.share_token, "rods", "x")).rejects.toThrow(
        /permission denied/
      );

      const saved = await saveNote(BOB, s.share_token, "rods", "First thought");
      expect(saved).toMatchObject({
        slide_id: "rods",
        content: "First thought",
        module_slug: "the-retina",
        section_slug: "photoreceptors",
        paragraph_id: PARA,
      });
      // Autosave again: the same row.
      const again = await saveNote(BOB, s.share_token, "rods", "Rods saturate");
      expect(again.id).toBe(saved.id);
      expect(
        await owner("select count(*)::int as n from lecture_notes")
      ).toEqual([{ n: 1 }]);

      // A slide with no chapter source keeps its note with the lecture; a
      // source paragraph that is gone leaves the section to land on.
      expect(
        await saveNote(BOB, s.share_token, "intro", "Bring a pen")
      ).toMatchObject({
        module_slug: null,
        section_slug: null,
        paragraph_id: null,
      });
      expect(
        await saveNote(BOB, s.share_token, "lost", "Where?")
      ).toMatchObject({
        module_slug: "the-retina",
        section_slug: "photoreceptors",
        paragraph_id: null,
      });

      // Not a slide of this lecture, or a hidden one: refused.
      for (const id of ["nope", "secret"])
        await expect(saveNote(BOB, s.share_token, id, "x"), id).rejects.toThrow(
          /slide_not_found/
        );
      await expect(
        saveNote(BOB, s.share_token, "rods", "x".repeat(20001))
      ).rejects.toThrow(/note_too_long/);

      // The lecture page gets its reader's notes back, and only theirs.
      await saveNote(SUE, s.share_token, "rods", "Sue's own note");
      expect(
        (await lecture(BOB, s.share_token)).notes.map((n) => [
          n.slide_id,
          n.content,
        ])
      ).toEqual([
        ["rods", "Rods saturate"],
        ["intro", "Bring a pen"],
        ["lost", "Where?"],
      ]);
      expect(
        (await lecture(SUE, s.share_token)).notes.map((n) => n.content)
      ).toEqual(["Sue's own note"]);
      expect((await lecture(null, s.share_token)).notes).toEqual([]);

      // Clearing the text removes the note.
      expect(await saveNote(BOB, s.share_token, "intro", "   ")).toBeNull();
      expect(
        (await lecture(BOB, s.share_token)).notes.map((n) => n.slide_id)
      ).toEqual(["rods", "lost"]);
    }, 60000);

    it("keeps notes owner-only: not other readers, not the teacher, not by direct writes", async () => {
      await setup();
      const deck = await publishedDeck("pats-deck", SLIDES, PAT);
      const s = await createSession(PAT, deck.id, "Week 3", PAST);
      await saveNote(BOB, s.share_token, "rods", "Bob's note");
      await saveNote(SUE, s.share_token, "rods", "Sue's note");

      expect(await q(BOB, "select content from lecture_notes")).toEqual([
        { content: "Bob's note" },
      ]);
      // The teacher, a creator and other readers see nothing through the table.
      for (const user of [PAT, CAROL, PAM, SUE])
        expect(
          (await q(user, "select content from lecture_notes")).map(
            (r) => r.content
          )
        ).toEqual(user === SUE ? ["Sue's note"] : []);

      // Nobody writes the table directly, their own rows included.
      for (const sql of [
        `insert into lecture_notes (user_id, session_id, slide_id, content) values ('${BOB}', '${s.id}', 'intro', 'forged')`,
        "update lecture_notes set content = 'changed'",
      ])
        for (const user of [BOB, SUE, PAT, CAROL])
          await expect(q(user, sql), sql).rejects.toThrow(/permission denied/);

      // A reader deletes their own note and nobody else's.
      expect(
        await q(SUE, "delete from lecture_notes returning content")
      ).toEqual([{ content: "Sue's note" }]);
      for (const user of [PAT, CAROL])
        expect(await q(user, "delete from lecture_notes returning id")).toEqual(
          []
        );
      expect(await owner("select content from lecture_notes")).toEqual([
        { content: "Bob's note" },
      ]);
    }, 60000);

    it("gives the reader their notes for a chapter, one labelled set per session", async () => {
      await setup();
      const deck = await publishedDeck();
      const first = await createSession(CAROL, deck.id, "Retina", PAST);
      const second = await createSession(CAROL, deck.id, "Retina", TODAY);
      await saveNote(BOB, second.share_token, "rods", "Second time: cones too");
      await saveNote(BOB, first.share_token, "rods", "Rods saturate");
      await saveNote(
        BOB,
        first.share_token,
        "intro",
        "No chapter for this one"
      );
      await saveNote(SUE, first.share_token, "rods", "Sue's");

      const notes = await myNotes(BOB);
      expect(
        notes.map((n) => [
          n.held_on,
          n.lecture_title,
          n.content,
          n.slide_number,
        ])
      ).toEqual([
        [PAST, "Retina", "Rods saturate", 2],
        [TODAY, "Retina", "Second time: cones too", 2],
      ]);
      expect(notes[0]).toMatchObject({
        session_id: first.id,
        share_token: first.share_token,
        slide_id: "rods",
        slide_label: "Slide rods",
        module_slug: "the-retina",
        section_slug: "photoreceptors",
        paragraph_id: PARA,
      });
      expect(await myNotes(BOB, "another-chapter")).toEqual([]);
      // Every chapter's, the note with no chapter included.
      expect((await myNotes(BOB, null)).map((n) => n.content).sort()).toEqual([
        "No chapter for this one",
        "Rods saturate",
        "Second time: cones too",
      ]);
      expect(await myNotes(CAROL)).toEqual([]);
    }, 60000);

    it("keeps a student's notes on a taught lecture, whatever happens to the chapter or the deck", async () => {
      await setup();
      const deck = await publishedDeck();
      const s = await createSession(CAROL, deck.id, "Week 3", PAST);
      await saveNote(BOB, s.share_token, "rods", "Rods saturate");

      // The paragraph is deleted from the chapter: the section remains.
      await owner("delete from paragraphs where id = $1", [PARA]);
      expect((await myNotes(BOB))[0]).toMatchObject({
        content: "Rods saturate",
        paragraph_id: null,
        section_slug: "photoreceptors",
      });

      // The teacher can archive the deck but not delete it: the note, its
      // lecture's label and the slide it was written on all stay.
      await q(
        CAROL,
        "update decks set status = 'archived', pinned = false where id = $1",
        [deck.id]
      );
      await expect(
        q(CAROL, "delete from decks where id = $1", [deck.id])
      ).rejects.toThrow(/deck_locked/);
      expect((await myNotes(BOB))[0]).toMatchObject({
        content: "Rods saturate",
        lecture_title: "Week 3",
        held_on: PAST,
        slide_number: 2,
      });
      expect((await lecture(BOB, s.share_token)).notes).toHaveLength(1);

      // Nor can the session be deleted, so the note outlives every route.
      await expect(
        q(CAROL, "delete from lecture_sessions where id = $1", [s.id])
      ).rejects.toThrow(/lecture_held/);
      expect(
        await owner("select count(*)::int as n from lecture_notes")
      ).toEqual([{ n: 1 }]);
    }, 60000);

    it("fails the push if a later change opens the notes or the decks", async () => {
      await setup();
      await db.exec(
        `create policy "lecture notes: teachers" on public.lecture_notes for select to authenticated using (public.is_creator())`
      );
      await expect(db.exec(lectures)).rejects.toThrow(/not owner-only/);
      await db.exec(
        `drop policy "lecture notes: teachers" on public.lecture_notes`
      );
      await db.exec(
        `create policy "lecture notes: anyone" on public.lecture_notes for select to anon using (user_id = auth.uid())`
      );
      await expect(db.exec(lectures)).rejects.toThrow(/reach anon\/public/);
      await db.exec(
        `drop policy "lecture notes: anyone" on public.lecture_notes`
      );

      await db.exec(
        `create policy "decks: every professor" on public.decks for select to authenticated using (public.has_any_role(array['professor']))`
      );
      await expect(db.exec(lock)).rejects.toThrow(
        /creator, or the professor who made it/
      );
      await db.exec(`drop policy "decks: every professor" on public.decks`);
      await db.exec(
        `create policy "decks: anyone" on public.decks for select to anon using (public.is_creator() or created_by = auth.uid())`
      );
      await expect(db.exec(lock)).rejects.toThrow(/reach anon\/public/);
    }, 60000);
  }
);
